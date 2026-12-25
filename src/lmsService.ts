/**
 * src/lmsService.ts
 * Fetches teachers, groups, and students from the external LMS API
 * with in-memory caching to respect the 30 req/min rate limit.
 */

export interface LmsStudent {
  id: number | string;
  ism: string;
}

export interface LmsGroup {
  id: number | string;
  guruh: string;
  filial?: string;
  kurs?: string;
  jadval?: string;
  kitob?: string | null;
  oquvchilar_soni?: number;
  oquvchilar: LmsStudent[];
}

export interface LmsTeacher {
  id: number | string;
  ustoz: string;
  guruhlar: LmsGroup[];
}

export interface MappedGroup {
  id: string;
  groupName: string;
  teacherName: string;
  lmsTeacherId?: string;
  lmsTeacherName?: string;
  subjectCategory: string;
  startDate: string;
  endDate: string;
  orderIntervalDays: number;
  createdAt: string;
  studentCount: number;
  filial?: string;
  jadval?: string;
  kitob?: string | null;
}

export interface MappedStudent {
  id: string;
  fullName: string;
  name: string;
  phoneNumber: string;
  groupId: string;
  groupName: string;
  joinedAt: string;
}

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
let cachedData: { groups: MappedGroup[]; students: MappedStudent[]; teachers: LmsTeacher[]; fetchedAt: number } | null = null;

function getLmsConfig() {
  return {
    url: process.env.LMS_API_URL || 'https://lms.ipeschool.uz/api/tashqi/v1/ustozlar',
    key: process.env.LMS_API_KEY || '',
  };
}

export async function fetchLmsData(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedData && now - cachedData.fetchedAt < CACHE_TTL_MS) {
    return cachedData;
  }

  const { url, key } = getLmsConfig();
  if (!key) {
    throw new Error('LMS_API_KEY is not configured');
  }

  const res = await fetch(url, {
    headers: { 'X-API-Key': key },
  });

  if (!res.ok) {
    throw new Error(`LMS API error: HTTP ${res.status}`);
  }

  const json: any = await res.json();
  const teachers: LmsTeacher[] = Array.isArray(json?.ustozlar)
    ? json.ustozlar
    : Array.isArray(json)
      ? json
      : [];

  const today = new Date().toISOString().slice(0, 10);
  const groups: MappedGroup[] = [];
  const students: MappedStudent[] = [];

// Map LMS teacher names (Cyrillic / full Latin) → ERP DB teacher fullName
const LMS_TO_DB_TEACHER_NAME: Record<string, string> = {
  "dilshoda jo'raboyeva": 'Dilshoda',
  "shamsiyabonu yarasheva": 'Shamsiyabonu',
  "zebiniso bazarbayeva": 'Zebiniso',
  "kubatina dana borisovna": 'Dana',
  "адиля дильшатова": 'Adilya',
  "аразова тылла": 'Tylla',
  "гуломова севинч": 'Sevinch',
  "дилфуза шавкатовна": 'Dilfuza Shavkatovna',
  "жахонгир сатторов": 'Jahongir',
  "лобар шарипова": 'Lobar',
  "малика": 'Malika',
  "мис шахризода": 'Shahrizoda',
  "мухаммаджон янгибоев": 'Muhammadjon Yangiboyev',
  "нигора": 'Nigora Suyundiqova',
  "сарвар рашитов it": 'Sarvar',
  "севара": 'Sevara',
  "тохтаматов жасур": 'Jasur',
  "фотима": 'Fotima',
  "хаджаева дилдора": 'Dildora',
  "шердор нормаматов": 'Sherdor',
};

function resolveTeacherName(lmsName: string): string {
  const key = lmsName.trim().toLowerCase();
  return LMS_TO_DB_TEACHER_NAME[key] || lmsName;
}

  for (const teacher of teachers) {
    const lmsTeacherName = teacher.ustoz || 'Noma\'lum ustoz';
    const lmsTeacherId = String(teacher.id);
    const teacherName = resolveTeacherName(lmsTeacherName);
    const gList = Array.isArray(teacher.guruhlar) ? teacher.guruhlar : [];
    for (const g of gList) {
      const groupId = String(g.id);
      const groupName = g.guruh || `Guruh #${groupId}`;
      const oquvchilar = Array.isArray(g.oquvchilar) ? g.oquvchilar : [];

      groups.push({
        id: groupId,
        groupName,
        teacherName,
        lmsTeacherId,
        lmsTeacherName,
        subjectCategory: g.kurs || g.filial || '',
        startDate: today,
        endDate: '',
        orderIntervalDays: 30,
        createdAt: today,
        studentCount: g.oquvchilar_soni ?? oquvchilar.length,
        filial: g.filial,
        jadval: g.jadval,
        kitob: g.kitob ?? null,
      });

      for (const s of oquvchilar) {
        students.push({
          id: String(s.id),
          fullName: s.ism || `O'quvchi #${s.id}`,
          name: s.ism || `O'quvchi #${s.id}`,
          phoneNumber: '',
          groupId,
          groupName,
          joinedAt: today,
        });
      }
    }
  }

  cachedData = { groups, students, teachers, fetchedAt: now };
  return cachedData;
}

export async function syncLmsToDatabase() {
  const { prisma } = await import('./prisma');
  const { groups, students } = await fetchLmsData(true);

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

  const existingStudents = await prisma.erpStudent.findMany({
    where: { lmsId: { not: null } },
    select: { id: true, lmsId: true, groupId: true, fullName: true },
  });
  const byLmsAndGroup = new Map<string, { id: string; fullName: string }>();
  for (const s of existingStudents) {
    if (s.lmsId) byLmsAndGroup.set(`${s.lmsId}::${s.groupId}`, { id: s.id, fullName: s.fullName });
  }

  let studentsCreated = 0;
  let studentsUpdated = 0;

  for (const s of students) {
    const dbGroupId = lmsGroupIdToDbId.get(s.groupId);
    if (!dbGroupId) continue;

    const key = `${s.id}::${dbGroupId}`;
    const existing = byLmsAndGroup.get(key);
    if (existing) {
      if (existing.fullName !== s.fullName) {
        await prisma.erpStudent.update({
          where: { id: existing.id },
          data: { fullName: s.fullName },
        });
        studentsUpdated++;
      }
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

  return { groupsCreated, groupsUpdated, studentsCreated, studentsUpdated };
}
