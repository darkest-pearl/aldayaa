// Reviewed first-party data contracts. No user-defined hosts, code or scopes.
export const domains = {
  STOCK: ['balance', 'minimum', 'received', 'issued', 'unit'],
  BUY: ['supplier', 'pending', 'due', 'unit'],
  SALES: ['product', 'orders', 'delayed', 'sold', 'cost', 'gross'],
  TABLES: ['booked', 'capacity', 'waiting'],
  COVER: ['available', 'needed'],
  BOOK: ['assets', 'liabilities', 'approved'],
};
export const providers = {
  INVENTORY: 'STOCK',
  PROCUREMENT: 'BUY',
  POS: 'SALES',
  RESERVATIONS: 'TABLES',
  WORKFORCE: 'COVER',
  ACCOUNTING: 'BOOK',
  FILE: null,
};
export const recommendations = {
  INVENTORY: ['Check stock below minimum', 'تحقق من المخزون دون الحد الأدنى'],
  PROCUREMENT: ['Review overdue supplier deliveries', 'راجع توريدات الموردين المتأخرة'],
  OPERATIONS: ['Investigate delayed orders', 'تحقق من الطلبات المتأخرة'],
  CONTROLLER: ['Review liabilities exceeding assets', 'راجع الالتزامات التي تتجاوز الأصول'],
  RECEPTION: ['Review capacity and waiting requests', 'راجع السعة وطلبات الانتظار'],
  WORKFORCE: ['Review coverage gaps', 'راجع نقص التغطية'],
  MENU_ANALYST: ['Review items below reported cost', 'راجع الأصناف المباعة بأقل من التكلفة'],
  EXECUTIVE: ['Review delay and cost exceptions', 'راجع حالات التأخر والتكلفة'],
};
export const capability = {
  INVENTORY: 'STOCK',
  PROCUREMENT: 'BUY',
  OPERATIONS: 'SALES',
  CONTROLLER: 'BOOK',
  RECEPTION: 'TABLES',
  WORKFORCE: 'COVER',
  MENU_ANALYST: 'SALES',
  EXECUTIVE: 'SALES',
};
export const catalog = Object.entries(providers).map(([provider, key]) => ({
  provider,
  version: 1,
  schemas: key ? [key] : Object.keys(domains),
  fields: ['externalId', 'revision', 'period', 'observedAt', 'currency', 'zone', 'complete'],
  scope: 'SUMMARY_READ',
  credentials: 'EPHEMERAL_FIXTURE',
  freshMinutes: 60,
  qualification: 'SYNTHETIC_ONLY',
  limit: 256,
}));
export function contract(kind, mode) {
  if (
    !Object.hasOwn(capability, kind) ||
    !['EXTERNAL', 'HYBRID'].includes(mode) ||
    (mode === 'HYBRID' && kind !== 'INVENTORY')
  )
    return null;
  const domain = capability[kind];
  return {
    mode,
    domain,
    version: 1,
    scope: 'SUMMARY_READ',
    providers: catalog.filter((x) => x.schemas.includes(domain)).map((x) => x.provider),
    fields: domains[domain],
    freshMinutes: 60,
    complete: true,
    authority: mode === 'EXTERNAL' ? 'ONE_SOURCE' : 'NATIVE_MATCH_REQUIRED',
    actions: [],
    qualification: 'SYNTHETIC_ONLY',
  };
}
export function standalone(market) {
  return (
    !!market?.length &&
    market.every(
      (x) =>
        x.offer?.data?.modules?.length === 0 &&
        x.services.length &&
        x.services.every((s) => s.data.connection?.mode === 'EXTERNAL' && !s.data.requires.length)
    )
  );
}
