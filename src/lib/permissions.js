export const groups = ['OWNER', 'SALES', 'FINANCE', 'ONBOARDING', 'SUPPORT', 'DEMO'];
const permissions = {
  SALES: ['customers', 'sales', 'quotes'],
  FINANCE: ['billing', 'customers', 'quotes', 'catalog', 'policy'],
  ONBOARDING: ['customers', 'quotes', 'prepare'],
  SUPPORT: ['customers'],
  DEMO: ['demo'],
  OWNER: ['billing', 'customers', 'sales', 'quotes', 'catalog', 'policy', 'prepare', 'control'],
};
export function can(list, permission) {
  return list?.some((key) => groups.includes(key) && permissions[key].includes(permission)) || false;
}
export function quotePermission(action) {
  if (['review', 'preview', 'draft'].includes(action)) return 'sales';
  if (['prepare', 'provision', 'owner'].includes(action)) return 'prepare';
  return 'control';
}
