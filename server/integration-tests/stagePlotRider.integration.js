import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { PrismaClient } from '@prisma/client';
import { lockDownEnvironment, resetAllTables, seedTenant } from './support/bleedHarness.js';

lockDownEnvironment();

// Mail capture: nothing real is ever sent; the test reads what the provider would have received.
const sentMail = [];
const mailCapture = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    try { sentMail.push(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { /* not JSON */ }
    res.end(JSON.stringify({ id: `captured_${sentMail.length}` }));
  });
});
await new Promise((resolve) => mailCapture.listen(0, '127.0.0.1', resolve));
process.env.RESEND_BASE_URL = `http://127.0.0.1:${mailCapture.address().port}`;
process.env.RESEND_API_KEY = 're_capture_only';
process.env.RESEND_FROM_EMAIL = 'GigWorks <noreply@gigworks.test>';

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
  await new Promise((resolve) => mailCapture.close(resolve));
  await rawPrisma.$disconnect();
  await prisma.$disconnect();
});

const ip = () => { counter += 1; return `10.9.${(counter >> 8) & 255}.${counter & 255}`; };
async function send(method, path, { cookie, body } = {}) {
  const headers = { 'x-forwarded-for': ip(), 'content-type': 'application/json' };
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

const pdf = (name) => ({ filename: name, contentType: 'application/pdf', base64: Buffer.from(`%PDF-1.4 ${name}`).toString('base64') });

test('a rider can be emailed as one PDF or as several separate PDFs', async () => {
  await resetAllTables(prisma);
  const a = await seedTenant(rawPrisma, 'A', 'band_orchestra');
  const cookie = await login(a);
  const email = (extra) => send('POST', '/api/email/send', { cookie, body: { to: 'engineer@venue.test', subject: 'Rider', body: '<p>Rider attached</p>', ...extra } });
  const attached = () => (sentMail.at(-1)?.attachments || []).filter((file) => file.content_id == null && file.contentId == null);

  sentMail.length = 0;
  let r = await email({ pdfAttachment: pdf('Gala-Technical-Rider.pdf') });
  assert.equal(r.status, 200);
  assert.deepEqual(attached().map((f) => f.filename), ['Gala-Technical-Rider.pdf'], 'the original single attachment still works');

  r = await email({ pdfAttachments: [pdf('Gala-Cover.pdf'), pdf('Gala-Stage-Plot.pdf'), pdf('Gala-Input-List.pdf'), pdf('Gala-Backline.pdf')] });
  assert.equal(r.status, 200);
  assert.deepEqual(attached().map((f) => f.filename), ['Gala-Cover.pdf', 'Gala-Stage-Plot.pdf', 'Gala-Input-List.pdf', 'Gala-Backline.pdf']);

  // Filenames can't smuggle path separators or line breaks into the message.
  r = await email({ pdfAttachments: [pdf('../evil\r\nBcc: x@y.test.pdf')] });
  assert.equal(r.status, 200);
  assert.ok(!/[\\/\r\n]/.test(attached()[0].filename));

  // Everything is forced to be a PDF, whatever the client claims.
  r = await email({ pdfAttachments: [{ filename: 'x.pdf', contentType: 'text/html', base64: Buffer.from('<script>').toString('base64') }] });
  assert.equal(r.status, 200);
  assert.equal(sentMail.at(-1).attachments[0].content_type || sentMail.at(-1).attachments[0].contentType || 'application/pdf', 'application/pdf');

  // A sane cap stops one request fanning out into dozens of files.
  const before = sentMail.length;
  r = await email({ pdfAttachments: Array.from({ length: 9 }, (_, i) => pdf(`p${i}.pdf`)) });
  assert.equal(r.status, 400);
  assert.equal(sentMail.length, before, 'nothing is sent when the cap is exceeded');
});

test('the advancing checklist is per plot, validated, and cannot be changed across accounts', async () => {
  await resetAllTables(prisma);
  const a = await seedTenant(rawPrisma, 'A', 'band_orchestra');
  const b = await seedTenant(rawPrisma, 'B', 'band_orchestra');
  const cookieA = await login(a);
  const cookieB = await login(b);
  const plotA = await rawPrisma.stagePlot.findFirst({ where: { accountId: a.account.id } })
    || await rawPrisma.stagePlot.create({ data: { accountId: a.account.id, eventId: 'adv-event-a' } });
  const path = `/api/stage-plots/${encodeURIComponent(plotA.eventId)}/advancing`;

  let r = await send('PATCH', path, { cookie: cookieA, body: { item: 'inputs', confirmed: true, note: 'Mike, by email' } });
  assert.equal(r.status, 200);
  assert.equal(r.json.advancing.inputs.note, 'Mike, by email');
  const confirmedAt = r.json.advancing.inputs.confirmedAt;

  // Editing the note keeps the original confirmation time.
  r = await send('PATCH', path, { cookie: cookieA, body: { item: 'inputs', confirmed: true, note: 'Mike, by phone' } });
  assert.equal(r.json.advancing.inputs.note, 'Mike, by phone');
  assert.equal(r.json.advancing.inputs.confirmedAt, confirmedAt);

  assert.equal((await send('PATCH', path, { cookie: cookieA, body: { item: 'catering', confirmed: true } })).status, 400, 'unknown item');
  assert.equal((await send('PATCH', path, { cookie: cookieA, body: { item: 'plot', confirmed: true, note: 'x'.repeat(501) } })).status, 400, 'note too long');

  // Another account cannot see or change it: it simply does not find the plot.
  assert.equal((await send('PATCH', path, { cookie: cookieB, body: { item: 'plot', confirmed: true } })).status, 404);

  r = await send('PATCH', path, { cookie: cookieA, body: { item: 'inputs', confirmed: false } });
  assert.deepEqual(r.json.advancing, {});
});

test('a venue can remember a validated stage, clear it, and keeps it private to the account', async () => {
  await resetAllTables(rawPrisma);
  const a = await seedTenant(rawPrisma, 'A', 'band_orchestra');
  const b = await seedTenant(rawPrisma, 'B', 'band_orchestra');
  const cookieA = await login(a);
  const cookieB = await login(b);
  const stage = { width: 24, depth: 16, unit: 'ft', shape: 'thrust', audienceEdge: 'top' };

  const created = await send('POST', '/api/venues', { cookie: cookieA, body: { id: 'ven_stage_1', name: 'The Roxy', stage } });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  assert.deepEqual(created.json.venue.stage, stage);

  for (const bad of [{ ...stage, width: 0 }, { ...stage, unit: 'miles' }, { ...stage, shape: 'blob' }, { ...stage, audienceEdge: 'sideways' }, { ...stage, depth: 99999 }, 'big']) {
    const r = await send('PATCH', '/api/venues/ven_stage_1', { cookie: cookieA, body: { stage: bad } });
    assert.equal(r.status, 400, JSON.stringify(bad));
  }
  // Unrelated edits leave the stage alone.
  const renamed = await send('PATCH', '/api/venues/ven_stage_1', { cookie: cookieA, body: { city: 'LA' } });
  assert.deepEqual(renamed.json.venue.stage, stage);

  assert.equal((await send('PATCH', '/api/venues/ven_stage_1', { cookie: cookieB, body: { stage: { ...stage, width: 5 } } })).status, 404);

  const cleared = await send('PATCH', '/api/venues/ven_stage_1', { cookie: cookieA, body: { stage: null } });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.json.venue.stage, null);
});


test('rider details: split/talkback, fragile backline, hospitality notes and advancing due-date reminders', async () => {
  await resetAllTables(prisma);
  const a = await seedTenant(rawPrisma, 'A', 'band_orchestra');
  const b = await seedTenant(rawPrisma, 'B', 'band_orchestra');
  const cookieA = await login(a);
  const cookieB = await login(b);
  const seededEvent = await rawPrisma.event.findFirst({ where: { accountId: a.account.id } });
  const plot = await rawPrisma.stagePlot.findFirst({ where: { accountId: a.account.id } }) || await rawPrisma.stagePlot.create({ data: { accountId: a.account.id, eventId: seededEvent.id } });
  const base = `/api/stage-plots/${encodeURIComponent(plot.eventId)}`;

  let r = await send('POST', `${base}/channels`, { cookie: cookieA, body: { source: 'Kick', splitTo: 'FOH + monitors', talkback: 'Talkback to drummer' } });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  assert.equal(r.json.channel.splitTo, 'FOH + monitors');
  r = await send('PATCH', `${base}/channels/${r.json.channel.id}`, { cookie: cookieA, body: { talkback: '' } });
  assert.equal(r.json.channel.talkback, null);
  assert.equal(r.json.channel.splitTo, 'FOH + monitors');

  r = await send('POST', `${base}/backline-items`, { cookie: cookieA, body: { item: 'Rhodes piano', fragile: true } });
  assert.equal(r.json.item.fragile, true);
  r = await send('PATCH', `${base}/backline-items/${r.json.item.id}`, { cookie: cookieA, body: { fragile: false } });
  assert.equal(r.json.item.fragile, false);

  r = await send('PATCH', `${base}/rider-notes`, { cookie: cookieA, body: { hospitality: ' Hot meal for 6 ', general: 'No pyro' } });
  assert.deepEqual(r.json.riderNotes, { hospitality: 'Hot meal for 6', general: 'No pyro' });
  assert.equal((await send('PATCH', `${base}/rider-notes`, { cookie: cookieA, body: { general: 'x'.repeat(4001) } })).status, 400);
  assert.equal((await send('PATCH', `${base}/rider-notes`, { cookie: cookieB, body: { general: 'hijack' } })).status, 404);
  r = await send('PATCH', `${base}/rider-notes`, { cookie: cookieA, body: { general: '' } });
  assert.deepEqual(r.json.riderNotes, { hospitality: 'Hot meal for 6' });
  r = await send('GET', base, { cookie: cookieA });
  assert.equal(r.json?.stagePlot?.riderNotes?.hospitality, 'Hot meal for 6', JSON.stringify(r.json).slice(0, 300));

  // Due dates make an emailed reminder; confirming completes it; clearing removes it.
  const adv = `${base}/advancing`;
  assert.equal((await send('PATCH', adv, { cookie: cookieA, body: { item: 'plot', dueDate: 'next week' } })).status, 400);
  r = await send('PATCH', adv, { cookie: cookieA, body: { item: 'plot', dueDate: '2027-05-01' } });
  assert.equal(r.status, 200);
  assert.equal(r.json.advancing.dueDates.plot, '2027-05-01');
  assert.equal(r.json.advancing.plot, undefined, 'a due date is not a confirmation');
  let reminder = await rawPrisma.reminder.findFirst({ where: { accountId: a.account.id, relatedType: 'event', relatedId: plot.eventId } });
  assert.equal(reminder.emailEnabled, true);
  assert.equal(reminder.completedAt, null);
  r = await send('PATCH', adv, { cookie: cookieA, body: { item: 'plot', dueDate: '2027-05-03' } });
  assert.equal(await rawPrisma.reminder.count({ where: { accountId: a.account.id, relatedId: plot.eventId } }), 1, 'moving the date does not duplicate the reminder');
  r = await send('PATCH', adv, { cookie: cookieA, body: { item: 'plot', confirmed: true } });
  reminder = await rawPrisma.reminder.findFirst({ where: { accountId: a.account.id, relatedId: plot.eventId } });
  assert.ok(reminder.completedAt, 'confirming completes the reminder');
  r = await send('PATCH', adv, { cookie: cookieA, body: { item: 'plot', dueDate: null } });
  assert.equal(await rawPrisma.reminder.count({ where: { accountId: a.account.id, relatedId: plot.eventId } }), 0);
  assert.equal(r.json.advancing.dueDates.plot, undefined);
});

test('saving a plot to the library and applying it elsewhere keeps split, talkback and fragile flags', async () => {
  await resetAllTables(prisma);
  const a = await seedTenant(rawPrisma, 'A', 'band_orchestra');
  const cookie = await login(a);
  const sourceEvent = await rawPrisma.event.findFirst({ where: { accountId: a.account.id } });
  const targetEvent = await rawPrisma.event.create({ data: { id: 'lib-target-event', accountId: a.account.id, name: 'Target', eventDate: '2027-03-03' } });
  const source = `/api/stage-plots/${encodeURIComponent(sourceEvent.id)}`;
  assert.equal((await send('GET', source, { cookie })).status, 200);
  await send('POST', `${source}/channels`, { cookie, body: { source: 'Kick', splitTo: 'FOH + record', talkback: 'IEM talkback' } });
  await send('POST', `${source}/backline-items`, { cookie, body: { item: 'Rhodes', fragile: true } });

  const saved = await send('POST', `/api/stage-plot-library/from-event/${encodeURIComponent(sourceEvent.id)}`, { cookie, body: { name: 'Template' } });
  assert.equal(saved.status, 201, JSON.stringify(saved.json));
  const libraryId = saved.json.stagePlot.id;

  const applied = await send('POST', `/api/stage-plots/${encodeURIComponent(targetEvent.id)}/apply-library/${libraryId}`, { cookie, body: {} });
  assert.equal(applied.status, 200, JSON.stringify(applied.json));
  const target = await send('GET', `/api/stage-plots/${encodeURIComponent(targetEvent.id)}`, { cookie });
  assert.equal(target.json.stagePlot.channels.find((c) => c.source === 'Kick').splitTo, 'FOH + record');
  assert.equal(target.json.stagePlot.channels.find((c) => c.source === 'Kick').talkback, 'IEM talkback');
  assert.equal(target.json.stagePlot.backlineItems.find((i) => i.item === 'Rhodes').fragile, true);
});
