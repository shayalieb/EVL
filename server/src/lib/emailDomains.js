import { Prisma } from '@prisma/client';
import { prisma } from './prisma.js';
import { createResendDomain, getResendDomainStatus, verifyResendDomain, deleteResendDomain, enableResendDomainReceiving } from './resendDomains.js';
import { addDnsRecords, deleteDnsRecord, ROOT_DOMAIN } from './godaddyDns.js';
import { existingMailServers } from './dnsCheck.js';
import { alertDomainBroken, brokeSince } from './emailDomainAlert.js';
import { analyzeEmailDomainRecords } from './emailDomainHealth.js';

const SUBDOMAIN_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
// Reserved so a business can't claim a name the platform itself might need
// (the apex site, its own mail infra, admin tooling, etc).
const RESERVED_SUBDOMAINS = new Set(['www', 'api', 'mail', 'admin', 'app', 'ns1', 'ns2', 'gigworks']);
// Deliberately simple — just enough to reject obvious junk before an
// external API call. A hostname with at least one dot and no spaces/@.
const DOMAIN_PATTERN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
const SENDER_LOCAL_PART_PATTERN = /^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?$/;

export function validateSubdomain(subdomain) {
  const value = (subdomain || '').trim().toLowerCase();
  if (!SUBDOMAIN_PATTERN.test(value)) {
    return { valid: false, error: 'Subdomain must be lowercase letters, numbers, and hyphens only.' };
  }
  if (RESERVED_SUBDOMAINS.has(value)) {
    return { valid: false, error: 'That subdomain is reserved.' };
  }
  return { valid: true, value };
}

// Custom domains must be a business's own — never gigworks.io itself or a
// subdomain of it, since that path is the auto-provisioned one above.
export function validateCustomDomain(domain) {
  const value = (domain || '').trim().toLowerCase();
  if (!DOMAIN_PATTERN.test(value)) {
    return { valid: false, error: 'Enter a valid domain (e.g. mail.yourcompany.com).' };
  }
  if (value === ROOT_DOMAIN || value.endsWith(`.${ROOT_DOMAIN}`)) {
    return { valid: false, error: `Use the "${ROOT_DOMAIN} subdomain" option above for a ${ROOT_DOMAIN} address instead.` };
  }
  return { valid: true, value };
}

export function validateSenderLocalPart(localPart) {
  const value = (localPart || '').trim().toLowerCase();
  if (!SENDER_LOCAL_PART_PATTERN.test(value) || value.includes('..')) {
    return { valid: false, error: 'Use letters, numbers, periods, underscores, plus signs, or hyphens (for example: hello or bookings).' };
  }
  return { valid: true, value };
}

// Resend's returned record `name` field isn't reliably documented as
// relative-to-subdomain vs. relative-to-root vs. fully-qualified — this
// normalizes any of those shapes into what GoDaddy's additive records API
// expects: a name relative to gigworks.io (the zone GoDaddy is writing
// into), e.g. "resend._domainkey.acme". Only used for the gigworks.io
// subdomain path — custom domains are never written anywhere by this app,
// so their records are shown to the business exactly as Resend returned
// them (they'll interpret "name" themselves in their own DNS provider's UI).
function normalizeRecordName(resendName, subdomain) {
  let name = (resendName || '').replace(/\.$/, '');
  const rootSuffix = `.${ROOT_DOMAIN}`;
  if (name.endsWith(rootSuffix)) name = name.slice(0, -rootSuffix.length);
  else if (name === ROOT_DOMAIN) name = '';
  const subdomainSuffix = `.${subdomain}`;
  if (name === subdomain || name.endsWith(subdomainSuffix)) return name;
  return name ? `${name}.${subdomain}` : subdomain;
}

// Adding our receiving record to a domain that already gets mail could divert that mail.
async function assertNoOtherMail(domain, confirmed) {
  if (confirmed) return;
  const servers = await existingMailServers(domain);
  if (!servers.length) return;
  throw Object.assign(new Error(`${domain} already receives email (through ${servers[0]}). Adding our receiving record there could divert that mail. Use a subdomain such as mail.${domain} instead.`), { status: 409, code: 'DOMAIN_HAS_EMAIL' });
}

async function assertNoDomainYet(accountId) {
  if (await prisma.emailDomain.findUnique({ where: { accountId } })) {
    throw Object.assign(new Error('You already have an email domain. Change or remove it instead.'), { status: 409 });
  }
}

// Takes our own records back out of the platform zone. Only names under this account's subdomain.
async function removePlatformDnsRecords(domain, records) {
  const suffix = `.${ROOT_DOMAIN}`;
  if (!domain?.endsWith(suffix)) return;
  const subdomain = domain.slice(0, -suffix.length);
  const targets = new Map();
  for (const record of records || []) {
    const name = normalizeRecordName(record.name, subdomain);
    if (name === subdomain || name.endsWith(`.${subdomain}`)) targets.set(`${record.type}/${name}`, [record.type, name]);
  }
  for (const [type, name] of targets.values()) {
    // A record that will not delete must not stop the domain being removed.
    await deleteDnsRecord(type, name).catch((error) => console.error('Could not remove a DNS record:', type, name, error.message));
  }
}

async function saveEmailDomain({ accountId, domain, isCustomDomain, resendDomainId, dnsRecords }) {
  try {
    return await prisma.emailDomain.create({
      data: { accountId, domain, isCustomDomain, resendDomainId, dnsRecords, status: 'pending' },
    });
  } catch (err) {
    if (err.code === 'P2002') {
      throw Object.assign(new Error('That domain is already in use.'), { status: 409 });
    }
    throw err;
  }
}

// Registers `${subdomain}.gigworks.io` with Resend, then writes the
// records it asks for into gigworks.io's zone via GoDaddy — fully
// automated, since this account controls that DNS. Each account gets at
// most one EmailDomain row either way (enforced by @unique on accountId).
export async function provisionEmailDomain(accountId, rawSubdomain) {
  const { valid, value: subdomain, error } = validateSubdomain(rawSubdomain);
  if (!valid) throw Object.assign(new Error(error), { status: 400 });
  const domain = `${subdomain}.${ROOT_DOMAIN}`;
  await assertNoDomainYet(accountId);

  let resendDomainId, dnsRecords;
  try {
    ({ resendDomainId, dnsRecords } = await createResendDomain(domain));
  } catch (err) {
    // Resend's own error messages are safe to show as-is (e.g. plan/domain
    // limits, invalid name) — surfacing them beats a generic 500 here,
    // since this is exactly the kind of failure an account owner needs to
    // actually understand to do anything about it.
    throw Object.assign(new Error(err.message || 'Could not create the email domain.'), { status: 502 });
  }

  const godaddyRecords = dnsRecords.map((r) => ({
    type: r.type,
    name: normalizeRecordName(r.name, subdomain),
    data: r.value,
    ttl: r.ttl || 3600,
    ...(r.priority ? { priority: r.priority } : {}),
  }));
  try {
    await addDnsRecords(godaddyRecords);
  } catch (err) {
    // Otherwise the half-made domain stays registered, using a plan slot and blocking a retry.
    await deleteResendDomain(resendDomainId).catch(() => {});
    throw Object.assign(new Error(err.message || 'The DNS records could not be added, so the domain was not set up.'), { status: 502 });
  }

  return saveEmailDomain({ accountId, domain, isCustomDomain: false, resendDomainId, dnsRecords });
}

// Registers a business's own domain with Resend and stops there — this app
// doesn't control that DNS, so the returned records are just saved for
// display (see EmailDomainTab.jsx) as instructions for the business to add
// themselves wherever their domain's DNS actually lives.
export async function provisionCustomEmailDomain(accountId, rawDomain, { confirmExistingMail = false } = {}) {
  const { valid, value: domain, error } = validateCustomDomain(rawDomain);
  if (!valid) throw Object.assign(new Error(error), { status: 400 });
  await assertNoDomainYet(accountId);
  await assertNoOtherMail(domain, confirmExistingMail);

  let resendDomainId, dnsRecords;
  try {
    ({ resendDomainId, dnsRecords } = await createResendDomain(domain));
  } catch (err) {
    throw Object.assign(new Error(err.message || 'Could not create the email domain.'), { status: 502 });
  }

  return saveEmailDomain({ accountId, domain, isCustomDomain: true, resendDomainId, dnsRecords });
}

// `recheck` asks the provider to verify again. The background check leaves a working domain alone,
// because verifying again briefly marks its records pending.
export async function refreshEmailDomainStatus(accountId, { recheck = true } = {}) {
  const existing = await prisma.emailDomain.findUnique({ where: { accountId } });
  if (!existing) return null;
  if (existing.pendingResendDomainId) {
    const { status, dnsRecords } = await verifyResendDomain(existing.pendingResendDomainId);
    const health = analyzeEmailDomainRecords(dnsRecords);
    if (health.sendingStatus !== 'verified') {
      return prisma.emailDomain.update({
        where: { accountId },
        data: { pendingStatus: status, pendingDnsRecords: dnsRecords, pendingSendingStatus: health.sendingStatus, pendingReceivingStatus: health.receivingStatus, lastHealthCheckedAt: new Date() },
      });
    }
    const oldResendDomainId = existing.resendDomainId;
    const promoted = await prisma.emailDomain.update({
      where: { accountId },
      data: {
        domain: existing.pendingDomain,
        isCustomDomain: existing.pendingIsCustomDomain,
        resendDomainId: existing.pendingResendDomainId,
        status: health.sendingStatus,
        dnsRecords,
        sendingStatus: health.sendingStatus,
        receivingStatus: health.receivingStatus,
        verifiedAt: new Date(),
        pendingDomain: null,
        pendingIsCustomDomain: null,
        pendingResendDomainId: null,
        pendingStatus: null,
        pendingDnsRecords: Prisma.DbNull,
        pendingCreatedAt: null,
        pendingSendingStatus: null,
        pendingReceivingStatus: null,
        lastHealthCheckedAt: new Date(),
      },
    });
    deleteResendDomain(oldResendDomainId).catch(() => {});
    if (!existing.isCustomDomain) await removePlatformDnsRecords(existing.domain, existing.dnsRecords);
    return promoted;
  }
  const read = !recheck && existing.sendingStatus === 'verified' ? getResendDomainStatus : verifyResendDomain;
  const { status, dnsRecords } = await read(existing.resendDomainId);
  const health = analyzeEmailDomainRecords(dnsRecords);
  const broke = brokeSince(existing, health);
  const updated = await prisma.emailDomain.update({
    where: { accountId },
    data: { status, dnsRecords, ...health, lastHealthCheckedAt: new Date(), verifiedAt: health.sendingStatus === 'verified' ? (existing.verifiedAt || new Date()) : existing.verifiedAt },
  });
  await alertDomainBroken({ accountId, domain: existing.domain, broke }).catch((error) => console.error('Domain alert email failed:', error.message));
  return updated;
}

export async function startCustomEmailDomainReplacement(accountId, rawDomain, { confirmExistingMail = false } = {}) {
  const existing = await prisma.emailDomain.findUnique({ where: { accountId } });
  if (!existing) throw Object.assign(new Error('No email domain is configured yet.'), { status: 404 });
  const { valid, value: domain, error } = validateCustomDomain(rawDomain);
  if (!valid) throw Object.assign(new Error(error), { status: 400 });
  if (domain === existing.domain) throw Object.assign(new Error('That is already your active domain.'), { status: 400 });

  await assertNoOtherMail(domain, confirmExistingMail);

  let replacement;
  try {
    replacement = await createResendDomain(domain);
  } catch (err) {
    throw Object.assign(new Error(err.message || 'Could not create the email domain.'), { status: 502 });
  }
  try {
    const updated = await prisma.emailDomain.update({
      where: { accountId },
      data: {
        pendingDomain: domain,
        pendingIsCustomDomain: true,
        pendingResendDomainId: replacement.resendDomainId,
        pendingStatus: 'pending',
        pendingDnsRecords: replacement.dnsRecords,
      pendingCreatedAt: new Date(),
      pendingSendingStatus: 'pending',
      pendingReceivingStatus: 'pending',
      },
    });
    if (existing.pendingResendDomainId) deleteResendDomain(existing.pendingResendDomainId).catch(() => {});
    return updated;
  } catch (err) {
    deleteResendDomain(replacement.resendDomainId).catch(() => {});
    if (err.code === 'P2002') throw Object.assign(new Error('That domain is already in use.'), { status: 409 });
    throw err;
  }
}

export async function cancelEmailDomainReplacement(accountId) {
  const existing = await prisma.emailDomain.findUnique({ where: { accountId } });
  if (!existing?.pendingResendDomainId) return existing;
  const removedResendDomainId = existing.pendingResendDomainId;
  const updated = await prisma.emailDomain.update({
    where: { accountId },
    data: { pendingDomain: null, pendingIsCustomDomain: null, pendingResendDomainId: null, pendingStatus: null, pendingDnsRecords: Prisma.DbNull, pendingCreatedAt: null, pendingSendingStatus: null, pendingReceivingStatus: null },
  });
  deleteResendDomain(removedResendDomainId).catch(() => {});
  return updated;
}

export async function removeEmailDomain(accountId) {
  const existing = await prisma.emailDomain.findUnique({ where: { accountId } });
  if (!existing) return;
  await prisma.emailDomain.delete({ where: { accountId } });
  await Promise.allSettled([
    existing.pendingResendDomainId && deleteResendDomain(existing.pendingResendDomainId),
    deleteResendDomain(existing.resendDomainId),
    !existing.isCustomDomain && removePlatformDnsRecords(existing.domain, existing.dnsRecords),
  ].filter(Boolean));
}

export async function getEmailDomain(accountId) {
  return prisma.emailDomain.findUnique({ where: { accountId } });
}

// For the mailer — only ever returns a domain that's actually confirmed
// usable, so callers never need to re-check status themselves.
export async function getVerifiedEmailDomain(accountId) {
  const domain = await prisma.emailDomain.findUnique({ where: { accountId } });
  return domain?.sendingStatus === 'verified' || domain?.status === 'verified' ? domain : null;
}

// Existing custom domains may predate receiving support. Generate their
// inbound DNS records on explicit request; the customer publishes them.
export async function enableCustomDomainReceiving(accountId) {
  const existing = await getEmailDomain(accountId);
  if (!existing) throw Object.assign(new Error('Connect your domain first.'), { status: 404 });
  const pending = !!existing.pendingResendDomainId;
  if (!(pending ? existing.pendingIsCustomDomain : existing.isCustomDomain)) {
    throw Object.assign(new Error('This action is for domains you own.'), { status: 400 });
  }
  const { dnsRecords } = await enableResendDomainReceiving(pending ? existing.pendingResendDomainId : existing.resendDomainId);
  const health = analyzeEmailDomainRecords(dnsRecords);
  return prisma.emailDomain.update({ where: { accountId }, data: pending ? {
    pendingDnsRecords: dnsRecords, pendingSendingStatus: health.sendingStatus, pendingReceivingStatus: health.receivingStatus,
  } : { dnsRecords, ...health, lastHealthCheckedAt: new Date() } });
}
