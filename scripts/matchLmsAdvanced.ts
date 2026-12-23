import 'dotenv/config';
import { prisma } from '../src/prisma';

const CYR_TO_LAT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j',
  з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o',
  п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 's',
  ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu',
  я: 'ya', ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h',
};

function toLatin(input: string): string {
  return input
    .toLowerCase()
    .split('')
    .map(ch => CYR_TO_LAT[ch] ?? ch)
    .join('')
    .replace(/['’`]/g, '')
    .replace(/h/g, 'x')
    .replace(/q/g, 'k')
    .replace(/dj/g, 'j')
    .replace(/kh/g, 'x')
    .replace(/ph/g, 'f')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOP = new Set(['shk', 'maktab', 'mak', 'sinf', 'kl', 'smen', 'smena', 'uzb', 'rus', 'mama', 'papa', 'admin', 'tel', 'gr', 'let', 'grand', 'klass']);

function tokens(input: string): string[] {
  return toLatin(input)
    .split(' ')
    .filter(t => t.length >= 3 && !STOP.has(t));
}

function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[n];
}

function tokenSim(a: string, b: string): number {
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 0;
  return 1 - levenshtein(a, b) / maxLen;
}

function nameSim(aTokens: string[], bTokens: string[]): number {
  if (aTokens.length === 0 || bTokens.length === 0) return 0;
  const a2 = aTokens.slice(0, 2);
  const b2 = bTokens.slice(0, 2);
  // Best pairing of first 2 tokens (order-independent)
  if (a2.length === 2 && b2.length === 2) {
    const direct = (tokenSim(a2[0], b2[0]) + tokenSim(a2[1], b2[1])) / 2;
    const swapped = (tokenSim(a2[0], b2[1]) + tokenSim(a2[1], b2[0])) / 2;
    return Math.max(direct, swapped);
  }
  // Single token fallback
  let best = 0;
  for (const x of a2) {
    for (const y of b2) {
      best = Math.max(best, tokenSim(x, y));
    }
  }
  return best * 0.7;
}

async function main() {
  const apply = process.argv.includes('--apply');

  const lmsStudents = await prisma.erpStudent.findMany({
    where: { lmsId: { not: null } },
    select: { id: true, lmsId: true, fullName: true, groupId: true },
  });
  const legacyWithOrders = await prisma.erpStudent.findMany({
    where: { lmsId: null, orders: { some: {} } },
    include: { _count: { select: { orders: true } }, group: { select: { groupName: true } } },
  });

  const lmsTok = lmsStudents.map(s => ({ ...s, t: tokens(s.fullName) }));
  const matches: Array<{
    legacyId: string;
    legacyName: string;
    legacyOrders: number;
    lmsStudentId: string;
    lmsName: string;
    score: number;
  }> = [];

  for (const leg of legacyWithOrders) {
    const lt = tokens(leg.fullName);
    if (lt.length < 2) continue;
    let bestScore = 0;
    let bestLms: typeof lmsTok[number] | null = null;
    for (const ls of lmsTok) {
      if (ls.t.length < 2) continue;
      const sc = nameSim(lt, ls.t);
      if (sc > bestScore) {
        bestScore = sc;
        bestLms = ls;
      }
    }
    if (bestLms && bestScore >= 0.80) {
      matches.push({
        legacyId: leg.id,
        legacyName: leg.fullName,
        legacyOrders: leg._count.orders,
        lmsStudentId: bestLms.id,
        lmsName: bestLms.fullName,
        score: Number(bestScore.toFixed(3)),
      });
    }
  }

  matches.sort((a, b) => b.score - a.score);

  if (!apply) {
    console.log(JSON.stringify({
      mode: 'DRY_RUN',
      remainingLegacyWithOrders: legacyWithOrders.length,
      newFuzzyMatchesFound: matches.length,
      sample: matches.slice(0, 15),
    }, null, 2));
  } else {
    let ordersMoved = 0;
    for (const m of matches) {
      const updated = await prisma.erpOrder.updateMany({
        where: { studentId: m.legacyId },
        data: { studentId: m.lmsStudentId },
      });
      ordersMoved += updated.count;
    }
    console.log(JSON.stringify({
      mode: 'APPLY',
      matchedStudents: matches.length,
      ordersMoved,
    }, null, 2));
  }

  await prisma.$disconnect();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
