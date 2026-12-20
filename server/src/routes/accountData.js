import { isDeepStrictEqual } from 'node:util';
import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { attachMembership, effectivePermissions } from '../lib/membership.js';

const router = Router();
router.use(requireAuth, asyncHandler(attachMembership));

// Matches express.json()'s default body-size limit (see server/src/index.js)
// — a PUT past this actually fails with 413, not just slows down. Warning
// kicks in at 80% so there's runway to act (migrate a heavy list out of the
// blob, or reach out) before a save outright breaks.
const BODY_LIMIT_BYTES = 100 * 1024;
const WARNING_THRESHOLD_BYTES = Math.round(BODY_LIMIT_BYTES * 0.8);

function sizeWarningFor(data) {
  if (!data) return null;
  const bytes = Buffer.byteLength(JSON.stringify(data));
  if (bytes < WARNING_THRESHOLD_BYTES) return null;
  return {
    bytes,
    limitBytes: BODY_LIMIT_BYTES,
    message: `Account data is at ${Math.round(bytes / 1024)}KB of a ${Math.round(BODY_LIMIT_BYTES / 1024)}KB limit — new saves will start failing once it's full. Contact support to move some of your data to a more scalable format.`,
  };
}

const TEMPLATE_KEYS = new Set(['emailTemplates', 'proposalTemplates', 'contractTemplates']);
// Pick-lists that grow during ordinary work: a new event type typed on a booking, the "Added" status a
// contractor gets on an event, a new contractor category. Whoever does that work may add to the list;
// renaming and removing entries stays with the settings permission.
const APPENDABLE_BY = {
  eventTypes: ['manageBookings', 'manageEvents'],
  inquiryStatuses: ['manageEvents'],
  contractorTypes: ['manageContractors'],
};

function onlyAppends(previous, next) {
  const before = previous || [];
  return Array.isArray(next) && next.length >= before.length && before.every((item, index) => isDeepStrictEqual(item, next[index]));
}

function mayChange(permissions, key, previous, next) {
  if (TEMPLATE_KEYS.has(key)) return permissions.manageEmailTemplates;
  return !!APPENDABLE_BY[key]?.some((permission) => permissions[permission]) && onlyAppends(previous, next);
}

router.get('/', asyncHandler(async (req, res) => {
  const row = await prisma.accountData.findUnique({ where: { accountId: req.membership.accountId } });
  res.json({ data: row?.data ?? null, version: row?.version ?? null, sizeWarning: sizeWarningFor(row?.data) });
}));

// version is the value the client last read (null only for a brand-new
// account with no row yet). Updates are conditioned on it so two team
// members saving near-simultaneously can't silently clobber one another —
// see AccountData.version's doc comment in schema.prisma.
// This blob holds Settings (business info, status pipelines and so on) and templates undifferentiated.
// The settings permission may change all of it; everyone else only the parts their own work touches.
router.put('/', asyncHandler(async (req, res) => {
  const permissions = effectivePermissions(req.membership);
  if (!permissions.manageSettings && !permissions.manageEmailTemplates && !Object.values(APPENDABLE_BY).flat().some((permission) => permissions[permission])) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const { data, version } = req.body || {};
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return res.status(400).json({ error: 'data is required.' });
  }

  // Clients submit the full cached blob, so what actually changed is worked out against what is stored.
  if (!permissions.manageSettings) {
    const existing = await prisma.accountData.findUnique({ where: { accountId: req.membership.accountId } });
    const previous = existing?.data || {};
    const keys = new Set([...Object.keys(previous), ...Object.keys(data)]);
    if ([...keys].some((key) => !isDeepStrictEqual(previous[key], data[key]) && !mayChange(permissions, key, previous[key], data[key]))) {
      return res.status(403).json({ error: 'Settings changes require settings permission.' });
    }
  }

  if (version === null || version === undefined) {
    try {
      const row = await prisma.accountData.create({ data: { accountId: req.membership.accountId, data } });
      return res.json({ data: row.data, version: row.version, sizeWarning: sizeWarningFor(row.data) });
    } catch (err) {
      if (err.code === 'P2002') {
        // Another request (e.g. a second tab) already created it — hand
        // back what's actually there instead of overwriting it.
        const existing = await prisma.accountData.findUnique({ where: { accountId: req.membership.accountId } });
        return res.status(409).json({ error: "This account's data already exists — retry with the latest version.", data: existing.data, version: existing.version });
      }
      throw err;
    }
  }

  const result = await prisma.accountData.updateMany({
    where: { accountId: req.membership.accountId, version },
    data: { data, version: { increment: 1 } },
  });

  if (result.count === 0) {
    const latest = await prisma.accountData.findUnique({ where: { accountId: req.membership.accountId } });
    return res.status(409).json({ error: "This account's data changed elsewhere — retry with the latest version.", data: latest?.data ?? null, version: latest?.version ?? null });
  }

  const row = await prisma.accountData.findUnique({ where: { accountId: req.membership.accountId } });
  res.json({ data: row.data, version: row.version, sizeWarning: sizeWarningFor(row.data) });
}));

export default router;
