import { Router } from 'express';
import { viewGuard } from '../lib/viewAccess.js';
import { createRateLimiter } from '../lib/rateLimiter.js';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { attachMembership, effectivePermissions } from '../lib/membership.js';
import { createWithPreservedId } from '../lib/idPreservingCreate.js';
import { paginationFromRequest, paginatedResponse, listPageFromRequest, listPageResponse } from '../lib/pagination.js';
import { hashToken, generateToken } from '../lib/resetToken.js';
import { sendMail, resolveFromHeader, escapeHtml, buildActionEmailHtml } from '../lib/mailer.js';
import { brandingForGroupId } from '../lib/groupBranding.js';
import { normalizeValidEmail } from '../lib/emailAddress.js';

const router = Router();
router.use(requireAuth, asyncHandler(attachMembership));
router.use(viewGuard('viewContractors'));
const PAYMENT_METHODS = new Set(['ach', 'check', 'cash', 'wire', 'venmo', 'zelle', 'other']);

function frontendUrl() {
  return process.env.FRONTEND_URL || 'http://localhost:5173';
}

function serializeCalendarLink(link) {
  return {
    calendarLink: `${frontendUrl()}/gigs/${link.publicToken}`,
    showConfirmed: link.showConfirmed,
    showTentative: link.showTentative,
  };
}

function serializeContractor(c) {
  return {
    id: c.id,
    firstName: c.firstName,
    middleName: c.middleName,
    lastName: c.lastName,
    email: c.email,
    phone: c.phone,
    smsConsentStatus: c.smsConsentStatus,
    smsConsentedAt: c.smsConsentedAt,
    smsOptedOutAt: c.smsOptedOutAt,
    contractorType1: c.contractorType1,
    contractorType2: c.contractorType2,
    pricingTiers: c.pricingTiers,
    priceNotes: c.priceNotes,
    preferredPaymentMethod: c.preferredPaymentMethod,
    venmoHandle: c.venmoHandle,
    zelleContact: c.zelleContact,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

router.get('/', asyncHandler(async (req, res) => {
  if (req.query.page !== undefined) {
    const pagination = listPageFromRequest(req, ['createdAt', 'firstName', 'lastName', 'updatedAt'], 'lastName');
    const search = String(req.query.search || '').trim();
    const where = {
      accountId: req.membership.accountId,
      ...(req.query.category ? { contractorType1: req.query.category } : {}),
      ...(req.query.role ? { contractorType2: req.query.role } : {}),
      ...(search ? { OR: ['firstName', 'middleName', 'lastName', 'email', 'phone', 'contractorType1', 'contractorType2'].map((field) => ({ [field]: { contains: search, mode: 'insensitive' } })) } : {}),
    };
    let items;
    let total;
    if (req.query.price) {
      const matching = await prisma.contractor.findMany({ where, orderBy: [{ [pagination.sort]: pagination.direction }, { id: pagination.direction }] });
      const filtered = matching.filter((contractor) => {
        const price = Number(contractor.pricingTiers?.[0]?.price) || 0;
        if (req.query.price === 'under-500') return price < 500;
        if (req.query.price === '500-1500') return price >= 500 && price <= 1500;
        return price > 1500;
      });
      total = filtered.length;
      items = filtered.slice(pagination.skip, pagination.skip + pagination.pageSize);
    } else {
      [items, total] = await Promise.all([
        prisma.contractor.findMany({ where, orderBy: [{ [pagination.sort]: pagination.direction }, { id: pagination.direction }], skip: pagination.skip, take: pagination.pageSize }),
        prisma.contractor.count({ where }),
      ]);
    }
    return res.json({ contractors: listPageResponse(items.map(serializeContractor), total, pagination) });
  }
  const pagination = paginationFromRequest(req);
  if (!pagination) return res.status(400).json({ error: 'Invalid pagination cursor.' });
  const contractors = await prisma.contractor.findMany({
    where: { accountId: req.membership.accountId, ...pagination.cursorWhere },
    orderBy: pagination.orderBy,
    take: pagination.limit + 1,
  });
  const { page, nextCursor } = paginatedResponse(contractors, pagination.limit);
  res.json({ contractors: page.map(serializeContractor), nextCursor });
}));

// Hydrate the small contractor subset referenced by the current event,
// ensemble, or editor. This replaces downloading the account's entire
// roster merely to resolve a handful of stored contractor ids.
router.get('/facets', asyncHandler(async (req, res) => {
  const [categories, roles] = await Promise.all([
    prisma.contractor.findMany({
      where: { accountId: req.membership.accountId, contractorType1: { not: null } },
      distinct: ['contractorType1'],
      select: { contractorType1: true },
    }),
    prisma.contractor.findMany({
      where: { accountId: req.membership.accountId, contractorType2: { not: null } },
      distinct: ['contractorType2'],
      select: { contractorType2: true },
    }),
  ]);
  res.json({
    categories: categories.map((item) => item.contractorType1).filter(Boolean).sort(),
    roles: roles.map((item) => item.contractorType2).filter(Boolean).sort(),
  });
}));

router.get('/batch', asyncHandler(async (req, res) => {
  const ids = [...new Set(String(req.query.ids || '').split(',').map((id) => id.trim()).filter(Boolean))].slice(0, 100);
  if (!ids.length) return res.json({ contractors: [] });
  const contractors = await prisma.contractor.findMany({
    where: { accountId: req.membership.accountId, id: { in: ids } },
  });
  res.json({ contractors: contractors.map(serializeContractor) });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const contractor = await prisma.contractor.findUnique({ where: { id: req.params.id } });
  if (!contractor || contractor.accountId !== req.membership.accountId) return res.status(404).json({ error: 'Contractor not found.' });
  res.json({ contractor: serializeContractor(contractor) });
}));

router.post('/', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageContractors) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const { id, firstName, lastName, middleName, email, phone, contractorType1, contractorType2, pricingTiers, priceNotes, preferredPaymentMethod, venmoHandle, zelleContact } = req.body || {};
  if (!id?.trim()) {
    return res.status(400).json({ error: 'id is required.' });
  }
  const normalizedEmail = normalizeValidEmail(email);
  if (!firstName?.trim() || !lastName?.trim() || !normalizedEmail) {
    return res.status(400).json({ error: 'First name, last name, and a valid email address are required.' });
  }
  if (preferredPaymentMethod && !PAYMENT_METHODS.has(preferredPaymentMethod)) return res.status(400).json({ error: 'Select a valid preferred payment method.' });

  const contractor = await createWithPreservedId(prisma.contractor, {
    id,
    accountId: req.membership.accountId,
    firstName: firstName.trim(),
    middleName: middleName?.trim() || null,
    lastName: lastName.trim(),
    email: normalizedEmail,
    phone: phone?.trim() || null,
    contractorType1: contractorType1 || null,
    contractorType2: contractorType2 || null,
    pricingTiers: Array.isArray(pricingTiers) ? pricingTiers : [],
    priceNotes: priceNotes?.trim() || null,
    preferredPaymentMethod: preferredPaymentMethod?.trim() || null,
    venmoHandle: venmoHandle?.trim().replace(/^@/, '') || null,
    zelleContact: zelleContact?.trim() || null,
  }, req.membership.accountId);
  res.status(201).json({ contractor: serializeContractor(contractor) });
}));

// Real external email out to an arbitrary chunk of the roster, so this is
// permission-gated (manageContractors — the page it's driven from) and
// rate-limited the same way email.js's single-send /send route is.
const bulkEmailLimiter = createRateLimiter('contractor-bulk-email', {
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: { error: 'Too many bulk sends. Please try again later.' },
});

// One request handles the whole selected batch (rather than the client
// firing one call per contractor) so a single send action gets a single
// rate-limit slot and one clear "N sent, M skipped" result instead of
// juggling N separate in-flight requests client-side.
router.post('/bulk-email', bulkEmailLimiter, asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageContractors) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const { contractorIds, subject, body, fromName, groupId } = req.body || {};
  if (!Array.isArray(contractorIds) || !contractorIds.length) {
    return res.status(400).json({ error: 'Select at least one contractor.' });
  }
  if (!subject?.trim() || !body?.trim()) {
    return res.status(400).json({ error: 'Subject and body are required.' });
  }

  const contractors = await prisma.contractor.findMany({
    where: { id: { in: contractorIds }, accountId: req.membership.accountId },
  });

  const withEmail = contractors.filter((c) => normalizeValidEmail(c.email));
  const skipped = contractors
    .filter((c) => !normalizeValidEmail(c.email))
    .map((c) => ({ contractorId: c.id, name: `${c.firstName} ${c.lastName}`.trim(), reason: 'Missing or invalid email address' }));

  let from, html;
  try {
    const accountData = await prisma.accountData.findUnique({ where: { accountId: req.membership.accountId } });
    const businessInfo = await brandingForGroupId(req.membership.accountId, typeof groupId === 'string' ? groupId : null, accountData?.data?.businessInfo);
    from = await resolveFromHeader({ accountId: req.membership.accountId, fromName, localPart: 'hello' });
    html = buildActionEmailHtml({ businessInfo, bodyHtml: body });
  } catch {
    return res.status(503).json({ error: 'Email sending is not configured yet.' });
  }

  const results = await Promise.allSettled(
    withEmail.map((c) => sendMail({ from, to: c.email, subject, html, tracking: { accountId: req.membership.accountId } }).then((r) => {
      if (r.error) throw new Error(r.error.message || 'Failed to send.');
      return c;
    }))
  );
  results.forEach((r, i) => {
    if (r.status === 'rejected') {
      const c = withEmail[i];
      skipped.push({ contractorId: c.id, name: `${c.firstName} ${c.lastName}`.trim(), reason: r.reason?.message || 'Failed to send.' });
    }
  });

  res.json({ sentCount: results.filter((r) => r.status === 'fulfilled').length, skipped });
}));

router.patch('/:id', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageContractors) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const existing = await prisma.contractor.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.accountId !== req.membership.accountId) {
    return res.status(404).json({ error: 'Contractor not found.' });
  }

  const { firstName, lastName, middleName, email, phone, contractorType1, contractorType2, pricingTiers, priceNotes, preferredPaymentMethod, venmoHandle, zelleContact } = req.body || {};
  const data = {};
  if (firstName !== undefined) {
    if (!firstName.trim()) return res.status(400).json({ error: 'First name is required.' });
    data.firstName = firstName.trim();
  }
  if (lastName !== undefined) {
    if (!lastName.trim()) return res.status(400).json({ error: 'Last name is required.' });
    data.lastName = lastName.trim();
  }
  if (middleName !== undefined) data.middleName = middleName?.trim() || null;
  if (email !== undefined) {
    const normalizedEmail = normalizeValidEmail(email);
    if (!normalizedEmail) return res.status(400).json({ error: 'A valid contractor email address is required.' });
    data.email = normalizedEmail;
  } else if (!existing.email) {
    return res.status(400).json({ error: 'Add a valid contractor email address before saving this legacy record.' });
  }
  if (phone !== undefined) data.phone = phone?.trim() || null;
  if (contractorType1 !== undefined) data.contractorType1 = contractorType1 || null;
  if (contractorType2 !== undefined) data.contractorType2 = contractorType2 || null;
  if (pricingTiers !== undefined) data.pricingTiers = Array.isArray(pricingTiers) ? pricingTiers : [];
  if (priceNotes !== undefined) data.priceNotes = priceNotes?.trim() || null;
  if (preferredPaymentMethod !== undefined) {
    if (preferredPaymentMethod && !PAYMENT_METHODS.has(preferredPaymentMethod)) return res.status(400).json({ error: 'Select a valid preferred payment method.' });
    data.preferredPaymentMethod = preferredPaymentMethod?.trim() || null;
  }
  if (venmoHandle !== undefined) data.venmoHandle = venmoHandle?.trim().replace(/^@/, '') || null;
  if (zelleContact !== undefined) data.zelleContact = zelleContact?.trim() || null;

  const contractor = await prisma.contractor.update({ where: { id: existing.id }, data });
  res.json({ contractor: serializeContractor(contractor) });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageContractors) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const existing = await prisma.contractor.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.accountId !== req.membership.accountId) {
    return res.status(404).json({ error: 'Contractor not found.' });
  }
  const affectedEvents = await prisma.event.findMany({
    where: { accountId: req.membership.accountId, deletedAt: null },
    select: { id: true, contractorBookings: true },
  });
  const unlinkUpdates = affectedEvents
    .filter((event) => (event.contractorBookings || []).some((booking) => booking.contractorId === existing.id))
    .map((event) => prisma.event.update({
      where: { id: event.id },
      data: { contractorBookings: event.contractorBookings.filter((booking) => booking.contractorId !== existing.id) },
    }));
  await prisma.$transaction([...unlinkUpdates, prisma.contractor.delete({ where: { id: existing.id } })]);
  res.json({ ok: true });
}));

// Get-or-create — always returns a usable link, same shape as
// guests.js's GET /rsvp-link. One persistent link per contractor (unique
// [accountId, contractorId]) meant to be bookmarked/added to a home
// screen — see the ContractorCalendarLink model comment for why it's
// deliberately non-expiring, unlike the client portal's magic link.
router.get('/:id/calendar-link', asyncHandler(async (req, res) => {
  const existing = await prisma.contractor.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.accountId !== req.membership.accountId) {
    return res.status(404).json({ error: 'Contractor not found.' });
  }

  let link = await prisma.contractorCalendarLink.findUnique({
    where: { accountId_contractorId: { accountId: req.membership.accountId, contractorId: req.params.id } },
  });
  if (!link) {
    const token = generateToken();
    link = await prisma.contractorCalendarLink.create({
      data: { accountId: req.membership.accountId, contractorId: req.params.id, tokenHash: hashToken(token), publicToken: token },
    });
  }
  res.json(serializeCalendarLink(link));
}));

// Owner-configurable visibility (see the ContractorCalendarLink model
// comment) — get-or-create first, same as the GET above, since a business
// might toggle these before ever having copied/emailed the link.
router.patch('/:id/calendar-link', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageContractors) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const existing = await prisma.contractor.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.accountId !== req.membership.accountId) {
    return res.status(404).json({ error: 'Contractor not found.' });
  }

  const { showConfirmed, showTentative } = req.body || {};
  const data = {};
  if (showConfirmed !== undefined) data.showConfirmed = !!showConfirmed;
  if (showTentative !== undefined) data.showTentative = !!showTentative;

  const token = generateToken();
  const link = await prisma.contractorCalendarLink.upsert({
    where: { accountId_contractorId: { accountId: req.membership.accountId, contractorId: req.params.id } },
    update: data,
    create: { accountId: req.membership.accountId, contractorId: req.params.id, tokenHash: hashToken(token), publicToken: token, ...data },
  });
  res.json(serializeCalendarLink(link));
}));

// Rotates the link's token — the previously-shared URL stops working (e.g.
// a contractor lost their phone, or the link leaked), a fresh one is
// returned to re-share. Visibility settings are untouched (not part of
// `update` below), so regenerating doesn't reset what the contractor's
// allowed to see.
router.post('/:id/calendar-link/regenerate', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageContractors) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const existing = await prisma.contractor.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.accountId !== req.membership.accountId) {
    return res.status(404).json({ error: 'Contractor not found.' });
  }

  const token = generateToken();
  const link = await prisma.contractorCalendarLink.upsert({
    where: { accountId_contractorId: { accountId: req.membership.accountId, contractorId: req.params.id } },
    update: { tokenHash: hashToken(token), publicToken: token },
    create: { accountId: req.membership.accountId, contractorId: req.params.id, tokenHash: hashToken(token), publicToken: token },
  });
  res.json(serializeCalendarLink(link));
}));

// Emails the contractor their own calendar link (get-or-create first, same
// as GET above — a business might email it before ever copying it).
router.post('/:id/calendar-link/email', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageContractors) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const existing = await prisma.contractor.findUnique({ where: { id: req.params.id } });
  if (!existing || existing.accountId !== req.membership.accountId) {
    return res.status(404).json({ error: 'Contractor not found.' });
  }
  const recipientEmail = normalizeValidEmail(existing.email);
  if (!recipientEmail) return res.status(400).json({ error: 'This contractor needs a valid email address before a calendar link can be emailed.' });

  let link = await prisma.contractorCalendarLink.findUnique({
    where: { accountId_contractorId: { accountId: req.membership.accountId, contractorId: req.params.id } },
  });
  if (!link) {
    const token = generateToken();
    link = await prisma.contractorCalendarLink.create({
      data: { accountId: req.membership.accountId, contractorId: req.params.id, tokenHash: hashToken(token), publicToken: token },
    });
  }

  const accountData = await prisma.accountData.findUnique({ where: { accountId: req.membership.accountId } });
  const businessInfo = accountData?.data?.businessInfo || {};
  const fromName = businessInfo.name || 'GigWorks';
  const calendarLink = `${frontendUrl()}/gigs/${link.publicToken}`;

  await sendMail({
    tracking: { accountId: req.membership.accountId },
    from: await resolveFromHeader({ accountId: req.membership.accountId, fromName, localPart: 'gigs' }),
    to: recipientEmail,
    subject: `Your gig calendar — ${fromName}`,
    html: buildActionEmailHtml({
      businessInfo,
      heading: 'Your Gig Calendar',
      bodyHtml: `<p>Hi ${escapeHtml(existing.firstName)}, here's your personal link to see your upcoming gigs with ${escapeHtml(fromName)} — bookmark it, or add it to your phone's home screen for quick access anytime.</p>`,
      buttonText: 'View My Gigs',
      buttonUrl: calendarLink,
    }),
  });

  res.json(serializeCalendarLink(link));
}));

export default router;
