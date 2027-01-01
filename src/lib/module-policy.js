import { FEATURE_KEY_VALUES } from './features.js';

export const operations = Object.freeze({
  agents: 'WEBSITE',
  assistant: 'AI_ORDERING',
  finance: 'WEBSITE',
  workforce: 'EMPLOYEE_MANAGEMENT',
  service: 'ACCOUNT',
  overview: 'ACCOUNT',
  menu: 'MENU',
  gallery: 'GALLERY',
  reservations: 'RESERVATIONS',
  orders: 'ONLINE_ORDERING',
  kitchen: 'KITCHEN_QUEUE',
  tables: 'TABLE_QR_ORDERING',
  inventory: 'INVENTORY',
  recipes: 'RECIPE_CONSUMPTION',
  suppliers: 'SUPPLIER_REQUESTS',
  'purchase-requests': 'SUPPLIER_REQUESTS',
  'purchase-invoices': 'INVOICE_TRACKING',
  reports: 'INSIGHTS',
  settings: 'WEBSITE',
  profile: 'WEBSITE',
  branding: 'WEBSITE',
  'payment-settings': 'WEBSITE',
  'payment-provider-events': 'WEBSITE',
  'audit-logs': 'WEBSITE',
  staff: 'WEBSITE',
});
export const blocked = () => Object.assign(new Error('Module access denied'), { code: 'FORBIDDEN' });
export function invalid(message) {
  throw Object.assign(new Error(message), { status: 400 });
}

export function graph(rows, demo = false) {
  const catalog = new Map(
    rows
      .filter(
        (row) =>
          FEATURE_KEY_VALUES.includes(row.key) &&
          (row.availability === 'AVAILABLE' || (demo && row.availability === 'DEMO_ONLY'))
      )
      .map((row) => [row.key, row])
  );
  // A broken edge invalidates only the branch that reaches it.
  const valid = new Map();
  function visit(key) {
    if (valid.has(key)) return valid.get(key);
    const entry = catalog.get(key);
    valid.set(key, false); // revisiting this path detects a cycle
    if (!Array.isArray(entry?.dependencies) || !entry.dependencies.every(visit)) return false;
    valid.set(key, true);
    return true;
  }
  return new Map([...catalog].filter(([key]) => visit(key)));
}

export function validateSet(catalog, keys) {
  if (!catalog.has('WEBSITE') || !keys.includes('WEBSITE')) invalid('Required module missing');
  const selected = new Set(keys);
  if (selected.size !== keys.length) invalid('Duplicate modules');
  for (const entry of catalog.values()) {
    if (entry.required && !selected.has(entry.key)) invalid('Required module missing');
  }
  for (const key of selected) {
    const entry = catalog.get(key);
    if (!entry) invalid('Module unavailable');
    for (const parent of entry.dependencies) {
      if (!selected.has(parent)) invalid(key + ' requires ' + parent);
    }
  }
}

export function usable(catalog, granted, configured) {
  const result = new Set();
  function has(key) {
    const row = catalog.get(key);
    if (!row || !granted.has(key) || !configured.has(key)) return false;
    if (!row.dependencies.every(has)) return false;
    result.add(key);
    return true;
  }
  for (const key of catalog.keys()) has(key);
  return result;
}

export const permissions = [
  'WAITER',
  'KITCHEN',
  'CASHIER',
  'INVENTORY',
  'PROCUREMENT',
  'RESERVATIONS',
  'HR',
  'SCHEDULING',
  'TIMEKEEPING',
  'PAY_PREPARE',
  'PAY_APPROVE',
  'SELF',
  'FINANCE_PREPARE',
  'FINANCE_APPROVE',
  'FINANCE_REPORT',
  'TAX_ADMIN',
];
export function financialAccess(modules, role, permissions = []) {
  if (!modules.has('WEBSITE') || !['OWNER', 'OPERATOR'].includes(role)) return [];
  return ['FINANCE_PREPARE', 'FINANCE_APPROVE', 'FINANCE_REPORT', 'TAX_ADMIN'].filter(
    (k) => (role === 'OWNER' || permissions.includes(k)) && (k !== 'TAX_ADMIN' || modules.has('TAX_REPORTS'))
  );
}
export function workforceAccess(modules, role, assigned = []) {
  if (!modules.has('EMPLOYEE_MANAGEMENT') || !['OWNER', 'MANAGER', 'OPERATOR'].includes(role)) return [];
  return ['HR', 'SCHEDULING', 'TIMEKEEPING', 'PAY_PREPARE', 'PAY_APPROVE', 'SELF'].filter(
    (key) =>
      (key !== 'TIMEKEEPING' || modules.has('ATTENDANCE')) &&
      (!key.startsWith('PAY_') || modules.has('PAYROLL')) &&
      (role === 'OWNER' ||
        (role === 'MANAGER' && ['SCHEDULING', 'TIMEKEEPING'].includes(key)) ||
        (role === 'OPERATOR' && assigned.includes(key)))
  );
}
const sections = {
  TABLES: 'TABLE_QR_ORDERING',
  WAITER: 'WAITER_ASSISTED_ORDERING',
  KITCHEN: 'KITCHEN_QUEUE',
  CASHIER: 'ONLINE_ORDERING',
  INVENTORY: 'INVENTORY',
  RESERVATIONS: 'RESERVATIONS',
  REPORTS: 'INSIGHTS',
  MENU: 'MENU',
  DRAWER: 'CASH_RECONCILIATION',
  PROCUREMENT: 'SUPPLIER_REQUESTS',
  STOCK: 'INVENTORY',
  NOTICES: 'WEBSITE',
  BULLETIN: 'WEBSITE',
};
export function sectionsFor(modules, role, assigned = []) {
  const manager = ['OWNER', 'MANAGER'].includes(role);
  return Object.keys(sections).filter(
    (key) =>
      modules.has(sections[key]) &&
      (manager ||
        (role === 'OPERATOR' &&
          assigned.includes({ DRAWER: 'CASHIER', STOCK: 'INVENTORY' }[key] || key) &&
          (permissions.includes(key) || ['DRAWER', 'STOCK'].includes(key)))) &&
      (key !== 'NOTICES' || modules.has('RESERVATIONS') || modules.has('ONLINE_ORDERING')) &&
      (key !== 'BULLETIN' || modules.has('ANNOUNCEMENTS') || modules.has('CONTACT_WHATSAPP')) &&
      (key !== 'TABLES' || !modules.has('WAITER_ASSISTED_ORDERING')) &&
      (key !== 'WAITER' || (modules.has('ONLINE_ORDERING') && modules.has('TABLE_QR_ORDERING')))
  );
}
export function operationAllowed(operation, modules, role, write, assigned = []) {
  if (!['OWNER', 'MANAGER', 'SUPPORT', 'OPERATOR'].includes(role)) return false;
  if (operation === 'agents') return role === 'OWNER' && modules.has('WEBSITE');
  if (operation === 'assistant') return role !== 'SUPPORT' && ['AI_ORDERING', 'WEBSITE', 'MENU', 'ONLINE_ORDERING'].every(k => modules.has(k));
  if (operation === 'finance') return financialAccess(modules, role, assigned).length > 0;
  if (operation === 'workforce') return workforceAccess(modules, role, assigned).length > 0;
  if (operation === 'service') return sectionsFor(modules, role, assigned).length > 0 ||
    (modules.has('WEBSITE') && ['OWNER','MANAGER'].includes(role));
  if (role === 'OPERATOR' && operation !== 'overview') {
    const capability = {
      inventory: 'INVENTORY',
      suppliers: 'PROCUREMENT',
      'purchase-requests': 'PROCUREMENT',
      reservations: 'RESERVATIONS',
    }[operation];
    if (!capability || !assigned.includes(capability)) return false;
  }
  if (!Object.hasOwn(operations, operation)) return false;
  if (operation === 'overview') return !write;
  if (write && role === 'SUPPORT') return false;
  if (operation === 'staff' && write && role !== 'OWNER') return false;
  if (['audit-logs', 'payment-provider-events'].includes(operation) && role === 'SUPPORT') return false;
  return modules.has(operations[operation]);
}

// Explicit method and path allowlist. Dynamic IDs are scoped again in each query.
const registered = {
  agents: 'GET POST',
  assistant: 'GET POST',
  finance: 'GET POST',
  workforce: 'GET POST',
  service: 'GET POST',
  'audit-logs': 'GET',
  'gallery/categories/[id]': 'PUT DELETE',
  'gallery/categories': 'GET POST',
  'gallery/photos/[id]': 'PUT DELETE',
  'gallery/photos': 'GET POST',
  'inventory/items/[id]': 'PUT DELETE',
  'inventory/items': 'GET POST',
  'inventory/movements': 'GET POST',
  'kitchen/[id]': 'PUT',
  kitchen: 'GET',
  'menu/categories/[id]': 'PUT DELETE',
  'menu/categories': 'GET POST',
  'menu/items/[id]': 'PUT DELETE',
  'menu/items': 'GET POST',
  'orders/[id]': 'PUT',
  orders: 'GET',
  'payment-provider-events': 'GET',
  'payment-settings': 'GET PUT',
  branding: 'GET POST',
  profile: 'GET PUT',
  'purchase-invoices/[id]/payments/[paymentId]': 'PUT',
  'purchase-invoices/[id]/payments': 'GET POST',
  'purchase-invoices/[id]': 'GET PUT',
  'purchase-invoices': 'GET POST',
  'purchase-requests/[id]/receive': 'POST',
  'purchase-requests/[id]': 'GET PUT',
  'purchase-requests': 'GET POST',
  'recipes/[id]/ingredients': 'GET POST PUT DELETE',
  'recipes/[id]': 'GET PUT',
  'recipes/apply': 'POST',
  'recipes/preview': 'GET',
  recipes: 'GET POST',
  'reports/summary': 'GET',
  'reservations/[id]': 'PUT',
  reservations: 'GET',
  settings: 'GET PUT',
  'staff/[id]': 'PUT',
  staff: 'GET POST',
  'suppliers/[id]': 'GET PUT',
  suppliers: 'GET POST',
  'tables/[id]': 'PUT DELETE',
  tables: 'GET POST',
};
const patterns = Object.entries(registered).map(([path, verbs]) => ({
  operation: path.split('/')[0],
  segments: path.split('/'),
  methods: verbs.split(' '),
}));
export function routeOperation(path, method) {
  if (!path.startsWith('/api/restaurant-admin/')) return null;
  const parts = path.slice('/api/restaurant-admin/'.length).split('/');
  const route = patterns.find(
    ({ segments, methods }) =>
      methods.includes(method) &&
      parts.length === segments.length &&
      segments.every((s, i) => (s.startsWith('[') ? Boolean(parts[i]) && !/%2f/i.test(parts[i]) : s === parts[i]))
  );
  return route?.operation || null;
}
