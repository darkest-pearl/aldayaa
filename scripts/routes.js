import { operations, routeOperation } from '../src/lib/module-policy.js';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const root = 'src/app/';
const files = readdirSync(root, { recursive: true })
  .map(name => name.replaceAll('\\', '/'))
  .filter(name => /(^|\/)(page|route)\.[jt]sx?$/.test(name)).sort();
const pathOf = file => '/' + file.split('/').slice(0, -1).filter(part => !part.startsWith('(')).join('/');
const pages = new Map();
const endpoints = [];
const quote = value => '\x60' + value + '\x60';
const features = text => [...new Set([...text.matchAll(/FEATURE_KEYS\.(\w+)/g)].map(m => m[1]))].join(', ');
const all = 'ADMIN, MANAGER, SUPPORT';
const tenant = 'OWNER, MANAGER, SUPPORT';
const open = 'Public';
const redirects = {
  '/admin': 'Redirect to /admin/dashboard',
  '/admin/gateway-leads': 'Redirect to /platform-admin/leads',
  '/admin/login': 'Demo to /admin/dashboard, commercial operator to /platform-admin after MFA',
  '/r/[restaurantSlug]/admin/login': 'Signed in to tenant admin home',
};

function page(path, source) {
  let surface = 'Gateway';
  let access = open;
  if (path === '/customer') { surface = 'Commercial customer'; access = 'Public shell, verified session for private data'; }
  if (path.startsWith('/public')) surface = 'Demo public';
  if (path.startsWith('/r/')) {
    surface = path.includes('/admin') ? 'Tenant admin' : 'Tenant public';
    if (surface === 'Tenant admin' && !path.endsWith('/login')) {
      assert.match(source, /requireRestaurantStaffAccess\(/);
      const restricted = ['audit-logs', 'payment-provider-events'].includes(path.split('/').at(-1));
      access = restricted ? 'OWNER, MANAGER' : tenant;
      if(/\/(admin|reservations|inventory|suppliers|purchase-requests)$/.test(path))access+=', scoped OPERATOR';
      if(path.endsWith('/agents'))access='Active OWNER';
      if(path.endsWith('/assistant'))access='Active OWNER, MANAGER or OPERATOR';
      if(path.endsWith('/finance'))access='Active OWNER or scoped financial OPERATOR';
      if(path.endsWith('/service')||path.endsWith('/workforce'))access='Active OWNER, MANAGER, scoped OPERATOR';
    }
  }
  if (path.startsWith('/admin')) {
    surface = 'Demo admin';
    if (path === '/admin/users') access = 'Ungrouped demo ADMIN';
    else if (path !== '/admin/login') access = source.includes("admin.role !== 'ADMIN'") ? 'ADMIN' :
      source.includes("['ADMIN', 'MANAGER']") ? 'ADMIN, MANAGER' : all;
  }
  if (path.startsWith('/platform-admin')) {
    surface = 'Platform admin';
    access = 'MFA + ' + ({billing:'FINANCE or OWNER',customers:'all commercial groups', operations:'OWNER or FINANCE', leads:'OWNER or SALES',
      packages:'OWNER or FINANCE',quotations:'OWNER, SALES, FINANCE or ONBOARDING','demo-restaurant':'DEMO plus commercial group'}[path.split('/').at(-1)] || 'OWNER');
  }
  const notes = [redirects[path], features(source)];
  if (source.includes('PlatformRoadmapPlaceholder')) notes.push('Placeholder');
  if (source.includes('isRestaurantStaffWriteRole(staff.role)') && !path.endsWith('/admin')) notes.push('SUPPORT cannot load records');
  if (path.includes('/table/')) notes.push('Active table and token for order context');
  if (path.endsWith('/order')) notes.push('QR flag only for table context');
  if (!pages.has(surface)) pages.set(surface, []);
  pages.get(surface).push([path, access, notes.filter(Boolean).join(' \u00b7 ')]);
}

function api(path, source) {
  const handlers = source.split(/(?=export async function (?:GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)\()/);
  const helpers = handlers.shift();
  assert.ok(handlers.length, path);
  const methods = [];
  for (const body of handlers) {
    const method = body.match(/function (\w+)/)[1];
    const staff = body.includes('requireRestaurantStaff');
    let access;
    if (path.startsWith('/api/admin/users')) access = 'Ungrouped demo ADMIN';
    else if (path === '/api/platform/demo-profile/reset') access = 'Demo ADMIN, explicit DEMO for grouped operators';
    else if(path==='/api/restaurant-admin/agents'){
      assert.match(helpers,/requireRestaurantStaffAccess\(/);
      access='Active OWNER, scoped integration desk, service and mode-specific evidence requirements';
    }
    else if(path==='/api/restaurant-admin/assistant'){
      assert.match(helpers,/requireRestaurantStaffAccess\(/);
      access='Active OWNER, MANAGER or OPERATOR, authorized reports only. OWNER settings';
    }
    else if(path==='/api/platform/assistant'||path==='/api/platform/agents'){
      assert.match(helpers,/requireOperator\(request, 'control'/);
      access='MFA + OWNER';
    }
    else if(path==='/api/restaurant-admin/finance'){
      assert.match(helpers,/requireRestaurantStaffAccess\(/);
      access='Active OWNER or scoped financial OPERATOR with source entitlements';
    }
    else if(path==='/api/restaurant-admin/service'||path==='/api/restaurant-admin/workforce'){
      assert.match(helpers,/requireRestaurantStaffAccess\(/);
      access='Active manager, owner or OPERATOR with section permission and effective modules';
    }
    else if(path==='/api/restaurant-admin/branding')access='OWNER, MANAGER for media. OWNER for domains';
    else if (path === '/api/media/[restaurantSlug]/[id]') access='Published tenant media with active module';
    else if (path === '/api/commercial/webhook') {
      assert.match(body,/signedEvent\(c,\s*Buffer.concat/);
      access='Stripe test signature, 64 KiB, durable risk holds';
    }
    else if (path === '/api/platform/billing') {
      assert.match(body,/requireOperator\(request,\s*'billing'/);
      access='MFA + FINANCE or OWNER, recent MFA for writes, OWNER refund approval, trial review and immediate stops';
    }
    else if (path === '/api/security') access='Public request or scoped recovery credential plus existing MFA where enrolled';
    else if (body.includes('requireOperator(')) access='MFA + '+(path.includes('gateway-leads')?'sales':
      path.endsWith('operations')?'view or action permission':path.endsWith('commercial')?'catalog, owner for grants':'quote permission by action');
    else if (path === '/api/customer') {
      access = method === 'GET' ? 'Verified customer, current revision and scoped invoice history' : 'Single-use verification or scoped decision, sandbox checkout, renewal consent, changes, cancellation, logout';
    } else if (staff) {
      access = body.includes('requireRestaurantStaffOwnerAccess') ? 'OWNER' :
        /write: true|!isRestaurantStaffWriteRole/.test(body) ? 'OWNER, MANAGER' : tenant;
      if(/^\/api\/restaurant-admin\/(reservations|inventory|suppliers|purchase-requests)(\/|$)/.test(path))access+=', scoped OPERATOR';
      if (method !== 'GET') assert.ok(!access.includes('SUPPORT'), path);
    } else {
      const check = body.match(/require\w+\(request, \[([^\]]+)\]/) ||
        (/require\w+\(request\)/.test(body) && helpers.match(/requireAdmin\(request, \[([^\]]+)\]/));
      if (check) access = check[1].replace(/['"]/g, '');
      else if (path.endsWith('/logout')) access = 'Revoke all account sessions and clear cookie';
      else if (path === '/api/settings' || /readBody\(request, '|limit\(request, '/.test(body)) access = open;
      else throw new Error('Unclassified handler ' + path + ' ' + method);
    }
    if (method !== 'GET' && path !== '/api/commercial/webhook' && (access !== open || path.endsWith('/login'))) assert.match(body, /checkOrigin\(request\)/, path);
    const bucket = body.match(/(?:readBody|limit)\(request, '(\w+)'/);
    const flags = path === '/api/admin/tables'
      ? method === 'GET' ? 'TABLE_QR_ORDERING or limited waiter list for ADMIN/MANAGER with WAITER_ASSISTED_ORDERING' : 'TABLE_QR_ORDERING'
      : path === '/api/orders' || path === '/api/reservations'
      ? (method === 'POST' ? features(source) : '') : features(source);
    methods.push([path, method + ' \u00b7 ' + access, [flags, bucket && 'Limit ' + bucket[1]].filter(Boolean).join(' \u00b7 ')]);
  }
  endpoints.push(...methods);
}

for (const file of files) {
  const source = readFileSync(root + file, 'utf8');
  const path = pathOf(file);
  if (path.startsWith('/api/')) api(path, source);
  else page(path, source);
}
if (process.argv.includes('--build')) {
  const manifest = JSON.parse(readFileSync('.next/server/app-paths-manifest.json', 'utf8'));
  assert.deepEqual(Object.keys(manifest).filter(entry => !entry.startsWith('/_')).sort(),
    files.map(file => '/' + file.replace(/\.[^.]+$/, '')).sort());
}

function capability(path, access) {
  if(['/customer','/api/customer'].includes(path))return 'Verified relationship for service comparisons, requests, agreements and period usage (SERVICE_MARKET.md)';
  if(['/platform-admin/packages','/api/platform/commercial'].includes(path))return 'Catalog drafts, owner-controlled review, publication and dated service grants (SERVICE_MARKET.md)';
  if(['/platform-admin/quotations','/api/platform/quotations','/platform-admin/billing','/api/platform/billing'].includes(path))return 'Pinned service terms, authorized quotations and sandbox subscription changes (SERVICE_MARKET.md)';
  if(path==='/api/notification-preferences')return 'Purpose-specific preferences, verified guest requests and local loyalty with source module, reference and original phone';
  if(path.startsWith('/api/media/'))return 'WEBSITE, GALLERY for gallery uploads';
  const staff = path.match(/^\/(?:api\/restaurant-admin|r\/\[restaurantSlug\]\/admin)(?:\/([^/]+))?/);
  if (staff) {
    const name = staff[1] || 'overview';
    if (['login', 'logout'].includes(name)) return 'Account';
    assert.ok(Object.hasOwn(operations, name), path);
    if (path.startsWith('/api/')) assert.equal(routeOperation(path, access.split(' ')[0]), name, path);
    if(name==='agents')return 'Owner, native module checks or isolated standalone access, licensed mandates, explicit source selection and independent coordination gates (INTEGRATIONS.md, SPECIALISTS.md)';
    if(name==='finance')return 'Finance permission and source-specific effective grants (ACCOUNTING.md)';
    if(name==='service')return 'Section grants, manager guides, guest services, owner approvals and separately assigned specialist registers (RESTAURANT_OPERATIONS.md, SPECIALISTS.md)';
    if(name==='workforce')return 'Workforce permission, employee scope, active modules and explicit sharing for staff agent reviews (WORKFORCE.md, WORKFORCE_AGENTS.md)';
    return name === 'overview' ? 'Account, INSIGHTS for summaries' : operations[name];
  }
  if (['/recovery','/api/security'].includes(path)) return 'Recovery and enrollment';
  if (path === '/customer' || path === '/api/customer') return 'Commercial identity, application, offer, agreement, status or owner redemption';
  if (path === '/api/commercial/webhook') return 'Verified sandbox events';
  if (path === '/api/assistant') return 'AI_ORDERING, WEBSITE, MENU and ONLINE_ORDERING';
  if (path.endsWith('/billing')) return 'Sandbox finance';
  if (path === '/api/platform/quotations' || path === '/platform-admin/quotations') return 'Application review, quote versions, invitation and onboarding';
  if (path === '/api/platform/commercial' || path === '/platform-admin/packages') return 'Catalog control';
  if (path === '/platform-admin/client-restaurants') return 'Provisioning, MENU / GALLERY for starter content';
  if (path.startsWith('/platform-admin') || path.startsWith('/api/platform')) return 'Platform';
  if (path === '/' || path.startsWith('/api/gateway')) return 'Published catalog / inquiry';
  if (path === '/admin' || /\/(login|logout|users|gateway-leads)(\/|$)/.test(path)) return 'Account / platform';
  if (path === '/admin/dashboard' || path === '/api/admin/stats') return 'INSIGHTS, GALLERY for photo count';
  if (path.includes('recipe-consumption')) return 'RECIPE_CONSUMPTION';
  if (path.endsWith('orders/assisted') || path.endsWith('assisted-order')) return 'WAITER_ASSISTED_ORDERING';
  if (path === '/api/admin/tables' && access.startsWith('GET')) return 'TABLE_QR_ORDERING or limited WAITER_ASSISTED_ORDERING';
  const group = path.replace(/^\/(?:api\/admin|api|admin|public|r\/\[restaurantSlug\])\/?/, '').split('/')[0];
  const key = ({ '': 'WEBSITE', about: 'WEBSITE', 'restaurant-profile': 'WEBSITE', contact: 'CONTACT_WHATSAPP',
    order: 'ONLINE_ORDERING', 'order-cancel': 'ONLINE_ORDERING', 'track-order': 'ONLINE_ORDERING',
    table: 'TABLE_QR_ORDERING', stats: 'INSIGHTS', dashboard: 'INSIGHTS', announcement: 'ANNOUNCEMENTS' })[group] || operations[group];
  assert.ok(key, path);
  return key;
}

const total = [...pages.values()].flat().length;
const lines = [
  '# Route inventory', '',
  'Generated by `npm run routes` from src/app. ' + total + ' pages, ' + (files.length - total) + ' API paths, ' + endpoints.length + ' exported HTTP handlers. Dynamic segments use brackets. Framework-generated HEAD for GET and OPTIONS are implicit. This is source evidence, not a runtime pass.', '',
  'Demo and platform admin use the platform cookie. Missing or revoked sessions redirect to /admin/login. Platform permissions are checked by operation. See PLATFORM_OPERATIONS.md. Public tenant routes require ACTIVE status or the canonical DEMO. PAUSED permits read-only OWNER history and denies other staff and customer access. ARCHIVED denies tenant access. Roles below apply to active restaurants. Staff failures redirect to /r/[restaurantSlug]/admin/login. Staff and demo sessions are separate. Tenant APIs require a matching slug. Authentication failures return 401 or 403.', '',
  'GET /api/customer?page=1 returns up to ten subscription events and ten collections plus the initial receipt. The billing object includes a page number and more flag. Approved active custom domains map the public restaurant root and matching public subpaths only. See CUSTOM_DOMAINS.md.', '',
  'GET /api/restaurant-admin/orders and GET /api/restaurant-admin/inventory/movements return up to 50 records. Pass the returned next value as before to load older records. Order status and context filter every page. Counts, dates and text search cover loaded orders. Movement history accepts itemId.', '',
  '[Module policy and dependencies](COMMERCIAL_ACCESS.md) apply to each operation below. Flags show checks in the entry point or its local helpers. A dash means no explicit flag or special behavior found there. QR flags apply to table context only. Public tenant tracking and cancellation require slug, reference and phone. Demo customer order tracking and cancellation require reference and phone via POST. Demo reservation cancellation also requires phone. Login, logout and authenticated mutations require the configured origin. Limit names map to src/lib/request-policy.js.', '',
  'The client restaurant registry also exposes four MFA and OWNER checked server actions for creation, initialization, starter content and first owner invitations. Customer POST supports exchange and owner redemption with a single-use code, explicit acceptance or decline and sandbox checkout with a session, and logout. Exact origin, commercialRequest and separate commercialAccess or commercialDecision budgets apply. They have no standalone REST paths.', '',
];
for (const [title, rows] of [...pages, ['API', endpoints]]) {
  lines.push('## ' + title + ' (' + rows.length + ')', '', '| URL | Access | Module or surface | Flags and behavior |', '| --- | --- | --- | --- |');
  for (const [path, access, note] of rows) lines.push('| ' + quote(path) + ' | ' + access + ' | ' + capability(path, access) + ' | ' + (note || '-') + ' |');
  lines.push('');
}
writeFileSync('docs/ROUTE_INVENTORY.md', lines.join('\n'));
console.log(lines[2]);
