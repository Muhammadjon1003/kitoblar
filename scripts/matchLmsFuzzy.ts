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
    .replace(/h/g, 'x') // unify h/x variations in Uzbek Cyrillic↔Latin
    .replace(/dj/g, 'j')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function nameTokens(input: string): string[] {
  const stopWords = new Set(['shk', 'maktab', 'mak', 'sinf', 'kl', 'smen', 'uzb', 'rus', 'mama', 'papa', 'admin', 'tel', 'gr']);
  return toLatin(input)
    .split(' ')
    .filter(t => t.length >= 3 && !stopWords.has(t));
}

function makeKey(tokens: string[]): string | null {
  if (tokens.length < 2) return null;
  return [tokens[0], tokens[1]].sort().join(' ');
}

async function main() {
  const apply = process.argv.includes('--apply');

  const lmsStudents = await prisma.erpStudent.findMany({
    where: { lmsId: { not: null } },
    include: { _count: { select: { orders: true } } },
  });
  const legacyStudents = await prisma.erpStudent.findMany({
    where: { lmsId: null },
    include: { _count: { select: { orders: true } } },
  });

  // Index legacy students by sorted first-2-token Latin key
  const legacyByKey = new Map<string, typeof legacyStudents>();
  for (const s of legacyStudents) {
    const k = makeKey(nameTokens(s.fullName));
    if (!k) continue;
    if (!legacyByKey.has(k)) legacyByKey.set(k, []);
    legacyByKey.get(k)!.push(s);
  }

  const matches: Array<{
    lmsStudentId: string;
    lmsId: string;
    lmsName: string;
    legacyId: string;
    legacyName: string;
    legacyOrders: number;
  }> = [];

  for (const ls of lmsStudents) {
    const k = makeKey(nameTokens(ls.fullName));
    if (!k) continue;
    const candidates = legacyByKey.get(k);
    if (!candidates || candidates.length === 0) continue;
    const best = candidates[0];
    if (best._count.orders > 0) {
      matches.push({
        lmsStudentId: ls.id,
        lmsId: ls.lmsId!,
        lmsName: ls.fullName,
        legacyId: best.id,
        legacyName: best.fullName,
        legacyOrders: best._count.orders,
      });
    }
  }

  if (!apply) {
    console.log(JSON.stringify({
      mode: 'DRY_RUN',
      lmsStudentsCount: lmsStudents.length,
      legacyStudentsCount: legacyStudents.length,
      matchedLegacyWithOrders: matches.length,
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
