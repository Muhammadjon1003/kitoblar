import 'dotenv/config';
import { prisma } from '../src/prisma';

async function main() {
  const deletedStudents = await prisma.erpStudent.deleteMany({
    where: {
      lmsId: null,
      orders: { none: {} },
    },
  });

  const deletedGroups = await prisma.erpGroup.deleteMany({
    where: {
      lmsId: null,
      students: { none: {} },
      orders: { none: {} },
    },
  });

  const remainingLegacyStudents = await prisma.erpStudent.count({
    where: { lmsId: null },
  });
  const remainingLegacyGroups = await prisma.erpGroup.count({
    where: { lmsId: null },
  });
  const lmsStudents = await prisma.erpStudent.count({
    where: { lmsId: { not: null } },
  });
  const lmsGroups = await prisma.erpGroup.count({
    where: { lmsId: { not: null } },
  });

  console.log(JSON.stringify({
    deletedLegacyStudentsWithoutOrders: deletedStudents.count,
    deletedEmptyLegacyGroups: deletedGroups.count,
    remainingLegacyStudents,
    remainingLegacyGroups,
    lmsStudents,
    lmsGroups,
  }, null, 2));

  await prisma.$disconnect();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
