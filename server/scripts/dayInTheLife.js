// A realistic day for many separate accounts at once, plus a few accounts shared by three people who edit the
// same records at the same moment. It drives the real HTTP API, then checks what the data looks like afterwards:
// no money recorded twice, no event made twice, no edit lost.
//
//   DATABASE_URL=postgresql://.../evl_load_test LOAD_TEST_BASE_URL=http://127.0.0.1:4100 npm run test:day
//
// Settings (environment): DAY_ACCOUNTS (50), DAY_SHARED (5, accounts of three people), DAY_RAMP_MS (4000, time over
// which accounts start), DAY_THINK_MS (40, pause between steps), DAY_REPORT (path for the JSON report).
//
// Safety: it creates accounts, so it needs a database whose name says it is disposable, and it refuses a remote
// server unless LOAD_TEST_ALLOW_REMOTE=true. Start the server with email, payment, AI and storage keys blanked.
import { performance } from 'node:perf_hooks';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import bcrypt from 'bcrypt';
import { PrismaClient } from '@prisma/client';
import { allPermissions } from '../src/lib/membership.js';

const baseUrl = (process.env.LOAD_TEST_BASE_URL || 'http://127.0.0.1:4100').replace(/\/$/, '');
const ACCOUNTS = Number(process.env.DAY_ACCOUNTS || 50);
const SHARED = Math.min(Number(process.env.DAY_SHARED || 5), ACCOUNTS);
const RAMP_MS = Number(process.env.DAY_RAMP_MS || 4000);
const THINK_MS = Number(process.env.DAY_THINK_MS || 40);
const REPORT = process.env.DAY_REPORT || join(tmpdir(), 'day-in-the-life-report.json');
const PASSWORD = 'load-test-password-1';
const RUN = Date.now().toString(36);

const target = new URL(baseUrl);
if (!['localhost', '127.0.0.1', '::1'].includes(target.hostname) && process.env.LOAD_TEST_ALLOW_REMOTE !== 'true') {
  throw new Error('A remote server needs LOAD_TEST_ALLOW_REMOTE=true. Use only a disposable staging copy.');
}
const databaseUrl = process.env.DATABASE_URL || '';
const databaseName = databaseUrl.split('?')[0].split('/').pop() || '';
if (!databaseUrl || !/(test|load|stag|scratch|bleed)/i.test(databaseName)) {
  throw new Error(`DATABASE_URL must be set, and its database name must contain test, load, staging, scratch or bleed (got "${databaseName}").`);
}
const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });

// ---------------------------------------------------------------- measuring

const samples = []; // { label, status, ms }
const problems = []; // { kind, label, detail }
const checks = []; // { name, ok, detail }
const record = (kind, label, detail) => problems.push({ kind, label, detail: String(detail).slice(0, 300) });
const check = (name, ok, detail = '') => { checks.push({ name, ok: !!ok, detail: ok ? '' : String(detail).slice(0, 300) }); return !!ok; };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const think = () => sleep(Math.random() * THINK_MS * 2);
const tidy = (path) => path.split('?')[0].replace(/\/(c|b|ct|v|e|evt|r|inv)-[^/]+/g, '/:id').replace(/\/[0-9a-f-]{20,}/g, '/:id').replace(/\/c[a-z0-9]{20,}/g, '/:id').replace(/\/[A-Za-z0-9_-]{30,}/g, '/:token');

let ipCounter = 0;
class Session {
  constructor(email) {
    this.email = email;
    this.jar = new Map();
    ipCounter += 1;
    this.ip = `10.${(ipCounter >> 16) & 255}.${(ipCounter >> 8) & 255}.${ipCounter & 255}`;
  }
  get cookie() { return [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '); }
  async call(method, path, body, { quiet = false, label } = {}) {
    const started = performance.now();
    let status = 0; let json = null;
    const name = label || `${method} ${tidy(path)}`;
    try {
      const response = await fetch(`${baseUrl}/api${path}`, {
        method,
        headers: { 'content-type': 'application/json', 'x-forwarded-for': this.ip, ...(this.jar.size ? { cookie: this.cookie } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });
      status = response.status;
      for (const line of response.headers.getSetCookie?.() || []) {
        const [pair] = line.split(';');
        const eq = pair.indexOf('=');
        this.jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
      }
      json = await response.json().catch(() => null);
    } catch (error) {
      record('network', name, `${error.name}: ${error.message}`);
    }
    samples.push({ label: name, status, ms: performance.now() - started });
    if (status >= 500) record('server-error', name, `${status} ${JSON.stringify(json)}`);
    else if (!quiet && status >= 400 && body !== undefined && process.env.DAY_VERBOSE) console.log('  rejected', name, status, JSON.stringify(json));
    return { status, json, ok: status >= 200 && status < 300 };
  }
  // A step in the plain day that must work; a rejection is a finding.
  async must(method, path, body, label) {
    const result = await this.call(method, path, body, { label });
    if (!result.ok) record('unexpected-rejection', label || `${method} ${tidy(path)}`, `${result.status} ${JSON.stringify(result.json)}`);
    await think();
    return result;
  }
}

// ---------------------------------------------------------------- seeding

async function seedAccounts() {
  const hash = await bcrypt.hash(PASSWORD, 4);
  const accounts = [];
  for (let i = 0; i < ACCOUNTS; i += 1) {
    const tag = `${RUN}-${i}`;
    const account = await prisma.account.create({ data: { approvedAt: new Date(), vertical: 'band_orchestra', planTier: 'agency' } });
    const owner = await prisma.user.create({ data: { firstName: 'Load', lastName: `Owner${i}`, email: `load-${tag}-owner@example.test`, passwordHash: hash } });
    await prisma.membership.create({ data: { userId: owner.id, accountId: account.id, role: 'owner', permissions: {} } });
    const emails = [owner.email];
    if (i < SHARED) {
      for (const n of [1, 2]) {
        const member = await prisma.user.create({ data: { firstName: 'Load', lastName: `Member${i}x${n}`, email: `load-${tag}-m${n}@example.test`, passwordHash: hash } });
        await prisma.membership.create({ data: { userId: member.id, accountId: account.id, role: 'member', permissions: allPermissions() } });
        emails.push(member.email);
      }
    }
    accounts.push({ index: i, tag, accountId: account.id, emails, shared: i < SHARED });
  }
  return accounts;
}

async function signIn(email) {
  const session = new Session(email);
  const result = await session.call('POST', '/auth/login', { email, password: PASSWORD });
  if (!result.ok) { record('login-failed', 'POST /auth/login', `${email} ${result.status}`); return null; }
  return session;
}

// ---------------------------------------------------------------- one account's day

const money = (n) => Math.round(n * 100) / 100;
const signature = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const lineItems = (amount) => ({ lineItems: [{ id: 'l1', name: 'Band services', type: 'general', amount }] });

async function bookingWithSignedContract(s, tag, n, amount) {
  const clientId = `c-${tag}-${n}`;
  const bookingId = `b-${tag}-${n}`;
  const clientName = { firstName: `Pat${n}`, lastName: `Client${tag.replace(/[^a-z0-9]/gi, '')}` };
  await s.must('POST', '/clients', { id: clientId, ...clientName, email: `client-${tag}-${n}@example.test`, phone: '555-0100' });
  await s.must('POST', '/bookings', { id: bookingId, eventName: `Wedding ${n}`, clientId, eventDate: '2031-06-14', eventType: 'Wedding', venue: { name: 'The Hall' }, bookingStatus: 'inquiry' });
  await s.must('PATCH', `/bookings/${bookingId}`, { proposal: { hours: '4', lineItems: [], offerings: [], sections: [], sentAt: new Date().toISOString() } }, 'PATCH /bookings/:id (proposal)');
  const snapshot = { booking: { eventType: 'Wedding', eventDate: '2031-06-14' }, ...lineItems(amount), offerings: [], hours: '4' };
  const created = await s.must('POST', '/contracts', { bookingId, recipientEmail: `client-${tag}-${n}@example.test`, recipientName: 'Pat Client', snapshot, manual: true, reason: 'load test' });
  const contract = created.json?.contract;
  const clientToken = created.json?.signLink?.split('/').pop();
  return { clientId, bookingId, clientName, contract, clientToken, clientEmail: `client-${tag}-${n}@example.test`, clientDisplayName: `${clientName.firstName} ${clientName.lastName}` };
}

async function clientSigns(s, token, email) {
  return s.call('POST', `/contract-sign/${token}/submit`, { signatureName: 'Pat Client', signatureImage: signature, consentAccepted: true, email }, { label: 'POST /contract-sign/:token/submit' });
}

async function ordinaryDay(acct, s) {
  const { tag } = acct;
  let expectedInflow = 0; let expectedOutflow = 0;

  // Morning: open the app.
  for (const path of ['/auth/me', '/dashboard', '/bookings?limit=100', '/clients?limit=100', '/events?limit=100', '/reminders']) await s.must('GET', path);

  // Roster and a venue.
  const contractorIds = [];
  for (let n = 1; n <= 3; n += 1) {
    const id = `ct-${tag}-${n}`;
    const made = await s.must('POST', '/contractors', { id, firstName: `Sam${n}`, lastName: 'Player', email: `player-${tag}-${n}@example.test`, contractorType1: 'Drums', pricingTiers: [{ id: 't', name: 'Gig', price: 400 }] });
    if (made.ok) contractorIds.push(id);
  }
  await s.must('POST', '/venues', { id: `v-${tag}`, name: 'The Hall', city: 'Springfield', state: 'IL' });

  // Booking one: proposal, contract signed by both, event appears, a contractor is paid, invoices are paid.
  const one = await bookingWithSignedContract(s, tag, 1, 3000);
  if (one.contract && one.clientToken) {
    const signed = await clientSigns(s, one.clientToken, one.clientEmail);
    check(`[${tag}] client signature accepted`, signed.ok, `${signed.status} ${JSON.stringify(signed.json)}`);
    const owner = await s.must('POST', `/contracts/${one.contract.id}/owner-sign`, { signatureName: 'Load Owner', signatureImage: signature, consentAccepted: true });
    check(`[${tag}] owner signature accepted`, owner.ok, `${owner.status}`);
    const booking = (await s.must('GET', `/bookings/${one.bookingId}`)).json?.booking;
    check(`[${tag}] a fully signed contract made an event`, booking?.convertedEventId, 'booking has no convertedEventId');
    if (booking?.convertedEventId && contractorIds.length) {
      const eventId = booking.convertedEventId;
      await s.must('GET', `/events/${eventId}`);
      await s.must('PATCH', `/events/${eventId}`, { contractorBookings: [{ id: 'as-1', contractorId: contractorIds[0], pricingTierId: 't' }] }, 'PATCH /events/:id (assign contractor)');
      const paid = await s.must('PATCH', `/financials/contractor-payments/${eventId}/as-1`, { markPaid: true, amount: 400, paymentDate: '2031-06-15', paymentMethod: 'zelle' }, 'PATCH /financials/contractor-payments');
      if (paid.ok) expectedOutflow += 400;
    }
  }
  const draft = await s.must('POST', '/invoices', { bookingId: one.bookingId, recipientEmail: `client-${tag}-1@example.test`, snapshot: lineItems(3000), acceptPayment: false });
  if (draft.ok) {
    const id = draft.json.invoice.id;
    const part = await s.must('POST', `/invoices/${id}/mark-payment`, { status: 'partial', paidAmount: 1000, paymentMethod: 'check', paymentReference: '1001', paidAt: '2031-06-01' }, 'POST /invoices/:id/mark-payment (partial)');
    if (part.ok) expectedInflow += 1000;
    const rest = await s.must('POST', `/invoices/${id}/mark-payment`, { status: 'paid', paidAmount: 3000, paymentMethod: 'check', paymentReference: '1002', paidAt: '2031-06-10' }, 'POST /invoices/:id/mark-payment (paid)');
    if (rest.ok) expectedInflow += 2000;
  }

  // Booking two: an invoice paid in full.
  const two = await bookingWithSignedContract(s, tag, 2, 1800);
  const second = await s.must('POST', '/invoices', { bookingId: two.bookingId, recipientEmail: `client-${tag}-2@example.test`, snapshot: lineItems(1800), acceptPayment: false });
  if (second.ok) {
    const sent = await s.must('POST', `/invoices/${second.json.invoice.id}/send`, {}, 'POST /invoices/:id/send');
    if (!sent.ok) record('unexpected-rejection', 'POST /invoices/:id/send', `${sent.status} ${JSON.stringify(sent.json)}`);
    const paid = await s.must('POST', `/invoices/${second.json.invoice.id}/mark-payment`, { status: 'paid', paymentMethod: 'cash' }, 'POST /invoices/:id/mark-payment (paid)');
    if (paid.ok) expectedInflow += 1800;
  }

  // Afternoon: reminders, settings, reports.
  const reminder = await s.must('POST', '/reminders', { note: 'Call the florist', remindAt: new Date(Date.now() + 86_400_000).toISOString(), relatedType: 'booking', relatedId: one.bookingId, relatedName: 'Wedding 1' });
  if (reminder.ok) await s.must('PATCH', `/reminders/${reminder.json.reminder.id}/complete`, {}, 'PATCH /reminders/:id/complete');
  const settings = await s.must('GET', '/account-data');
  await s.must('PUT', '/account-data', { data: { ...(settings.json?.data || {}), loadTestTouched: tag }, version: settings.json?.version ?? null }, 'PUT /account-data');
  for (const path of ['/financials/summary', '/financials?pageSize=50', '/financials/reports?from=2031-01-01&to=2031-12-31', '/dashboard']) await s.must('GET', path);

  // Evening: the books must agree with what was done.
  const summary = (await s.must('GET', '/financials/summary')).json?.summary;
  if (summary) {
    check(`[${tag}] money received matches what was recorded`, money(summary.inflow) === money(expectedInflow), `expected ${expectedInflow}, books say ${summary.inflow}`);
    check(`[${tag}] money paid out matches what was recorded`, money(summary.outflow) === money(expectedOutflow), `expected ${expectedOutflow}, books say ${summary.outflow}`);
  }
  const events = (await s.must('GET', '/events?limit=100')).json;
  const list = events?.events || events || [];
  const named = (name) => list.filter((event) => event.name === name).length;
  check(`[${tag}] each signed booking made exactly one event`, named(one.clientDisplayName + ' Wedding') <= 1, `found ${named(one.clientDisplayName + ' Wedding')}`);
  return { one, two, expectedInflow, expectedOutflow };
}

// ---------------------------------------------------------------- the same records, several people at once

async function sharedConflicts(acct, sessions) {
  const [owner, ...others] = sessions;
  const everyone = [owner, ...others];
  const { tag } = acct;
  const label = (what) => `[${tag}] ${what}`;
  const summaryOf = async () => (await owner.call('GET', '/financials/summary')).json?.summary;

  // 1. Three people press "sign" and "create event" together on one contract.
  const shared = await bookingWithSignedContract(owner, `${tag}s`, 1, 2400);
  if (shared.contract && shared.clientToken) {
    await clientSigns(owner, shared.clientToken, shared.clientEmail);
    const attempts = await Promise.all([
      ...everyone.map((who) => who.call('POST', `/contracts/${shared.contract.id}/owner-sign`, { signatureName: 'Load Owner', signatureImage: signature, consentAccepted: true }, { label: 'POST /contracts/:id/owner-sign (raced)' })),
      ...everyone.map((who) => who.call('POST', `/bookings/${shared.bookingId}/convert`, {}, { label: 'POST /bookings/:id/convert (raced)' })),
    ]);
    const signs = attempts.slice(0, everyone.length);
    check(label('exactly one of three simultaneous signatures counted'), signs.filter((r) => r.ok).length === 1, `statuses ${signs.map((r) => r.status)}`);
    const list = (await owner.call('GET', '/events?limit=100')).json;
    // Named after the client when the signature lands first, after the booking when someone creates it a moment earlier.
    const events = (list?.events || list || []).filter((event) => event.name === `${shared.clientDisplayName} Wedding` || event.name === 'Wedding 1');
    check(label('simultaneous sign and create-event made exactly one event'), events.length === 1, `found ${events.length}`);
  }

  // 2. Three people record the same full payment together: it must count once.
  const invoice = await owner.call('POST', '/invoices', { bookingId: shared.bookingId, recipientEmail: `client-${tag}s-1@example.test`, snapshot: lineItems(2400), acceptPayment: false });
  if (invoice.ok) {
    const before = (await summaryOf())?.inflow ?? 0;
    const paid = await Promise.all(everyone.map((who) => who.call('POST', `/invoices/${invoice.json.invoice.id}/mark-payment`, { status: 'paid', paidAmount: 2400, paymentMethod: 'check', paymentReference: '77', paidAt: '2031-06-12' }, { label: 'POST /invoices/:id/mark-payment (raced)' })));
    const after = (await summaryOf())?.inflow ?? 0;
    check(label('a payment recorded three times at once counted once'), money(after - before) === 2400, `inflow rose by ${money(after - before)} (statuses ${paid.map((r) => r.status)})`);
  }

  // 3. Everyone adds a line to the same booking's notes, each re-reading first. Nothing may be lost.
  const rounds = 5; const wanted = [];
  await Promise.all(everyone.map(async (who, m) => {
    for (let r = 0; r < rounds; r += 1) {
      const tagLine = `[m${m}r${r}]`; wanted.push(tagLine);
      for (let attempt = 0; attempt < 40; attempt += 1) {
        const current = (await who.call('GET', `/bookings/${shared.bookingId}`)).json?.booking;
        if (!current) break;
        const result = await who.call('PATCH', `/bookings/${shared.bookingId}`, { notes: `${current.notes || ''}${tagLine}`, expectedUpdatedAt: current.updatedAt }, { label: 'PATCH /bookings/:id (raced notes)', quiet: true });
        if (result.ok) break;
        if (result.status !== 409) { record('unexpected-rejection', 'PATCH /bookings/:id (raced notes)', `${result.status} ${JSON.stringify(result.json)}`); break; }
        await sleep(5 + Math.random() * 20);
      }
      await think();
    }
  }));
  const finalNotes = (await owner.call('GET', `/bookings/${shared.bookingId}`)).json?.booking?.notes || '';
  const missing = wanted.filter((line) => !finalNotes.includes(line));
  check(label(`all ${wanted.length} simultaneous edits to one booking survived`), missing.length === 0, `lost ${missing.length}: ${missing.slice(0, 5).join(' ')}`);

  // 4. Everyone saves Settings together. The server must refuse stale saves, and re-reading must keep every change.
  const keys = []; let conflicts = 0;
  await Promise.all(everyone.map(async (who, m) => {
    for (let r = 0; r < 4; r += 1) {
      const key = `loadKey_m${m}_r${r}`; keys.push(key);
      let read = (await who.call('GET', '/account-data')).json;
      for (let attempt = 0; attempt < 40; attempt += 1) {
        const result = await who.call('PUT', '/account-data', { data: { ...(read?.data || {}), [key]: 1 }, version: read?.version ?? null }, { label: 'PUT /account-data (raced)', quiet: true });
        if (result.ok) break;
        if (result.status !== 409) { record('unexpected-rejection', 'PUT /account-data (raced)', `${result.status} ${JSON.stringify(result.json)}`); break; }
        conflicts += 1;
        read = result.json?.version != null ? { data: result.json.data, version: result.json.version } : (await who.call('GET', '/account-data')).json;
        await sleep(5 + Math.random() * 20);
      }
      await think();
    }
  }));
  const settings = (await owner.call('GET', '/account-data')).json?.data || {};
  const lostKeys = keys.filter((key) => settings[key] !== 1);
  check(label(`all ${keys.length} simultaneous Settings saves survived (${conflicts} stale saves were refused and retried)`), lostKeys.length === 0, `lost ${lostKeys.join(', ')}`);
}

// ---------------------------------------------------------------- run

function percentile(sorted, p) { return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : 0; }

async function main() {
  console.log(`Day in the life: ${ACCOUNTS} accounts (${SHARED} shared by three people) against ${baseUrl}, database ${databaseName}`);
  const ready = await fetch(`${baseUrl}/api/ready`).then((r) => r.status).catch(() => 0);
  if (ready !== 200) throw new Error(`The server at ${baseUrl} is not ready (status ${ready}).`);
  const accounts = await seedAccounts();
  console.log(`Created ${accounts.length} accounts. Starting the day.`);

  const started = performance.now();
  await Promise.all(accounts.map(async (acct, i) => {
    await sleep((RAMP_MS * i) / accounts.length);
    const sessions = (await Promise.all(acct.emails.map(signIn))).filter(Boolean);
    if (sessions.length !== acct.emails.length) return;
    try {
      const [owner] = sessions;
      await ordinaryDay(acct, owner);
      if (acct.shared) await sharedConflicts(acct, sessions);
    } catch (error) {
      record('script-error', `account ${acct.tag}`, error.stack || error.message);
    }
  }));
  const seconds = (performance.now() - started) / 1000;

  // Report
  const byLabel = new Map();
  for (const sample of samples) { if (!byLabel.has(sample.label)) byLabel.set(sample.label, []); byLabel.get(sample.label).push(sample); }
  const routes = [...byLabel].map(([name, rows]) => {
    const ms = rows.map((r) => r.ms).sort((a, b) => a - b);
    const codes = {}; for (const r of rows) codes[r.status] = (codes[r.status] || 0) + 1;
    return { route: name, count: rows.length, p50: Math.round(percentile(ms, 0.5)), p95: Math.round(percentile(ms, 0.95)), p99: Math.round(percentile(ms, 0.99)), max: Math.round(ms[ms.length - 1]), codes };
  }).sort((a, b) => b.p95 - a.p95);
  const all = samples.map((s) => s.ms).sort((a, b) => a - b);
  const failedChecks = checks.filter((c) => !c.ok);
  const serious = problems.filter((p) => ['server-error', 'network', 'login-failed', 'script-error', 'unexpected-rejection'].includes(p.kind));

  console.log(`\n${samples.length} requests in ${seconds.toFixed(1)}s (${(samples.length / seconds).toFixed(1)}/s). Overall p50 ${Math.round(percentile(all, 0.5))} ms, p95 ${Math.round(percentile(all, 0.95))} ms, p99 ${Math.round(percentile(all, 0.99))} ms.`);
  console.log('\nSlowest routes by p95:');
  for (const r of routes.slice(0, 12)) console.log(`  ${String(r.p95).padStart(6)} ms p95  ${String(r.p50).padStart(5)} p50  ${String(r.count).padStart(5)}x  ${r.route}  ${JSON.stringify(r.codes)}`);
  console.log(`\nChecks: ${checks.length - failedChecks.length}/${checks.length} passed.`);
  for (const c of failedChecks.slice(0, 40)) console.log(`  FAILED  ${c.name}  (${c.detail})`);
  const grouped = new Map();
  for (const p of serious) { const key = `${p.kind} | ${p.label}`; const g = grouped.get(key) || { count: 0, sample: p.detail }; g.count += 1; grouped.set(key, g); }
  console.log(`\nProblems: ${serious.length}${serious.length ? '' : ' (none)'}`);
  for (const [key, g] of grouped) console.log(`  ${String(g.count).padStart(4)}x  ${key}\n          e.g. ${g.sample}`);

  writeFileSync(REPORT, JSON.stringify({ baseUrl, database: databaseName, accounts: ACCOUNTS, shared: SHARED, requests: samples.length, seconds, routes, checks, problems }, null, 2));
  console.log(`\nFull report: ${REPORT}`);
  await prisma.$disconnect();
  process.exit(failedChecks.length || serious.length ? 1 : 0);
}

main().catch(async (error) => { console.error(error); await prisma.$disconnect().catch(() => {}); process.exit(2); });
