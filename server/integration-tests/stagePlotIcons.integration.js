import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { PrismaClient } from '@prisma/client';
import { lockDownEnvironment, resetAllTables, seedTenant } from './support/bleedHarness.js';

lockDownEnvironment();
const [{ app }, { prisma }, { syncStagePlotIcons }] = await Promise.all([import('../src/index.js'), import('../src/lib/prisma.js'), import('../src/lib/stagePlotIcons.js')]);
const rawPrisma = new PrismaClient();
let server;
let baseUrl;
before(async () => {
  server = await new Promise((resolve, reject) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); s.once('error', reject); });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await rawPrisma.$disconnect();
  await prisma.$disconnect();
});

test('the icon library is stored in the database, served to signed-in users only, and hidden icons are left out', async () => {
  await resetAllTables(prisma);
  const seeded = await syncStagePlotIcons(prisma);
  assert.ok(seeded.created > 150);
  assert.deepEqual(await syncStagePlotIcons(prisma), { created: 0, updated: 0 });

  const anonymous = await fetch(`${baseUrl}/api/stage-plot-icons`, { headers: { 'x-forwarded-for': '10.8.0.1' } });
  assert.equal(anonymous.status, 401);

  const tenant = await seedTenant(rawPrisma, 'A', 'band_orchestra');
  const login = await fetch(`${baseUrl}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.8.0.2' }, body: JSON.stringify({ email: tenant.user.email, password: tenant.password }) });
  assert.equal(login.status, 200);
  const cookie = login.headers.getSetCookie().map((v) => v.split(';', 1)[0]).join('; ');

  await prisma.stagePlotIcon.update({ where: { id: 'pa-sub-21' }, data: { active: false } });
  // The session row is written just after the login response, so the very first request can race it: retry briefly.
  let response;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    response = await fetch(`${baseUrl}/api/stage-plot-icons`, { headers: { cookie, 'x-forwarded-for': '10.8.0.2' } });
    if (response.status !== 401) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(response.status, 200);
  const icons = await response.json();
  assert.equal(icons.length, seeded.created - 1);
  assert.ok(!icons.some((i) => i.id === 'pa-sub-21'));
  const dual = icons.find((i) => i.id === 'pa-sub-dual-18');
  assert.equal(dual.label, 'Dual 18" Subwoofer Box');
  assert.equal(dual.category, 'Subwoofers');
  assert.ok(dual.svg.startsWith('<svg'));
  assert.deepEqual(dual.defaultSizeFt, { w: 4.2, d: 2.5 });
  assert.equal(icons[0].id, 'drum-kit', 'palette order is kept (first sheet section leads)');
});
