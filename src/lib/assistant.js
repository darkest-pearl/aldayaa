import { z } from 'zod';
import { prisma } from './prisma';
import { lockTenantWrite } from './tenant-write';
import { publicModules } from './entitlements';
import { blocked, sectionsFor, financialAccess } from './module-policy';
import { reserve, complete, configure, defaults } from './assistant-usage';
import { normalizeIntent } from './assistant-provider';
import { board } from './service-board';
import { accounting } from './accounting';
import { ensure, localDay, nextDay } from './work-time';
import { databaseTime } from './database-time';
import { minor, currencies, displayMinor } from './money';
import { orderTax } from './order-tax';

const question = z.strictObject({
  message: z.string().trim().min(1).max(420),
  language: z.enum(['en', 'ar']),
  budget: z.string().max(18).optional(),
  currency: z.enum(currencies).optional(),
  previous: z.string().max(160).optional(),
});
const channels = ['MENU', 'CART', 'STAFF'];
export function allowedTools(modules, staff) {
  if (!staff) return channels;
  const list = ['STAFF'],
    scope = sectionsFor(modules, staff.role, staff.permissions);
  if (scope.includes('REPORTS')) {
    list.push('SALES', 'DEMAND');
    if (modules.has('RESERVATIONS')) list.push('BOOKINGS');
    if (modules.has('KITCHEN_QUEUE')) list.push('KITCHEN');
  }
  if (scope.includes('STOCK')) list.push('STOCK', 'WASTE');
  if (scope.includes('PROCUREMENT')) list.push('BUY');
  if (financialAccess(modules, staff.role, staff.permissions).includes('FINANCE_REPORT')) {
    list.push('BOOKS');
    if (
      modules.has('PAYROLL') &&
      modules.has('INSIGHTS') &&
      (staff.role === 'OWNER' || staff.permissions.some((x) => ['PAY_PREPARE', 'PAY_APPROVE'].includes(x)))
    )
      list.push('LABOR');
  }
  return list;
}
async function access(tx, id, staff) {
  const modules = staff ? await lockTenantWrite(tx, staff) : await publicModules(id, tx, true);
  if (!['WEBSITE', 'MENU', 'ONLINE_ORDERING', 'AI_ORDERING'].every((k) => modules.has(k))) throw blocked();
  return modules;
}
export async function preferences(tx, staff, body) {
  const id = staff.restaurantId;
  const modules = await access(tx, id, staff);
  const owner = staff.role === 'OWNER';
  if (body) {
    if (!owner) throw blocked();
    return configure(tx, id, staff.id, 'policy', body);
  }
  const { policy, version } = (await tx.assistantSetting.findUnique({ where: { restaurantId: id } })) || defaults;
  const { currency } = await tx.restaurantProfile.findUniqueOrThrow({
    where: { restaurantId: id },
    select: { currency: true },
  });
  return { owner, currency, tools: allowedTools(modules, staff), version, ...(owner && { policy }) };
}
async function menu(tx, id, q, policy) {
  const { currency } = await tx.restaurantProfile.findUniqueOrThrow({
    where: { restaurantId: id },
    select: { currency: true },
  });
  if (q.currency) ensure(currency === q.currency, 'Refresh menu');
  const words = q.message
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((x) => x.length >= 3)
    .slice(0, 6);
  const where = {
    restaurantId: id,
    category: { restaurantId: id },
    isAvailable: true,
    OR: [{ unavailableUntil: null }, { unavailableUntil: { lte: new Date() } }],
  };
  const orderBy =
    policy.priority === 'PRICE'
      ? [{ price: 'asc' }, { id: 'asc' }]
      : [{ recommended: 'desc' }, { name: 'asc' }, { id: 'asc' }];
  const select = { id: true, name: true, price: true, priceCurrency: true, priceMinor: true, description: true };
  const hits = words.length
    ? await tx.menuItem.findMany({
        where: { ...where, AND: [{ OR: words.map((contains) => ({ name: { contains, mode: 'insensitive' } })) }] },
        select,
        take: 12,
        orderBy,
      })
    : [];
  const rows = hits.length ? hits : await tx.menuItem.findMany({ where, select, take: 24, orderBy });
  const budget = q.budget ? minor(q.budget, currency, true) : null;
  const choices = rows.flatMap((x) => {
    try {
      const amount = minor(x.price, currency);
      if (
        (x.priceMinor != null && (String(x.priceMinor) !== String(amount) || x.priceCurrency !== currency)) ||
        (budget !== null && amount > budget)
      )
        return [];
      return [
        {
          id: x.id,
          name: x.name.slice(0, 100),
          amount: String(amount),
          currency,
          description: x.description?.slice(0, 280),
        },
      ];
    } catch {
      return [];
    }
  });
  return { choices, currency, budget };
}
async function proposal(tx, id, q, policy, plan, original) {
  const { choices, currency, budget } = await menu(tx, id, q, policy);
  const lines = plan.items.map((x) => {
    const dish = choices.find((i) => i.id === x.id);
    ensure(
      dish &&
        original.some(
          (i) => i.id === x.id && i.amount === dish.amount && i.currency === dish.currency && i.name === dish.name
        ),
      'Refresh menu'
    );
    return { ...dish, quantity: x.quantity, note: policy.notes ? x.note : 'NONE' };
  });
  const items = [];
  let total = 0n;
  const tax = lines.length
    ? await orderTax(
        tx,
        id,
        currency,
        lines.map((line) => ({ itemId: line.id, quantity: line.quantity, unitMinor: line.amount }))
      )
    : null;
  for (const [index, line] of lines.entries()) {
    const amount = tax ? BigInt(tax.lines[index].total) : BigInt(line.quantity) * BigInt(line.amount);
    if (budget !== null && total + amount > budget) continue;
    total += amount;
    items.push({ ...line, lineTotal: displayMinor(amount, currency) });
  }
  return {
    tool: items.length ? plan.tool : 'STAFF',
    currency,
    total: displayMinor(total, currency),
    items,
    about: policy.about,
    contact: policy.contact,
  };
}
export async function assist(request, staff, raw) {
  if (!staff && raw?.op === 'WAITER') return waiter(raw);
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(12000)]);
  const { restaurantSlug, ...data } = raw;
  const q = question.parse(data);
  const tenant =
    staff ||
    (await prisma.restaurant.findUnique({
      where: { slug: z.string().min(1).max(160).parse(restaurantSlug) },
      select: { id: true },
    }));
  if (!tenant) throw blocked();
  const id = staff?.restaurantId || tenant.id;
  const ticket = await prisma.$transaction(
    async (tx) => {
      const modules = await access(tx, id, staff);
      const category = staff ? 'STAFF' : 'CUSTOMER';
      return reserve(tx, id, category, q.language, async (policy) => {
        const intent = normalizeIntent(
          (policy.retention === 'SESSION' && q.previous ? q.previous + ' ' : '') + q.message
        );
        const safety =
          !staff && /allerg|gluten|nut.free|حساس|مكونات|ingredients|celiac|diet|صحي|غلوتين/i.test(q.message);
        const allowed = safety ? ['STAFF'] : allowedTools(modules, staff);
        const menuRows =
          staff || safety
            ? []
            : (await menu(tx, id, q, policy)).choices.map(({ id, name, amount, currency }) => ({
                id,
                name,
                amount,
                currency,
              }));
        return {
          category,
          allowed,
          language: q.language,
          intent,
          menu: menuRows,
          ...(q.budget &&
            !staff &&
            !safety &&
            menuRows.length > 0 && { budgetMinor: String(minor(q.budget, menuRows[0].currency, true)) }),
        };
      });
    },
    { timeout: 5000 }
  );
  return complete(ticket, signal, (plan) =>
    prisma.$transaction(
      async (tx) => {
        const modules = await access(tx, id, staff);
        const setting = await tx.assistantSetting.findUnique({ where: { restaurantId: id } });
        if (setting?.version !== ticket.version || !allowedTools(modules, staff).includes(plan.tool))
          throw blocked();
        if (!staff) return proposal(tx, id, q, ticket.policy, plan, ticket.prompt.menu);
        return answer(tx, staff, modules, plan.tool, q);
      },
      { timeout: 6000 }
    )
  );
}

function scopeForStock(modules, staff) {
  return sectionsFor(modules, staff.role, staff.permissions).includes('STOCK');
}
async function answer(tx, staff, modules, tool, q) {
  const r = staff.restaurantId;
  const { currency: local } = await tx.restaurantProfile.findUniqueOrThrow({
    where: { restaurantId: r },
    select: { currency: true },
  });
  const currency = q.currency || local,
    now = await databaseTime(tx);
  const base = {
    tool,
    currency,
    asOf: now,
    scope: 'OPERATIONS',
    days: 30,
    partial: true,
    source: 'Service / Reports',
  };
  if (tool === 'STAFF') return { tool };
  if (['BOOKS', 'LABOR'].includes(tool)) {
    const { zone } = await tx.bookRule
      .findFirst({ where: { restaurantId: r, kind: 'BOOK', state: 'APPROVED' } })
      .then((x) => x?.data || {});
    ensure(zone, 'Accounting setup required');
    const to = localDay(now, zone),
      from = nextDay(to, -29);
    const result = await accounting(tx, staff, { view: 'REPORT', from, to, currency }, false);
    const partial = result.restricted || Object.values(result.checks).some(Number);
    const { revenue, gross, profit, rent } = result.current;
    const rows =
      tool === 'LABOR'
        ? result.departments.map(({ month, department, labor, overtime }) => ({
            month,
            department,
            labor,
            overtime,
          }))
        : [{ revenue, gross, profit, rent }];
    return {
      ...base,
      from,
      to,
      zone,
      scope: 'POSTED',
      partial: partial || result.more || tool === 'LABOR',
      source: 'Finance / Statements',
      rows,
    };
  }
  if (['BUY', 'STOCK', 'WASTE'].includes(tool)) {
    const section = tool === 'BUY' ? 'PROCUREMENT' : 'STOCK';
    const data = await board(tx, staff, modules, section, new URLSearchParams());
    const ids = data.items.map((x) => x.id);
    const since = new Date(+now - 28 * 86400000),
      mid = new Date(+now - 14 * 86400000);
    const trends = !scopeForStock(modules, staff)
      ? []
      : await tx.$queryRaw`SELECT "itemId" id,count(DISTINCT "createdAt"::date) FILTER(WHERE disposition='CONSUME')::int days,
 sum("quantityMicros") FILTER(WHERE disposition='CONSUME')::text consumed,
 sum("quantityMicros") FILTER(WHERE disposition IN ('WASTE','SPOILAGE','DAMAGE') AND "createdAt">=${mid})::text waste,
 sum("quantityMicros") FILTER(WHERE disposition IN ('WASTE','SPOILAGE','DAMAGE') AND "createdAt"<${mid})::text prior
 FROM "InventoryMovement" WHERE "restaurantId"=${r} AND "createdAt">=${since} AND "itemId"=ANY(${ids}::text[]) GROUP BY 1`;
    const rows = data.items.map(({ id, name, unit, currentStock, reorderLevel, pending, suggested, review }) => {
      const t = trends.find((x) => x.id === id);
      const forecast =
        scopeForStock(modules, staff) && modules.has('RECIPE_CONSUMPTION') && t?.days >= 7 && t.consumed
          ? Number(t.consumed) / 4000000
          : null;
      if (tool === 'WASTE')
        return {
          name,
          unit,
          prior: t?.prior ? Number(t.prior) / 1e6 : null,
          waste: t?.waste ? Number(t.waste) / 1e6 : null,
        };
      return {
        id,
        name,
        unit,
        currentStock,
        reorderLevel,
        forecast,
        shortage: forecast == null ? null : forecast > currentStock,
        ...(tool === 'BUY' && { pending, suggested: review ? null : suggested }),
      };
    });
    return { ...base, days: 28, source: 'Service / ' + section, scope: 'ESTIMATE', rows, partial: true };
  }
  if (tool === 'DEMAND') {
    const start = new Date(+now - 28 * 86400000),
      mid = new Date(+now - 14 * 86400000);
    const [x] = await tx.$queryRaw`SELECT count(*)::int orders,count(DISTINCT "finishedAt"::date)::int days,
 sum("totalMinor") FILTER(WHERE "finishedAt"<${mid})::text priorSales,sum("totalMinor") FILTER(WHERE "finishedAt">=${mid})::text sales
 FROM "Order" WHERE "restaurantId"=${r} AND currency=${currency} AND status='COMPLETED' AND "finishedAt">=${start} AND "finishedAt"<=${now} AND "totalMinor" IS NOT NULL`;
    return {
      ...base,
      source: 'Orders / COMPLETED',
      scope: 'ESTIMATE',
      days: 28,
      rows: [{ ...x, forecast: x.orders >= 20 && x.days >= 7 ? Math.round(x.orders / 4) : null }],
    };
  }
  const data = await board(tx, staff, modules, 'REPORTS', new URLSearchParams());
  const tickets = data.tickets.filter((x) => x.currency === currency);
  const rows =
    tool === 'BOOKINGS'
      ? data.bookings
      : tickets.map((x) =>
          tool === 'KITCHEN'
            ? { source: x.source, status: x.status, tickets: x.tickets, prepSeconds: x.prepSeconds }
            : {
                source: x.source,
                status: x.status,
                tickets: x.tickets,
                sales: x.salesMinor,
                average:
                  x.status === 'COMPLETED' && !x.legacy && x.salesMinor
                    ? String(BigInt(x.salesMinor) / BigInt(x.tickets))
                    : null,
              }
        );
  return { ...base, rows: rows.slice(0, 25) };
}

// A fixed menu choice reuses the assistant's catalog and tax projection. There
// is no free-form interpretation, provider call, staff tool or checkout here.
async function waiter(raw) {
  const b = z
    .strictObject({
      op: z.literal('WAITER'),
      restaurantSlug: z.string().min(1).max(160),
      language: z.enum(['en', 'ar']),
      budget: z.string().max(18).optional(),
      currency: z.enum(currencies),
      quantity: z.int().min(1).max(12),
      preference: z.enum(['FEATURED', 'PRICE', 'DIETARY']),
    })
    .parse(raw);
  const { id } = await prisma.restaurant.findUniqueOrThrow({
    where: { slug: b.restaurantSlug },
    select: { id: true },
  });
  return prisma.$transaction(async (tx) => {
    await access(tx, id, null);
    const [a] =
      await tx.$queryRaw`SELECT i.id FROM "AgentInstance" i WHERE i."restaurantId"=${id} AND i.kind='DIGITAL_WAITER' AND i.version=4 AND (i.policy->>'level')::int>=3 AND agent_allowed(i.id)`;
    const setting = await tx.assistantSetting.findUnique({ where: { restaurantId: id } });
    if (!a || !setting?.policy.languages.includes(b.language)) throw blocked();
    if (b.preference === 'DIETARY') return { tool: 'STAFF', items: [] };
    const q = { message: '', currency: b.currency, budget: b.budget },
      policy = { ...setting.policy, priority: b.preference };
    const { choices } = await menu(tx, id, q, policy);
    const plan = {
      tool: 'CART',
      items: choices.slice(0, 3).map((d) => ({ id: d.id, quantity: b.quantity, note: 'NONE' })),
    };
    const result = await proposal(tx, id, q, policy, plan, choices);
    if (!(await tx.$queryRaw`SELECT agent_allowed(${a.id}) ok`)[0].ok) throw blocked();
    return result;
  });
}
