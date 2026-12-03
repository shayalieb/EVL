import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { PrismaClient } from '@prisma/client';
import { lockDownEnvironment, resetAllTables, seedTenant } from './support/bleedHarness.js';

lockDownEnvironment();
const [{ app }, { prisma }] = await Promise.all([import('../src/index.js'), import('../src/lib/prisma.js')]);
const rawPrisma = new PrismaClient();

let server;
let baseUrl;
let counter = 0;
before(async () => {
  server = await new Promise((resolve, reject) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); s.once('error', reject); });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await rawPrisma.$disconnect();
  await prisma.$disconnect();
});

async function send(method, path, { cookie, body } = {}) {
  counter += 1;
  const headers = { 'x-forwarded-for': `10.8.${(counter >> 8) & 255}.${counter & 255}`, 'content-type': 'application/json' };
  if (cookie) headers.cookie = cookie;
  const response = await fetch(`${baseUrl}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: response.status, json, cookies: response.headers.getSetCookie?.() || [] };
}

async function login(tenant) {
  const r = await send('POST', '/api/auth/login', { body: { email: tenant.user.email, password: tenant.password } });
  assert.equal(r.status, 200);
  return r.cookies.map((v) => v.split(';', 1)[0]).join('; ');
}

test('lists default to newest added first for bookings and events', { timeout: 120_000 }, async () => {
  await resetAllTables(prisma);
  const t = await seedTenant(rawPrisma, 'A', 'band_orchestra');
  const cookie = await login(t);
  for (const kind of ['bookings', 'events']) {
    const nameField = kind === 'bookings' ? 'eventName' : 'name';
    const ids = [];
    // Later-created rows get EARLIER event dates, so date order and added order disagree.
    for (let i = 0; i < 3; i += 1) {
      const id = `order-${kind}-${i}`;
      const r = await send('POST', `/api/${kind}`, { cookie, body: { id, [nameField]: `Order ${i}`, eventDate: `2031-0${3 - i}-15` } });
      assert.equal(r.status, 201, JSON.stringify(r.json));
      ids.push(id);
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    const list = await send('GET', `/api/${kind}?page=1&pageSize=50`, { cookie });
    const rows = (list.json.items || list.json[kind]?.items || []).map((x) => x.id).filter((id) => id.startsWith('order-'));
    assert.deepEqual(rows, [...ids].reverse(), `${kind}: newest added first by default`);
    const byDate = await send('GET', `/api/${kind}?page=1&pageSize=50&sort=eventDate&direction=asc`, { cookie });
    const dated = (byDate.json.items || byDate.json[kind]?.items || []).map((x) => x.id).filter((id) => id.startsWith('order-'));
    assert.deepEqual(dated, [...ids].reverse(), `${kind}: explicit sort still works`);
  }
});
