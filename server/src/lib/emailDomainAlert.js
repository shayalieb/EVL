// Tells the owner when a domain that was working stops, because mail quietly falls back to the
// shared address and they would otherwise not know.
import { prisma } from './prisma.js';
import { buildActionEmailHtml, buildFromHeader, escapeHtml, sendMail } from './mailer.js';

export function brokeSince(existing, health) {
  if (!existing.verifiedAt) return [];
  const broke = [];
  if (health.sendingStatus === 'failed' && existing.sendingStatus !== 'failed') broke.push('sending');
  if (health.receivingStatus === 'failed' && existing.receivingStatus !== 'failed') broke.push('receiving');
  return broke;
}

export async function alertDomainBroken({ accountId, domain, broke }) {
  if (!broke.length) return;
  const owners = await prisma.membership.findMany({ where: { accountId, role: 'owner' }, include: { user: true } });
  const to = owners.map((membership) => membership.user?.email).filter(Boolean);
  if (!to.length) return;
  const sending = broke.includes('sending');
  await sendMail({
    // From the shared address: the domain that just broke cannot carry this.
    from: buildFromHeader('GigWorks'),
    to,
    subject: `Action needed: ${domain} stopped ${sending ? 'sending' : 'receiving'} email`,
    html: buildActionEmailHtml({
      businessInfo: { name: 'GigWorks' },
      bodyHtml: `<p>The DNS records for <strong>${escapeHtml(domain)}</strong> no longer check out.</p><p>${sending ? 'Until this is fixed, your emails go out from the shared GigWorks address.' : 'Until this is fixed, replies to this domain may not reach your Inbox.'}</p><p>Open Settings, then Email Domain, and choose “Check my DNS” to see which record to fix.</p>`,
    }),
  });
}
