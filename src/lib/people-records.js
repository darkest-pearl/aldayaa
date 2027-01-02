import { z } from 'zod';
import { blocked } from './module-policy';
import { ensure } from './work-time';
import { instant } from './wall-time';
const id = z.string().trim().min(1).max(100),
  day = z.iso.date().regex(/^20/),
  bool = z.boolean();
const whole = (max, min = 0) => z.coerce.number().int().min(min).max(max);
const slot = { day, templateId: id },
  subject = { employeeId: id };
const schemas = {
  TARGET: [
    'OWNER',
    { ...slot, department: id, position: id, seats: whole(100), capacity: whole(1000, 1), undesirable: bool, qualification:z.union([id,z.literal("")]).optional() },
  ],
  AVAILABLE: ['SCHEDULING', { ...slot, ...subject, preference: z.enum(['YES', 'PREFER', 'AVOID', 'NO']) }],
  CHECKLIST: [
    'HR',
    {
      ...subject,
      item: z.enum(['ONBOARD', 'OFFBOARD', 'DOCUMENT', 'AGREEMENT', 'ACCESS', 'HANDOFF']),
      due: day,
      done: bool,
    },
  ],
  COURSE: [
    'OWNER',
    {
      title: id,
      position: id,
      material: z.string().trim().min(1).max(3000),
      repeat: whole(3650),
      verify: bool,
      active: bool,
    },
  ],
  ENROL: ['HR', { ...subject, course: id, due: day }],
  PROGRESS: ['SELF', { assignment: id, percent: whole(100, 1), acknowledge: bool }],
  VERIFY: ['HR', { assignment: id }],
  VACANCY: ['OWNER', { title: id, criteria: z.string().trim().min(1).max(400), active: bool }],
};
const active = (e, today) => e?.status === 'ACTIVE' && e.startDate <= today && (!e.endDate || e.endDate >= today);
const keys = {
  TARGET: (b) => JSON.stringify([b.day, b.templateId, b.department, b.position]),
  AVAILABLE: (b) => JSON.stringify([b.day, b.templateId, b.employeeId]),
  CHECKLIST: (b) => b.employeeId + ':' + b.item,
  COURSE: (b) => b.title,
  VACANCY: (b) => b.title,
  ENROL: (b) => b.employeeId + ':' + b.course,
  PROGRESS: (b) => b.assignment,
  VERIFY: (b) => b.assignment,
};
async function applicant(c, raw) {
  const { tx, restaurantId, actorId, only, now, zone, today } = c;
  only('HR');
  const b = z
    .discriminatedUnion('op', [
      z.strictObject({ op: z.literal('ADD'), vacancyId: id, days: whole(90, 1) }),
      z.strictObject({ op: z.literal('PURGE') }),
      z.strictObject({
        op: z.literal('UPDATE'),
        id,
        revision: whole(100000, 1),
        state: z.enum(['MISSING', 'REVIEW', 'INTERVIEW', 'HIRED', 'HANDOFF', 'CLOSED', 'ERASE']),
        day: day.optional(),
        time: z
          .string()
          .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
          .optional(),
      }),
    ])
    .parse(raw);
  await tx.applicant.deleteMany({ where: { restaurantId, retainUntil: { lte: now } } });
  const select = { id: true };
  if (b.op === 'PURGE') return { id: 'retention' };
  if (b.op === 'ADD') {
    const v = await current(c, 'VACANCY', b.vacancyId);
    ensure(v?.data.active);
    return tx.applicant.create({
      data: {
        restaurantId,
        actorId,
        vacancyId: v.id,
        state: 'INTAKE',
        revision: 1,
        retainUntil: new Date(+now + b.days * 86400000),
      },
      select,
    });
  }
  const where = { restaurantId, id: b.id, revision: b.revision, retainUntil: { gt: now } };
  const row = await tx.applicant.findFirst({ where });
  if (!row) throw blocked();
  if (b.state === 'ERASE') return tx.applicant.delete({ where, select });
  const state = b.state;
  if (state === 'HIRED') {
    only('OWNER');
    ensure(['REVIEW', 'INTERVIEW'].includes(row.state));
  }
  if (state === 'HANDOFF') ensure(row.state === 'HIRED');
  else ensure(!['HANDOFF', 'HIRED', 'CLOSED'].includes(row.state));
  if (!['HANDOFF', 'CLOSED'].includes(state)) ensure((await current(c, 'VACANCY', row.vacancyId))?.data.active);
  let interviewAt = null;
  if (state === 'INTERVIEW') {
    ensure(b.day >= today && b.time);
    interviewAt = instant(b.day, b.time, zone);
    ensure(interviewAt > now && interviewAt < row.retainUntil);
    ensure(!(await tx.applicant.count({ where: { restaurantId, interviewAt, id: { not: b.id } } })));
  }
  return tx.applicant.update({
    where,
    data: {
      actorId,
      state,
      ...(state === 'HIRED' ? { hiredBy: actorId, hiredAt: now } : {}),
      revision: { increment: 1 },
      interviewAt,
    },
    select,
  });
}
async function current({ tx, restaurantId }, kind, id) {
  return (
    await tx.$queryRaw`SELECT * FROM people_latest WHERE "restaurantId"=${restaurantId} AND kind=${kind} AND id=${id}`
  )[0];
}
export async function peopleWrite(c, raw) {
  const { tx, restaurantId, actorId, zone, only, has, base, today } = c;
  const { kind, ...args } = raw;
  if (kind === 'INTAKE') {
    const result = await applicant(c, args);
    await c.audit(kind, 'intake', { operation: args.state || args.op, revision: args.revision });
    return result;
  }
  if (!Object.hasOwn(schemas, kind)) throw blocked();
  const [permission, shape] = schemas[kind];
  const { revision, ...data } = z.strictObject({ ...shape, revision: whole(100000) }).parse(args);
  let employeeId = data.employeeId;
  if (kind === 'VERIFY' || kind === 'PROGRESS') {
    const assignment = await current(c, 'ENROL', data.assignment);
    if (!assignment || !(await current(c, 'COURSE', assignment.data.course))?.data.active) throw blocked();
    employeeId = assignment.employeeId;
  }
  const person = employeeId
    ? await tx.employee.findFirst({
        where: { restaurantId, id: employeeId },
        select: { accountId: true, status: true, startDate: true, endDate: true, position: true },
      })
    : null;
  if (employeeId && !person) throw blocked();
  if (kind === 'CHECKLIST' && ['DOCUMENT', 'AGREEMENT'].includes(data.item)) only('OWNER');
  const mine = person?.accountId === actorId && has('SELF') && active(person, today);
  if (!(kind === 'AVAILABLE' && mine)) only(permission);
  if (['PROGRESS', 'VERIFY', 'ENROL'].includes(kind)) ensure(active(person, today));
  if (kind === 'PROGRESS' && !mine) throw blocked();
  if (kind === 'VERIFY') {
    if (person.accountId === actorId) throw blocked();
    const progress = await tx.peopleRecord.findFirst({
      where: { restaurantId, employeeId, kind: 'PROGRESS', key: data.assignment },
      orderBy: { revision: 'desc' },
    });
    ensure(
      !revision &&
        progress?.data.acknowledge &&
        progress.data.percent === 100 &&
        progress.actorId === person.accountId
    );
  }
  if (data.templateId) {
    ensure(await tx.shiftTemplate.count({ where: { restaurantId, id: data.templateId, rest: false } }));
    data.zone = zone;
  }
  if(kind==='TARGET'&&data.qualification){
    const course=await current(c,'COURSE',data.qualification);
    ensure(course?.data.active && course.data.verify && course.data.position===data.position);
  }
  if (kind === 'ENROL') {
    const course = await current(c, 'COURSE', data.course);
    ensure(data.due >= today && course?.data.active && course.data.position === person.position);
  }
  const key = keys[kind](data);
  const prior = await tx.peopleRecord.findFirst({
    where: { restaurantId, kind, key },
    orderBy: { revision: 'desc' },
  });
  ensure((prior?.revision || 0) === revision);
  if (kind === 'PROGRESS')
    ensure((data.percent === 100) === data.acknowledge && data.percent > (prior?.data.percent || 0));
  if (kind === 'ENROL' && prior) {
    const course = await current(c, 'COURSE', data.course);
    if (course.data.verify)
      ensure(await tx.peopleRecord.count({ where: { restaurantId, kind: 'VERIFY', key: prior.id } }));
    ensure(
      await tx.peopleRecord.count({
        where: { restaurantId, key: prior.id, kind: 'PROGRESS', data: { path: ['percent'], equals: 100 } },
      })
    );
  }
  const row = await tx.peopleRecord.create({
    data: { ...base, kind, employeeId, key, revision: revision + 1, data },
    select: { id: true, revision: true },
  });
  await c.audit(kind, row.id, { revision: row.revision });
  return row;
}
export async function peopleRead(c, raw) {
  const { tx, restaurantId, actorId, has, now, today, owner, zone } = c;
  const { page } = z.strictObject({ view: z.literal('PEOPLE'), page: whole(5000).default(0) }).parse(raw);
  const hr = has('HR'),
    schedule = has('SCHEDULING');
  const self = has('SELF')
    ? await tx.employee.findFirst({
        where: { restaurantId, accountId: actorId },
        select: { id: true, status: true, startDate: true, endDate: true },
      })
    : null;
  const me = active(self, today) ? self.id : null;
  const kinds = [
    ...(hr ? ['COURSE', 'ENROL', 'VERIFY', 'PROGRESS', 'CHECKLIST', 'VACANCY'] : []),
    ...(schedule ? ['AVAILABLE', 'TARGET'] : []),
  ];
  const records =
    await tx.$queryRaw`SELECT id,kind,revision,data,"employeeId" FROM people_latest WHERE "restaurantId"=${restaurantId}
  AND (kind=ANY(${kinds}::text[]) OR ("employeeId"=${me} AND kind IN ('AVAILABLE','ENROL','PROGRESS','VERIFY')))
 ORDER BY "createdAt" DESC,id LIMIT 100 OFFSET ${page * 100}`;
  const assigned = records.filter((x) => x.kind === 'ENROL' && x.employeeId === me).map((x) => x.data.course);
  const materials = me
    ? await tx.$queryRaw`SELECT id,data,revision FROM people_latest WHERE "restaurantId"=${restaurantId} AND kind='COURSE' AND id=ANY(${assigned}::text[]) AND data->>'active'='true'`
    : [];
  const candidates = hr
    ? await tx.applicant.findMany({
        where: { restaurantId, retainUntil: { gt: now } },
        omit: { actorId: true, restaurantId: true, hiredBy: true },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        take: 100,
        skip: 100 * page,
      })
    : [];
  const templates =
    schedule || me
      ? await tx.shiftTemplate.findMany({
          where: { restaurantId, rest: false },
          select: { id: true, name: true, start: true, end: true },
          orderBy: { name: 'asc' },
          take: 300,
        })
      : [];
  const staff =
    hr || schedule
      ? await tx.employee.findMany({
          where: { restaurantId },
          select: { id: true, number: true, department: true, position: true },
          orderBy: { number: 'asc' },
          take: 100,
          skip: page * 100,
        })
      : [];
  return { today, zone, hr, schedule, me, owner, records, materials, candidates, templates, staff };
}
