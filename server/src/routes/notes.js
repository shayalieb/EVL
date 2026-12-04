import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { attachMembership, effectivePermissions } from '../lib/membership.js';
import { NOTE_TYPES, normalizeNoteBody } from '../lib/richNote.js';

const router = Router();
router.use(requireAuth, asyncHandler(attachMembership));

// One notes API for every record type. Clients keep their own table (and the
// older /api/clients/:id/notes routes); bookings, events and contractors share
// RecordNote. `related` gathers notes from connected records so an event can
// show the booking it came from, the client, and its contractors in one place.
const TYPES = {
  booking: { view: 'viewBookings', manage: 'manageBookings' },
  event: { view: 'viewEvents', manage: 'manageEvents' },
  contractor: { view: 'viewContractors', manage: 'manageContractors' },
  client: { view: 'viewClients', manage: 'manageClients' },
};
const NOTE_TYPE_SET = new Set(NOTE_TYPES);
const MAX_RELATED_NOTES = 200;

const nameOf = (c) => `${c.firstName || ''} ${c.lastName || ''}`.trim() || 'Unnamed';

function serialize(n, entityType, entityId) {
  return {
    id: n.id,
    entityType,
    entityId,
    authorUserId: n.authorUserId,
    authorName: n.authorName,
    type: n.type,
    body: n.body,
    bodyHtml: n.bodyHtml || null,
    pinned: n.pinned,
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
  };
}

function can(req, key) { return !!effectivePermissions(req.membership)[key]; }

async function authorNameFor(req) {
  const user = await prisma.user.findUnique({ where: { id: req.session.userId }, select: { firstName: true, lastName: true } });
  return user ? `${user.firstName} ${user.lastName}`.trim() || null : null;
}

function mayModify(req, note) {
  if (req.membership.role === 'owner' || req.membership.role === 'admin') return true;
  return !!note.authorUserId && note.authorUserId === req.session.userId;
}

// The record's own row, scoped to the account; null when missing or not theirs.
async function loadRecord(accountId, type, id) {
  if (typeof id !== 'string' || !id) return null;
  const where = { id, accountId };
  if (type === 'booking') return prisma.booking.findFirst({ where, select: { id: true, eventName: true, clientId: true, convertedEventId: true, notes: true, createdAt: true, deletedAt: true } });
  if (type === 'event') return prisma.event.findFirst({ where, select: { id: true, name: true, clientId: true, contractorBookings: true } });
  if (type === 'contractor') return prisma.contractor.findFirst({ where, select: { id: true, firstName: true, lastName: true } });
  if (type === 'client') return prisma.client.findFirst({ where, select: { id: true, firstName: true, lastName: true } });
  return null;
}

async function ownNotes(accountId, type, id) {
  if (type === 'client') {
    const rows = await prisma.clientNote.findMany({ where: { accountId, clientId: id }, orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }] });
    return rows.map((n) => serialize(n, 'client', id));
  }
  const rows = await prisma.recordNote.findMany({ where: { accountId, entityType: type, entityId: id }, orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }] });
  return rows.map((n) => serialize(n, type, id));
}

// Notes of other records tied to this one, as { source, relation, notes } groups.
// Sources are collected first and their notes fetched in one query per record
// type, so a client with many bookings still costs a handful of queries.
async function relatedGroups(req, type, record) {
  const accountId = req.membership.accountId;
  const sources = [];
  const add = (srcType, id, label, link, relation, extra = []) => {
    if (can(req, TYPES[srcType].view)) sources.push({ srcType, id, label, link, relation, extra });
  };
  const legacyBooking = (b) => (b.notes && b.notes.trim() ? [{ id: `legacy-${b.id}`, entityType: 'booking', entityId: b.id, authorUserId: null, authorName: 'Inquiry / booking form', type: 'general', body: b.notes.trim(), bodyHtml: null, pinned: false, createdAt: b.createdAt, updatedAt: b.createdAt, legacy: true }] : []);

  if (type === 'booking') {
    if (record.clientId) {
      const client = await prisma.client.findFirst({ where: { id: record.clientId, accountId }, select: { id: true, firstName: true, lastName: true } });
      if (client) add('client', client.id, nameOf(client), `/clients/${client.id}`, 'Client');
    }
    if (record.convertedEventId) {
      const event = await prisma.event.findFirst({ where: { id: record.convertedEventId, accountId, deletedAt: null }, select: { id: true, name: true } });
      if (event) add('event', event.id, event.name || 'Untitled event', `/events/${event.id}`, 'Event created from this booking');
    }
  } else if (type === 'event') {
    const bookings = await prisma.booking.findMany({ where: { accountId, convertedEventId: record.id, deletedAt: null }, select: { id: true, eventName: true, notes: true, createdAt: true } });
    for (const b of bookings) add('booking', b.id, b.eventName || 'Untitled booking', `/bookings/${b.id}`, 'Booking this event came from', legacyBooking(b));
    if (record.clientId) {
      const client = await prisma.client.findFirst({ where: { id: record.clientId, accountId }, select: { id: true, firstName: true, lastName: true } });
      if (client) add('client', client.id, nameOf(client), `/clients/${client.id}`, 'Client');
    }
    const contractorIds = [...new Set((Array.isArray(record.contractorBookings) ? record.contractorBookings : []).map((b) => b?.contractorId).filter((v) => typeof v === 'string'))];
    if (contractorIds.length && can(req, 'viewContractors')) {
      const contractors = await prisma.contractor.findMany({ where: { accountId, id: { in: contractorIds } }, select: { id: true, firstName: true, lastName: true } });
      for (const c of contractors) add('contractor', c.id, nameOf(c), `/contractors?open=${c.id}`, 'Contractor on this event');
    }
  } else if (type === 'client') {
    const [bookings, events] = await Promise.all([
      can(req, 'viewBookings') ? prisma.booking.findMany({ where: { accountId, clientId: record.id, deletedAt: null }, select: { id: true, eventName: true, notes: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 50 }) : [],
      can(req, 'viewEvents') ? prisma.event.findMany({ where: { accountId, clientId: record.id, deletedAt: null }, select: { id: true, name: true }, orderBy: { createdAt: 'desc' }, take: 50 }) : [],
    ]);
    for (const b of bookings) add('booking', b.id, b.eventName || 'Untitled booking', `/bookings/${b.id}`, 'Booking', legacyBooking(b));
    for (const e of events) add('event', e.id, e.name || 'Untitled event', `/events/${e.id}`, 'Event');
  }

  const idsOfType = (t) => sources.filter((g) => g.srcType === t).map((g) => g.id);
  const recordTypes = ['booking', 'event', 'contractor'].filter((t) => idsOfType(t).length);
  const [recordNotes, clientNotes] = await Promise.all([
    recordTypes.length ? prisma.recordNote.findMany({ where: { accountId, OR: recordTypes.map((t) => ({ entityType: t, entityId: { in: idsOfType(t) } })) }, orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }] }) : [],
    idsOfType('client').length ? prisma.clientNote.findMany({ where: { accountId, clientId: { in: idsOfType('client') } }, orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }] }) : [],
  ]);
  const byKey = new Map();
  for (const n of recordNotes) { const k = `${n.entityType}:${n.entityId}`; byKey.set(k, [...(byKey.get(k) || []), serialize(n, n.entityType, n.entityId)]); }
  for (const n of clientNotes) { const k = `client:${n.clientId}`; byKey.set(k, [...(byKey.get(k) || []), serialize(n, 'client', n.clientId)]); }

  let budget = MAX_RELATED_NOTES;
  const groups = [];
  for (const g of sources) {
    const notes = [...g.extra, ...(byKey.get(`${g.srcType}:${g.id}`) || [])].slice(0, Math.max(0, budget));
    budget -= notes.length;
    if (notes.length) groups.push({ source: { type: g.srcType, id: g.id, label: g.label, link: g.link }, relation: g.relation, notes });
  }
  return groups;
}

function checkType(req, res, { manage = false } = {}) {
  const type = req.method === 'GET' ? req.query.type : (req.params.type || req.body?.type);
  const cfg = TYPES[type];
  if (!cfg) { res.status(400).json({ error: 'Unknown record type.' }); return null; }
  if (!can(req, manage ? cfg.manage : cfg.view)) { res.status(403).json({ error: 'Not authorized.' }); return null; }
  return type;
}

router.get('/', asyncHandler(async (req, res) => {
  const type = checkType(req, res);
  if (!type) return;
  const record = await loadRecord(req.membership.accountId, type, String(req.query.id || ''));
  if (!record) return res.status(404).json({ error: 'Record not found.' });
  const [notes, related] = await Promise.all([ownNotes(req.membership.accountId, type, record.id), relatedGroups(req, type, record)]);
  res.json({ notes, related, relatedCount: related.reduce((n, g) => n + g.notes.length, 0) });
}));

// Cheap counts for the notes button on a page header.
router.get('/count', asyncHandler(async (req, res) => {
  const type = checkType(req, res);
  if (!type) return;
  const record = await loadRecord(req.membership.accountId, type, String(req.query.id || ''));
  if (!record) return res.status(404).json({ error: 'Record not found.' });
  const own = type === 'client'
    ? await prisma.clientNote.count({ where: { accountId: req.membership.accountId, clientId: record.id } })
    : await prisma.recordNote.count({ where: { accountId: req.membership.accountId, entityType: type, entityId: record.id } });
  const related = await relatedGroups(req, type, record);
  res.json({ own, related: related.reduce((n, g) => n + g.notes.length, 0) });
}));

router.post('/', asyncHandler(async (req, res) => {
  const type = checkType(req, res, { manage: true });
  if (!type) return;
  const accountId = req.membership.accountId;
  const record = await loadRecord(accountId, type, String(req.body?.id || ''));
  if (!record) return res.status(404).json({ error: 'Record not found.' });
  const body = normalizeNoteBody(req.body || {});
  if (body.error) return res.status(400).json({ error: body.error });
  const noteType = req.body?.noteType === undefined ? 'general' : req.body.noteType;
  if (!NOTE_TYPE_SET.has(noteType)) return res.status(400).json({ error: 'Invalid note type.' });
  const pinned = req.body?.pinned === true;
  const authorName = await authorNameFor(req);
  const base = { accountId, authorUserId: req.session.userId, authorName, type: noteType, body: body.body, bodyHtml: body.bodyHtml, pinned };
  const note = await prisma.$transaction(async (tx) => {
    if (type === 'client') {
      if (pinned) await tx.clientNote.updateMany({ where: { clientId: record.id, pinned: true }, data: { pinned: false } });
      return tx.clientNote.create({ data: { ...base, clientId: record.id } });
    }
    if (pinned) await tx.recordNote.updateMany({ where: { accountId, entityType: type, entityId: record.id, pinned: true }, data: { pinned: false } });
    return tx.recordNote.create({ data: { ...base, entityType: type, entityId: record.id } });
  });
  res.status(201).json({ note: serialize(note, type, record.id) });
}));

async function loadNote(req, type, noteId) {
  const accountId = req.membership.accountId;
  const note = type === 'client'
    ? await prisma.clientNote.findFirst({ where: { id: noteId, accountId } })
    : await prisma.recordNote.findFirst({ where: { id: noteId, accountId, entityType: type } });
  return note;
}
const entityIdOf = (type, note) => (type === 'client' ? note.clientId : note.entityId);

router.patch('/:type/:noteId', asyncHandler(async (req, res) => {
  const type = checkType(req, res, { manage: true });
  if (!type) return;
  const existing = await loadNote(req, type, req.params.noteId);
  if (!existing) return res.status(404).json({ error: 'Note not found.' });
  const data = {};
  const touchesText = req.body?.body !== undefined || req.body?.bodyHtml !== undefined;
  if (touchesText || req.body?.noteType !== undefined) {
    if (!mayModify(req, existing)) return res.status(403).json({ error: 'You can only edit your own notes.' });
    if (touchesText) {
      const body = normalizeNoteBody(req.body);
      if (body.error) return res.status(400).json({ error: body.error });
      data.body = body.body; data.bodyHtml = body.bodyHtml;
    }
    if (req.body.noteType !== undefined) {
      if (!NOTE_TYPE_SET.has(req.body.noteType)) return res.status(400).json({ error: 'Invalid note type.' });
      data.type = req.body.noteType;
    }
  }
  // Pinning is a shared banner, so any member who can manage the record may pin.
  if (req.body?.pinned !== undefined) data.pinned = req.body.pinned === true;
  const entityId = entityIdOf(type, existing);
  const note = await prisma.$transaction(async (tx) => {
    if (data.pinned) {
      if (type === 'client') await tx.clientNote.updateMany({ where: { clientId: entityId, pinned: true, id: { not: existing.id } }, data: { pinned: false } });
      else await tx.recordNote.updateMany({ where: { accountId: existing.accountId, entityType: type, entityId, pinned: true, id: { not: existing.id } }, data: { pinned: false } });
    }
    return type === 'client' ? tx.clientNote.update({ where: { id: existing.id }, data }) : tx.recordNote.update({ where: { id: existing.id }, data });
  });
  res.json({ note: serialize(note, type, entityId) });
}));

router.delete('/:type/:noteId', asyncHandler(async (req, res) => {
  const type = checkType(req, res, { manage: true });
  if (!type) return;
  const existing = await loadNote(req, type, req.params.noteId);
  if (!existing) return res.status(404).json({ error: 'Note not found.' });
  if (!mayModify(req, existing)) return res.status(403).json({ error: 'You can only delete your own notes.' });
  if (type === 'client') await prisma.clientNote.delete({ where: { id: existing.id } });
  else await prisma.recordNote.delete({ where: { id: existing.id } });
  res.json({ ok: true });
}));

export default router;
