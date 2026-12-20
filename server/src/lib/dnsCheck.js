// Looks up what is actually published for a sending domain, so the settings screen can say which
// record is missing or mistyped instead of only "pending".
import { Resolver } from 'node:dns/promises';

const system = new Resolver({ timeout: 4000, tries: 2 });
// Tests replace these; nothing else should.
export const dns = {
  resolveMx: (name) => system.resolveMx(name),
  resolveTxt: (name) => system.resolveTxt(name),
  resolveCname: (name) => system.resolveCname(name),
};

const EMPTY = new Set(['ENOTFOUND', 'ENODATA']);
const clean = (value) => String(value ?? '').trim().replace(/\.$/, '');

// null means "could not tell", which must never be reported as missing.
async function lookup(type, name) {
  try {
    if (type === 'MX') return (await dns.resolveMx(name)).map((record) => clean(record.exchange));
    if (type === 'CNAME') return (await dns.resolveCname(name)).map(clean);
    return (await dns.resolveTxt(name)).map((chunks) => [chunks].flat().join(''));
  } catch (error) {
    return EMPTY.has(error.code) ? [] : null;
  }
}

// The provider names records relative to the registered domain ("send.mail" for mail.acme.com).
export function recordHost(recordName, domain) {
  const name = clean(recordName).toLowerCase();
  if (!name || name === '@') return domain;
  if (name === domain || name.endsWith(`.${domain}`)) return name;
  const labels = name.split('.');
  const own = domain.split('.');
  for (let size = Math.min(labels.length, own.length - 1); size > 0; size -= 1) {
    if (labels.slice(-size).join('.') === own.slice(0, size).join('.')) return [...labels.slice(0, -size), ...own].join('.');
  }
  return `${name}.${domain}`;
}

const matches = (type, expected, found) => {
  const want = clean(expected).replace(/^"|"$/g, '');
  return found.some((value) => (type === 'TXT' ? value === want : value.toLowerCase() === want.toLowerCase()));
};

async function checkRecord(record, domain) {
  const type = String(record.type || '').toUpperCase();
  const host = recordHost(record.name, domain);
  const found = await lookup(type, host);
  const base = { type, name: record.name, host, expected: record.value };
  if (found === null) return { ...base, result: 'unknown', message: 'Could not look this one up just now. Try again shortly.' };
  if (matches(type, record.value, found)) return { ...base, result: 'ok', message: 'Published correctly.' };
  // Many DNS editors add the domain themselves, so pasting the full name gives it twice.
  const doubled = `${host}.${domain.split('.').slice(-2).join('.')}`;
  const elsewhere = await lookup(type, doubled);
  if (elsewhere && matches(type, record.value, elsewhere)) {
    return { ...base, result: 'doubled', message: `It is published at ${doubled}: the domain was added twice. In the Host / name field enter only ${record.name}.` };
  }
  if (found.length) return { ...base, result: 'wrong', found, message: `Something else is published here: ${found.join(', ')}. Check the value was copied in full.` };
  return { ...base, result: 'missing', message: 'Nothing is published here yet. Add the record, or allow more time if you just did.' };
}

async function checkDmarc(domain) {
  const own = `_dmarc.${domain}`;
  const hosts = [...new Set([own, `_dmarc.${domain.split('.').slice(-2).join('.')}`])];
  for (const host of hosts) {
    const found = await lookup('TXT', host);
    if (found === null) return { type: 'TXT', host, result: 'unknown', message: 'Could not check for a DMARC record just now.' };
    if (found.some((value) => value.toLowerCase().startsWith('v=dmarc1'))) return { type: 'TXT', host, result: 'ok', message: 'A DMARC policy is published.' };
  }
  return { type: 'TXT', name: own, host: own, expected: 'v=DMARC1; p=none;', result: 'missing', message: 'Recommended: Gmail and Yahoo expect a DMARC record. Without one your mail is more likely to be marked as spam.' };
}

export async function checkDomainDns(domain, records = []) {
  const results = await Promise.all(records.map((record) => checkRecord(record, domain)));
  return { domain, records: results, dmarc: await checkDmarc(domain) };
}

// Mail servers already receiving for this name, other than our own inbound servers.
export async function existingMailServers(domain) {
  const found = await lookup('MX', domain);
  return (found || []).filter((host) => host && !host.toLowerCase().includes('inbound-smtp'));
}
