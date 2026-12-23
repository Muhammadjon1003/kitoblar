import 'dotenv/config';
import { prisma } from '../src/prisma';
import { fetchLmsData } from '../src/lmsService';

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

async function main() {
  const apply = process.argv.includes('--apply');
  const { groups, students } = await fetchLmsData(true);

  if (!apply) {
    console.log('Run with --apply to sync LMS groups and students into PostgreSQL.');
    console.log(`Found ${groups.length} LMS groups and ${students.length} LMS students.`);
    await prisma.$disconnect();
    return;
  }

  // 1. Upsert all LMS groups by lmsId
  const lmsGroupIdToDbId = new Map<string, string>();
  let groupsCreated = 0;
  let groupsUpdated = 0;

  for (const g of groups) {
    const existing = await prisma.erpGroup.findUnique({ where: { lmsId: g.id } });
    if (existing) {
      await prisma.erpGroup.update({
        where: { id: existing.id },
        data: {
          groupName: g.groupName,
          teacherName: g.teacherName,
          subjectCategory: g.subjectCategory,
        },
      });
      lmsGroupIdToDbId.set(g.id, existing.id);
      groupsUpdated++;
    } else {
      const created = await prisma.erpGroup.create({
        data: {
          lmsId: g.id,
          groupName: g.groupName,
          teacherName: g.teacherName,
          subjectCategory: g.subjectCategory,
          startDate: g.startDate,
          endDate: g.endDate,
          orderIntervalDays: g.orderIntervalDays,
        },
      });
      lmsGroupIdToDbId.set(g.id, created.id);
      groupsCreated++;
    }
  }

  // 2. Sync all LMS students while preserving existing DB student IDs & order history
  const dbStudents = await prisma.erpStudent.findMany();
  const byNameUnlinked = new Map<string, typeof dbStudents[number][]>();
  const byLmsAndGroup = new Map<string, typeof dbStudents[number]>();

  for (const s of dbStudents) {
    if (s.lmsId) {
      byLmsAndGroup.set(`${s.lmsId}::${s.groupId}`, s);
    } else {
      const k = norm(s.fullName);
      if (!byNameUnlinked.has(k)) byNameUnlinked.set(k, []);
      byNameUnlinked.get(k)!.push(s);
    }
  }

  let studentsLinked = 0;
  let studentsUpdated = 0;
  let studentsCreated = 0;

  for (const s of students) {
    const dbGroupId = lmsGroupIdToDbId.get(s.groupId);
    if (!dbGroupId) continue;

    const existingExact = byLmsAndGroup.get(`${s.id}::${dbGroupId}`);
    if (existingExact) {
      await prisma.erpStudent.update({
        where: { id: existingExact.id },
        data: { fullName: s.fullName },
      });
      studentsUpdated++;
      continue;
    }

    const nameCandidates = byNameUnlinked.get(norm(s.fullName));
    if (nameCandidates && nameCandidates.length > 0) {
      const match = nameCandidates.shift()!;
      await prisma.erpStudent.update({
        where: { id: match.id },
        data: {
          lmsId: s.id,
          groupId: dbGroupId,
          fullName: s.fullName,
        },
      });
      byLmsAndGroup.set(`${s.id}::${dbGroupId}`, match);
      studentsLinked++;
      continue;
    }

    await prisma.erpStudent.create({
      data: {
        lmsId: s.id,
        fullName: s.fullName,
        phoneNumber: '',
        groupId: dbGroupId,
      },
    });
    studentsCreated++;
  }

  console.log(JSON.stringify({
    groupsCreated,
    groupsUpdated,
    studentsLinked,
    studentsUpdated,
    studentsCreated,
  }, null, 2));

  await prisma.$disconnect();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
