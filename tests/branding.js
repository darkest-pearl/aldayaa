import assert from 'node:assert/strict';
import { request as http } from 'node:http';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { normalizeHost, verifyOwnership } from '../src/lib/domains.js';

export async function branding(t, { db, origin, login, staff, passwordHash, request }) {
  const host = 'alpha.example.test';
  const env = {
    COMMERCIAL_TEST_IPC: 'isolated',
    APP_ORIGIN: origin,
    TENANT_DOMAIN_ROUTES: JSON.stringify({ [host]: 'alpha' }),
  };
  const fetchHost = (hostname, path = '/', headers = {}, body) =>
    new Promise((resolve, reject) => {
      const req = http(
        origin + path,
        {
          method: body ? 'POST' : 'GET',
          headers: {
            host: hostname,
            'x-forwarded-host': hostname,
            'x-fixture-ip': '192.0.2.180',
            'content-type': 'application/json',
            ...headers,
          },
        },
        (res) => {
          let text = '';
          res.setEncoding('utf8');
          res.on('data', (part) => (text += part));
          res.on('end', () => resolve({ status: res.statusCode, text, headers: res.headers }));
        }
      );
      req.on('error', reject);
      req.end(body && JSON.stringify(body));
    });
  const ip = '192.0.2.177';
  await db.query(
    `INSERT INTO "RestaurantUser"(id,email,"passwordHash","restaurantId","updatedAt",role) VALUES('designer','design@example.invalid',$1,'a',now(),'OWNER')`,
    [passwordHash]
  );
  const cookie = await login({ ...staff, email: 'design@example.invalid' }, ip);
  const path = 'restaurant-admin/branding?restaurantSlug=alpha';
  const send = (body) => request(path, { cookie, ip, body });
  const data = async (res) => {
    assert.equal(res.status, 200);
    return (await res.json()).data;
  };
  await t.test('branding, tenant-owned images, replacement, hostile input and entitlement checks', async () => {
    await db.query(
      `INSERT INTO "RestaurantUser"(id,email,"passwordHash","restaurantId","updatedAt",role) VALUES('bowner','second@example.invalid',$1,'b',now(),'OWNER')`,
      [passwordHash]
    );
    const other = await login({ ...staff, restaurantSlug: 'beta', email: 'second@example.invalid' }, ip);
    const support = await login({ ...staff, email: 'support@example.invalid' }, ip);
    assert.equal((await request(path, { cookie: support })).status, 403);
    const bytes = await sharp({ create: { width: 16, height: 12, channels: 3, background: '#112233' } })
      .png()
      .toBuffer();
    const upload = (body, extra = '', token = cookie, slug = 'alpha') =>
      fetch(origin + '/api/' + path.replace('alpha', slug) + '&label=Example&purpose=' + extra, {
        method: 'POST',
        headers: { origin, cookie: token, 'x-fixture-ip': ip, 'content-type': 'image/png' },
        body,
      });
    assert.ok(!(await upload('<svg/>', 'cover')).ok);
    assert.ok(!(await upload(bytes, 'gallery', other, 'beta')).ok);
    const old = await data(await upload(bytes, 'cover'));
    const media = await data(await upload(bytes, 'cover&replace=' + old.id));
    assert.equal((await fetch(origin + old.url)).status, 404);
    assert.equal((await fetch(origin + media.url)).status, 404);
    assert.equal(
      (await request(path + '&preview=' + media.id, { cookie })).headers.get('content-type'),
      'image/webp'
    );
    assert.equal((await request(path + '&preview=' + media.id, { cookie: support })).status, 403);
    assert.equal((await fetch(origin + media.url.replace('/alpha/', '/beta/'))).status, 404);
    assert.equal(
      (await request(path.replace('alpha', 'beta'), { cookie: other, body: { action: 'delete', id: media.id } }))
        .status,
      403
    );
    const profile = (await data(await request('restaurant-admin/profile?restaurantSlug=alpha', { cookie })))
      .profile;
    const update = (extra) =>
      request('restaurant-admin/profile', {
        cookie,
        method: 'PUT',
        body: { ...profile, restaurantSlug: 'alpha', ...extra },
      });
    assert.equal((await update({ primaryColor: 'red;url(x)' })).status, 400);
    assert.equal((await update({ instagramUrl: 'javascript:alert(0)' })).status, 400);
    assert.equal((await update({ coverUrl: media.url.replace('alpha', 'beta') })).status, 403);
    await data(
      await update({
        coverUrl: media.url,
        description: 'Sunrise dining',
        arabic: { description: '\u0645\u0637\u0639\u0645' },
      })
    );
    assert.equal((await fetch(origin + media.url)).status, 200);
    const gallery = await data(await upload(bytes, 'gallery'));
    assert.equal((await fetch(origin + gallery.url)).status, 404);
    await data(await send({ action: 'publish', id: gallery.id }));
    assert.equal((await fetch(origin + gallery.url)).status, 200);
    assert.ok((await db.query(`SELECT id FROM "RestaurantAuditLog" WHERE action='MEDIA_REMOVED'`)).rowCount);
  });
  await t.test(
    'DNS proof, host and origin isolation, canonical selection, revocation and fresh challenge',
    async () => {
      assert.throws(() => normalizeHost('example.test:8080'));
      assert.equal(normalizeHost('ALPHA.EXAMPLE.TEST.'), host);
      await db.query(`UPDATE "Restaurant" SET type='CLIENT' WHERE id='a'`);
      const client = new PrismaClient({
        adapter: new PrismaPg({
          connectionString:
            db.connectionParameters.connectionString || `postgresql://${db.user}@127.0.0.1:${db.port}/postgres`,
        }),
      });
      try {
        const { id } = await data(await send({ action: 'claim', host }));
        const read = () => client.tenantDomain.findUniqueOrThrow({ where: { id } });
        const { challenge } = await read();
        const proof = async (name) => {
          assert.equal(name, '_aldayaa.' + host);
          return [['aldayaa=', challenge]];
        };
        assert.ok(!(await send({ action: 'claim', host })).ok);
        assert.equal((await fetchHost('arbitrary.example.test')).status, 421);
        assert.equal((await fetchHost(host)).status, 404);
        await assert.rejects(verifyOwnership(client, id, async () => []));
        await verifyOwnership(client, id, proof);
        assert.equal((await read()).state, 'VERIFIED');
        await verifyOwnership(client, id, proof, true, env);
        await data(await send({ action: 'canonical', id }));
        const a = await fetchHost(host);
        assert.equal((await fetchHost(host, '/menu')).status, 200);
        const arabic = await fetchHost(host, '/', { cookie: 'language=ar; ' + cookie });
        assert.ok(arabic.text.includes('dir="rtl"') && !arabic.headers['set-cookie']);
        assert.equal(a.status, 200);
        assert.ok(a.text.includes('Sunrise dining') && a.text.includes('https://' + host + '/'));
        assert.match(a.headers['cache-control'], /no-store/);
        assert.equal((await fetchHost(host, '/', { 'x-forwarded-host': 'beta.example.test' })).status, 421);
        assert.equal((await fetchHost(host, '/admin/login', { cookie })).status, 421);
        assert.equal((await fetchHost(host, '/r/beta/menu')).status, 421);
        assert.equal((await fetchHost('beta.example.test')).status, 404);
        assert.equal((await fetchHost(host, '/api/orders', { origin }, { restaurantSlug: 'alpha' })).status, 421);
        assert.equal(
          (await fetchHost(host, '/api/orders', { origin: 'https://' + host }, { restaurantSlug: 'beta' })).status,
          403
        );
        assert.equal(
          (await fetchHost(host, '/api/orders', { origin: 'https://' + host }, { restaurantSlug: 'alpha' })).status,
          400
        );
        await data(await send({ action: 'revoke', id }));
        assert.equal((await fetchHost(host)).status, 404);
        const next = await data(await send({ action: 'claim', host }));
        await assert.rejects(verifyOwnership(client, next.id, proof));
      } finally {
        await client.$disconnect();
        await db.query(`UPDATE "Restaurant" SET type='DEMO' WHERE id='a'`);
      }
    }
  );
  await t.test(
    'keyboard language choice persists, RTL on desktop and mobile, public modules stay scoped',
    async () => {
      const browser = await chromium.launch();
      try {
        const page = await browser.newPage();
        page.setDefaultTimeout(5500);
        const image = await fetch(origin + '/_next/image?url=%2Fimages%2Ffood-mezze.jpg&w=640&q=75');
        assert.equal(image.status, 200);
        assert.match(image.headers.get('content-type'), /^image\//);
        await page.goto(origin + '/');
        await page.waitForFunction(() => document.querySelector('.language')?.dataset.ready === 'true');
        await page.keyboard.press('Tab');
        assert.equal(await page.locator('.skip-link').evaluate((e) => e === document.activeElement), true);
        await page.keyboard.press('Tab');
        await Promise.all([page.waitForEvent('load'), page.keyboard.press('Enter')]);
        for (const width of [1280, 390]) {
          await page.setViewportSize({ width, height: 840 });
          for (const route of [
            '/',
            '/r/alpha',
            '/r/alpha/menu',
            '/r/alpha/order',
            '/r/beta/reservations',
            '/r/beta',
            '/admin/login',
            '/customer',
          ]) {
            await page.goto(origin + route);
            assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
            assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth), route + ' overflow');
            if (route === '/r/alpha') await page.getByText('\u0645\u0637\u0639\u0645', { exact: true }).waitFor();
            if (route === '/r/beta/reservations')
              assert.equal(await page.locator('a[href^="https://wa.me/"]').count(), 0);
            if (route === '/r/beta') assert.equal(await page.locator('a[href$="/gallery"]').count(), 0);
          }
        }
      } finally {
        await browser.close();
      }
    }
  );
}
