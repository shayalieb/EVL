import { Router } from 'express';
import { viewGuard } from '../lib/viewAccess.js';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { attachMembership, effectivePermissions } from '../lib/membership.js';
import { requireVertical } from '../lib/verticals.js';
import { uploadFile, getSignedDownloadUrl, isFileStorageConfigured } from '../lib/fileStorage.js';
import { withSerializableTransaction } from '../lib/serializableTransaction.js';
import { isText, isNonEmptyText, isSceneObject, isChannelNumber } from '../lib/stagePlotInput.js';
import { decodeStagePlotThumbnail, deleteStagePlotThumbnailIfUnused } from '../lib/stagePlotThumbnails.js';
import { createRateLimiter } from '../lib/rateLimiter.js';
import { reviewProductionList, cleanSuggestions } from '../lib/stagePlotProductionReview.js';
import { AiError } from '../lib/ai.js';
import { parseStagePlotEquipmentPrompt } from '../lib/stagePlotItemParser.js';
import { KNOWN_EQUIPMENT_TYPES, equipmentSuggestionLabel, equipmentSuggestionPrompt } from '../lib/stagePlotEquipmentReference.js';
import { logEquipmentUsage, getEquipmentSuggestions } from '../lib/stagePlotEquipmentUsage.js';
import { stagePlotAudioData } from '../lib/stagePlotAudio.js';
import { generateToken, hashToken } from '../lib/resetToken.js';
import { linkAvailability, resolveLinkExpiration } from '../lib/linkExpiration.js';
import { buildStagePlotSnapshot, stagePlotContentUpdatedAt, summarizeStagePlotRevision } from '../lib/stagePlotRevisions.js';

const router = Router();
router.use(requireAuth, asyncHandler(attachMembership), requireVertical('band_orchestra'));
router.use(viewGuard('viewEvents'));

// Per-account, not per-IP — same reasoning as assistant.js's assistantLimiter.
const stagePlotAiLimiter = createRateLimiter('stage-plot-ai', {
  windowMs: 60 * 1000,
  limit: 12,
  keyGenerator: (req) => req.membership.accountId,
  message: { error: 'Too many requests — please wait a moment and try again.' },
});

function serializePlot(plot) {
  return {
    id: plot.id,
    eventId: plot.eventId,
    name: plot.name,
    advancing: plot.advancing || {},
    riderNotes: plot.riderNotes || {},
    pages: plot.pages
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((p) => ({ id: p.id, order: p.order, name: p.name, scene: p.scene, hasThumbnail: !!p.thumbnailStorageKey, updatedAt: p.updatedAt })),
    channels: plot.channels.slice().sort((a, b) => a.channelNumber - b.channelNumber),
    backlineItems: plot.backlineItems.slice().sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)),
  };
}

function shareUrl(token) {
  return `${process.env.FRONTEND_URL || 'http://localhost:5173'}/stage-plot/${token}`;
}

function serializeShare(share) {
  if (!share) return null;
  return {
    id: share.id,
    url: shareUrl(share.publicToken),
    expiresAt: share.expiresAt,
    status: linkAvailability(share),
    lastViewedAt: share.lastViewedAt,
    viewCount: share.viewCount,
    updatedAt: share.updatedAt,
    publishedRevisionNumber: share.publishedRevisionNumber,
  };
}

function revisionSummary(revision) {
  return { revisionNumber: revision.revisionNumber, note: revision.note, publishedByName: revision.publishedByName, publishedAt: revision.publishedAt, summary: revision.summary };
}

async function loadRevisionSource(accountId, eventId, database = prisma) {
  const plot = await database.stagePlot.findUnique({ where: { accountId_eventId: { accountId, eventId } }, include: { pages: true, channels: true, backlineItems: true, revisions: { orderBy: { revisionNumber: 'desc' } } } });
  if (!plot) return null;
  const event = await database.event.findFirst({ where: { id: eventId, accountId, deletedAt: null }, select: { name: true, eventType: true, eventDate: true, startTime: true, endTime: true, venue: true, updatedAt: true } });
  return { plot, event };
}

async function publishRevision({ accountId, eventId, userId, note = '', rotateToken = false, expiration = null }) {
  return withSerializableTransaction(prisma, async (tx) => {
    const source = await loadRevisionSource(accountId, eventId, tx);
    if (!source) return null;
    const previous = source.plot.revisions[0] || null;
    const snapshot = buildStagePlotSnapshot(source.plot, source.event);
    const revisionNumber = (previous?.revisionNumber || 0) + 1;
    const user = await tx.user.findUnique({ where: { id: userId }, select: { firstName: true, lastName: true, email: true } });
    const publishedByName = `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || user?.email || null;
    const contentUpdatedAt = source.event?.updatedAt && new Date(source.event.updatedAt) > new Date(stagePlotContentUpdatedAt(source.plot)) ? source.event.updatedAt : stagePlotContentUpdatedAt(source.plot);
    const thumbnailKeys = snapshot.pages.map((page) => page.thumbnailStorageKey).filter(Boolean);
    const revision = await tx.stagePlotRevision.create({ data: { stagePlotId: source.plot.id, revisionNumber, note: String(note || '').trim().slice(0, 1000) || null, publishedByName, snapshot, thumbnailKeys, summary: summarizeStagePlotRevision(snapshot, previous?.snapshot || null), contentUpdatedAt } });
    const token = rotateToken ? generateToken() : null;
    const shareToken = token || generateToken();
    const share = await tx.stagePlotShare.upsert({
      where: { stagePlotId: source.plot.id },
      update: { ...(token ? { tokenHash: hashToken(token), publicToken: token } : {}), ...(expiration ? { expiresAt: expiration.expiresAt } : {}), revokedAt: null, publishedRevisionNumber: revisionNumber },
      create: { stagePlotId: source.plot.id, tokenHash: hashToken(shareToken), publicToken: shareToken, expiresAt: expiration?.expiresAt || null, publishedRevisionNumber: revisionNumber },
    });
    return { share, revision, contentUpdatedAt: stagePlotContentUpdatedAt(source.plot) };
  });
}

// Get-or-create — an event's stage plot is provisioned lazily on first
// visit to the editor rather than at event-creation time, same idea as
// inquiryLinks.js's reusable-link. Always has at least one page. Exported
// for stagePlotLibrary.js's "Save to Library" route, which needs the same
// lazy-create behavior to snapshot whatever the event's plot currently is.
export async function getOrCreatePlot(accountId, eventId, database = prisma) {
  const event = await database.event.findFirst({ where: { id: eventId, accountId, deletedAt: null }, select: { id: true } });
  if (!event) return null;
  const where = { accountId_eventId: { accountId, eventId } };
  const include = { pages: true, channels: true, backlineItems: true };
  const existing = await database.stagePlot.findUnique({ where, include });
  if (existing) return existing;

  // Two first opens can arrive together. An upsert lets both try the insert and fails one of them;
  // ON CONFLICT DO NOTHING makes the second wait for the first and then read what it created.
  async function create(tx) {
    const { count } = await tx.stagePlot.createMany({ data: [{ accountId, eventId }], skipDuplicates: true });
    if (count) {
      const { id } = await tx.stagePlot.findUnique({ where, select: { id: true } });
      await tx.stagePlotPage.create({ data: { stagePlotId: id, order: 0, name: 'Page 1' } });
    }
    return tx.stagePlot.findUnique({ where, include });
  }
  // A caller already inside a transaction passes its client, which cannot open another one.
  return database.$transaction ? database.$transaction(create) : create(database);
}

router.get('/:eventId', asyncHandler(async (req, res) => {
  const plot = await getOrCreatePlot(req.membership.accountId, req.params.eventId);
  if (!plot) return res.status(404).json({ error: 'Event not found.' });
  // A cold-start nudge, not a persistent nag — only computed (and only
  // meaningful) while this plot has nothing on it yet. See
  // stagePlotEquipmentUsage.js for how "you usually add this" is decided.
  const rawSuggestions = plot.channels.length === 0 && plot.backlineItems.length === 0
    ? await getEquipmentSuggestions(req.membership.accountId)
    : [];
  // Frontend just displays `label` and re-submits `prompt` through the same
  // AI prompt bar it already has — it never needs its own copy of the
  // reference table's wording.
  const suggestions = rawSuggestions.map((s) => ({ ...s, label: equipmentSuggestionLabel(s.type, s.count), prompt: equipmentSuggestionPrompt(s.type, s.count) }));
  res.json({ stagePlot: serializePlot(plot), suggestions });
}));

router.get('/:eventId/share', asyncHandler(async (req, res) => {
  const plot = await prisma.stagePlot.findUnique({ where: { accountId_eventId: { accountId: req.membership.accountId, eventId: req.params.eventId } }, include: { share: true, pages: true, channels: true, backlineItems: true, revisions: { orderBy: { revisionNumber: 'desc' }, take: 20 } } });
  if (!plot) return res.status(404).json({ error: 'Stage plot not found.' });
  const published = plot.revisions.find((revision) => revision.revisionNumber === plot.share?.publishedRevisionNumber);
  const event = await prisma.event.findFirst({ where: { id: req.params.eventId, accountId: req.membership.accountId }, select: { updatedAt: true } });
  const currentUpdatedAt = event?.updatedAt && new Date(event.updatedAt) > new Date(stagePlotContentUpdatedAt(plot)) ? event.updatedAt : stagePlotContentUpdatedAt(plot);
  res.json({ share: serializeShare(plot.share), revisions: plot.revisions.map(revisionSummary), hasUnpublishedChanges: !!plot.share && (!published || new Date(currentUpdatedAt) > new Date(published.contentUpdatedAt)) });
}));

router.post('/:eventId/share', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageEvents) return res.status(403).json({ error: 'Not authorized.' });
  const expiration = resolveLinkExpiration(req.body?.expiration, { defaultPreset: '30_days' });
  if (expiration.error) return res.status(400).json({ error: expiration.error });
  const result = await publishRevision({ accountId: req.membership.accountId, eventId: req.params.eventId, userId: req.session.userId, note: req.body?.note || 'Initial shared version', rotateToken: true, expiration });
  if (!result) return res.status(404).json({ error: 'Stage plot not found.' });
  res.status(201).json({ share: serializeShare(result.share), revision: revisionSummary(result.revision), hasUnpublishedChanges: false });
}));

router.post('/:eventId/share/publish', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageEvents) return res.status(403).json({ error: 'Not authorized.' });
  const current = await prisma.stagePlot.findUnique({ where: { accountId_eventId: { accountId: req.membership.accountId, eventId: req.params.eventId } }, include: { share: true } });
  if (!current) return res.status(404).json({ error: 'Stage plot not found.' });
  if (!current.share || linkAvailability(current.share) !== 'active') return res.status(409).json({ error: 'Create or reactivate a share link before publishing an update.' });
  const result = await publishRevision({ accountId: req.membership.accountId, eventId: req.params.eventId, userId: req.session.userId, note: req.body?.note });
  if (!result) return res.status(404).json({ error: 'Stage plot not found.' });
  res.status(201).json({ share: serializeShare(result.share), revision: revisionSummary(result.revision), hasUnpublishedChanges: false });
}));

router.post('/:eventId/share/revisions/:revisionNumber/restore', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageEvents) return res.status(403).json({ error: 'Not authorized.' });
  const plot = await prisma.stagePlot.findUnique({ where: { accountId_eventId: { accountId: req.membership.accountId, eventId: req.params.eventId } }, include: { pages: true } });
  if (!plot) return res.status(404).json({ error: 'Stage plot not found.' });
  const revisionNumber = Number.parseInt(req.params.revisionNumber, 10);
  const revision = await prisma.stagePlotRevision.findUnique({ where: { stagePlotId_revisionNumber: { stagePlotId: plot.id, revisionNumber } } });
  if (!revision) return res.status(404).json({ error: 'Revision not found.' });
  const snapshot = revision.snapshot;
  await prisma.$transaction(async (tx) => {
    await tx.stagePlotChannel.deleteMany({ where: { stagePlotId: plot.id } });
    await tx.stagePlotBacklineItem.deleteMany({ where: { stagePlotId: plot.id } });
    await tx.stagePlotPage.deleteMany({ where: { stagePlotId: plot.id } });
    if (snapshot.riderNotes) await tx.stagePlot.update({ where: { id: plot.id }, data: { riderNotes: snapshot.riderNotes } });
    await Promise.all([
      ...(snapshot.pages || []).map((page) => tx.stagePlotPage.create({ data: { stagePlotId: plot.id, order: page.order, name: page.name, scene: page.scene, thumbnailStorageKey: page.thumbnailStorageKey } })),
      ...(snapshot.channels || []).map((channel) => tx.stagePlotChannel.create({ data: { stagePlotId: plot.id, ...channel } })),
      ...(snapshot.backlineItems || []).map((item) => tx.stagePlotBacklineItem.create({ data: { stagePlotId: plot.id, ...item } })),
    ]);
  });
  await Promise.all([...new Set(plot.pages.map((page) => page.thumbnailStorageKey).filter(Boolean))].map((key) => deleteStagePlotThumbnailIfUnused(key)));
  const restored = await getOrCreatePlot(req.membership.accountId, req.params.eventId);
  res.json({ stagePlot: serializePlot(restored), restoredRevisionNumber: revisionNumber });
}));

router.delete('/:eventId/share', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageEvents) return res.status(403).json({ error: 'Not authorized.' });
  const plot = await prisma.stagePlot.findUnique({ where: { accountId_eventId: { accountId: req.membership.accountId, eventId: req.params.eventId } }, include: { share: true } });
  if (!plot) return res.status(404).json({ error: 'Stage plot not found.' });
  if (plot.share) await prisma.stagePlotShare.update({ where: { id: plot.share.id }, data: { revokedAt: new Date() } });
  res.json({ ok: true });
}));

async function loadOwnedPlot(accountId, eventId) {
  return prisma.stagePlot.findUnique({ where: { accountId_eventId: { accountId, eventId } }, include: { pages: true } });
}

// Regenerates every id in a page's scene graph (see sceneModel.js's header
// comment for the shape) and rewrites the layerId references that point at
// them, so a cloned page can never collide with ids already present
// elsewhere in the target stage plot. Returns the elementId remap too, since
// StagePlotChannel.elementId is a loose pointer into a page's elements that
// has to follow the clone. Deliberately reimplemented here rather than
// imported from src/lib/canvasEngine/sceneModel.js — that module is
// browser-only canvas-authoring code; this just needs to walk known JSON.
let remapCounter = 0;
function remapId(prefix) {
  remapCounter += 1;
  return `${prefix}_clone_${Date.now().toString(36)}_${remapCounter}`;
}
function remapSceneIds(scene) {
  const layerIdMap = new Map((scene?.layers || []).map((l) => [l.id, remapId('layer')]));
  const elementIdMap = new Map();
  const remapped = {
    ...scene,
    layers: (scene?.layers || []).map((l) => ({ ...l, id: layerIdMap.get(l.id) })),
    elements: (scene?.elements || []).map((e) => {
      const newId = remapId('el');
      elementIdMap.set(e.id, newId);
      return { ...e, id: newId, layerId: layerIdMap.get(e.layerId) || e.layerId };
    }),
    strokes: (scene?.strokes || []).map((s) => ({ ...s, id: remapId('stroke'), layerId: layerIdMap.get(s.layerId) || s.layerId })),
    annotations: (scene?.annotations || []).map((a) => ({ ...a, id: remapId('note'), layerId: layerIdMap.get(a.layerId) || a.layerId })),
  };
  return { scene: remapped, elementIdMap };
}

// "Add from Library" — deep-clones a saved StagePlotLibraryItem's
// pages/channels/backline into this event's own stage plot as brand-new
// rows. Always appends (new page tabs, channel numbers continuing on from
// whatever's already there) rather than replacing, so it never destroys
// work already on the event's plot. Every id is freshly generated (pages,
// channels, backline rows, and every id inside each page's scene JSON), so
// the copy is fully independent from this point on — same guarantee Set
// List Library's "pull from library" gives, just done server-side because
// this data is normalized across several tables instead of one JSON blob.
router.post('/:eventId/apply-library/:libraryItemId', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageEvents) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const { accountId } = req.membership;
  const { eventId, libraryItemId } = req.params;

  const mode = req.body?.mode === 'replace' ? 'replace' : 'append';
  const include = {
    pages: req.body?.include?.pages !== false,
    channels: req.body?.include?.channels !== false,
    backlineItems: req.body?.include?.backlineItems !== false,
  };
  if (!include.pages && !include.channels && !include.backlineItems) {
    return res.status(400).json({ error: 'Choose at least one stage plot section to add.' });
  }

  const result = await withSerializableTransaction(prisma, async (tx) => {
    const libraryItem = await tx.stagePlotLibraryItem.findUnique({
      where: { id: libraryItemId },
      include: { pages: true, channels: true, backlineItems: true },
    });
    if (!libraryItem || libraryItem.accountId !== accountId) return { error: 'library' };
    const plot = await getOrCreatePlot(accountId, eventId, tx);
    if (!plot) return { error: 'event' };
    if (mode === 'replace') {
      if (include.channels) await tx.stagePlotChannel.deleteMany({ where: { stagePlotId: plot.id } });
      if (include.backlineItems) await tx.stagePlotBacklineItem.deleteMany({ where: { stagePlotId: plot.id } });
      if (include.pages) await tx.stagePlotPage.deleteMany({ where: { stagePlotId: plot.id } });
    }
    let nextOrder = mode === 'replace' && include.pages ? 0 : plot.pages.reduce((max, p) => Math.max(max, p.order), -1) + 1;
    let nextChannelNumber = mode === 'replace' && include.channels ? 1 : plot.channels.reduce((max, c) => Math.max(max, c.channelNumber), 0) + 1;
    const elementIdMap = new Map();
    const pageCreates = (include.pages ? libraryItem.pages : [])
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((page) => {
      const { scene, elementIdMap: pageElementIdMap } = remapSceneIds(page.scene);
      pageElementIdMap.forEach((newId, oldId) => elementIdMap.set(oldId, newId));
      return {
        stagePlotId: plot.id,
        order: nextOrder++,
        name: page.name,
        scene,
        thumbnailStorageKey: page.thumbnailStorageKey,
      };
    });

    const channelCreates = (include.channels ? libraryItem.channels : []).map((channel) => ({
    stagePlotId: plot.id,
    channelNumber: nextChannelNumber++,
    source: channel.source,
    musicianName: channel.musicianName,
    phantomPower: channel.phantomPower,
    powerNeeded: channel.powerNeeded,
    monitorNotes: channel.monitorNotes,
    elementId: elementIdMap.get(channel.elementId) || null,
    ...stagePlotAudioData(channel),
  }));

    const backlineCreates = (include.backlineItems ? libraryItem.backlineItems : []).map((item) => ({
    stagePlotId: plot.id,
    item: item.item,
    quantity: item.quantity,
    providedBy: item.providedBy,
    notesHtml: item.notesHtml,
    fragile: !!item.fragile,
  }));

    await Promise.all([
      ...pageCreates.map((data) => tx.stagePlotPage.create({ data })),
      ...channelCreates.map((data) => tx.stagePlotChannel.create({ data })),
      ...backlineCreates.map((data) => tx.stagePlotBacklineItem.create({ data })),
    ]);
    return { plotId: plot.id };
  });
  if (result.error === 'library') return res.status(404).json({ error: 'Saved stage plot not found.' });
  if (result.error === 'event') return res.status(404).json({ error: 'Event not found.' });

  const merged = await prisma.stagePlot.findUnique({
    where: { id: result.plotId },
    include: { pages: true, channels: true, backlineItems: true },
  });
  res.json({ stagePlot: serializePlot(merged) });
}));

// AI-assisted row proposal — see server/src/lib/stagePlotItemParser.js and
// stagePlotEquipmentReference.js for why this is split into a parse step
// (one forced tool call, no DB writes) and a separate confirm step below.
// Nothing is added to the stage plot until the user confirms.
router.post('/:eventId/ai-items', stagePlotAiLimiter, asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageEvents) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const plot = await loadOwnedPlot(req.membership.accountId, req.params.eventId);
  if (!plot) return res.status(404).json({ error: 'Stage plot not found.' });
  const prompt = req.body?.prompt?.trim();
  if (!prompt) return res.status(400).json({ error: 'A description is required.' });

  let items;
  try {
    items = await parseStagePlotEquipmentPrompt({ prompt });
  } catch (err) {
    console.error('Stage plot AI item parsing failed:', err);
    return res.status(502).json({ error: 'The AI assistant is unavailable right now.' });
  }
  if (!items.length) {
    return res.status(422).json({ error: 'Couldn\'t understand that request — try describing specific equipment, e.g. "8pc drum mics".' });
  }

  const withIds = items.map((item, i) => ({ tempId: `ai_item_${i}`, ...item }));
  const description = `Add ${withIds.length} item${withIds.length === 1 ? '' : 's'} from: "${prompt}"`;
  res.json({ pendingAction: { type: 'add_stage_plot_items', description, fields: { items: withIds } } });
}));

// Confirm — re-validates every item from scratch (never trusts the
// client-echoed payload from the propose step above, same discipline as
// gigworksAssistant.js's *Action functions), then creates everything in one
// transaction. Channel numbering follows the same "seed once, increment in
// memory" pattern as apply-library above, not the single-add route's
// per-row retry loop, since that loop isn't safe/efficient called N times
// in a row for a bulk add.
router.post('/:eventId/ai-items/confirm', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageEvents) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const { accountId } = req.membership;
  const { eventId } = req.params;
  const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

  // equipmentType/equipmentCount only ever ride along to log usage below
  // (server/src/lib/stagePlotEquipmentUsage.js) — never written to
  // StagePlotChannel/StagePlotBacklineItem, which have no such columns.
  // Re-validated against the known-types list here too, same "never trust
  // the client echo" discipline as everything else — a hand-crafted
  // confirm request can't log a made-up equipment type.
  const channelInputs = [];
  const backlineInputs = [];
  for (const raw of rawItems) {
    const equipmentType = KNOWN_EQUIPMENT_TYPES.includes(raw?.equipmentType) ? raw.equipmentType : null;
    const equipmentCount = Number.isInteger(raw?.equipmentCount) ? raw.equipmentCount : null;
    if (raw?.listType === 'channel') {
      const source = typeof raw.source === 'string' ? raw.source.trim().slice(0, 200) : '';
      if (!source) continue;
      channelInputs.push({ source, phantomPower: !!raw.phantomPower, powerNeeded: !!raw.powerNeeded, equipmentType, equipmentCount });
    } else if (raw?.listType === 'backline') {
      const item = typeof raw.item === 'string' ? raw.item.trim().slice(0, 200) : '';
      if (!item) continue;
      const quantity = Number.isFinite(Number(raw.quantity)) && Number(raw.quantity) > 0 ? Math.trunc(Number(raw.quantity)) : 1;
      backlineInputs.push({ item, quantity: Math.min(quantity, 999), equipmentType, equipmentCount });
    }
  }
  if (!channelInputs.length && !backlineInputs.length) {
    return res.status(400).json({ error: 'No valid items to add.' });
  }

  const result = await withSerializableTransaction(prisma, async (tx) => {
    const plot = await tx.stagePlot.findUnique({
      where: { accountId_eventId: { accountId, eventId } },
      include: { channels: true },
    });
    if (!plot) return { error: 'event' };

    let nextChannelNumber = plot.channels.reduce((max, c) => Math.max(max, c.channelNumber), 0) + 1;
    const channelCreates = channelInputs.map((input) => ({
      stagePlotId: plot.id,
      channelNumber: nextChannelNumber++,
      source: input.source,
      phantomPower: input.phantomPower,
      powerNeeded: input.powerNeeded,
    }));
    const backlineCreates = backlineInputs.map((input) => ({
      stagePlotId: plot.id,
      item: input.item,
      quantity: input.quantity,
    }));

    const [channels, backlineItems] = await Promise.all([
      Promise.all(channelCreates.map((data) => tx.stagePlotChannel.create({ data }))),
      Promise.all(backlineCreates.map((data) => tx.stagePlotBacklineItem.create({ data }))),
    ]);
    return { plotId: plot.id, channels, backlineItems };
  });
  if (result.error === 'event') return res.status(404).json({ error: 'Stage plot not found.' });

  // Best-effort — logging usage for future suggestions should never block
  // or fail a write that already succeeded.
  logEquipmentUsage({ accountId, stagePlotId: result.plotId, confirmedItems: [...channelInputs, ...backlineInputs] })
    .catch((err) => console.error('Failed to log stage plot equipment usage:', err));

  res.status(201).json({ channels: result.channels, backlineItems: result.backlineItems });
}));

// A group is a short label such as "Drums" or "Systems", or none.
const cleanGroupName = (value) => String(value ?? '').trim().slice(0, 40) || null;

// The production-list assistant: reads the list and proposes additions, fills and questions. Read-only until the apply
// step below. See server/src/lib/stagePlotProductionReview.js.
// A conversation is several model calls, so the review also has a daily allowance per account (the same one the other AI
// features use) on top of the per-minute limit.
const stagePlotAiDailyLimiter = createRateLimiter('stage-plot-ai-review-day', {
  windowMs: 24 * 60 * 60 * 1000,
  limit: Number(process.env.AI_DAILY_LIMIT) || 100,
  keyGenerator: (req) => req.membership.accountId,
  message: { error: "This account has used today's AI allowance. It resets within 24 hours." },
});
router.post('/:eventId/ai-review', stagePlotAiLimiter, stagePlotAiDailyLimiter, asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageEvents) return res.status(403).json({ error: 'Not authorized.' });
  const plot = await prisma.stagePlot.findUnique({
    where: { accountId_eventId: { accountId: req.membership.accountId, eventId: req.params.eventId } },
    include: { channels: { orderBy: { channelNumber: 'asc' } }, backlineItems: true, pages: { select: { scene: true } } },
  });
  if (!plot) return res.status(404).json({ error: 'Stage plot not found.' });
  const elements = plot.pages.flatMap((page) => (page.scene?.elements || []).map((el) => String(el.label || el.iconId || '').slice(0, 80))).filter(Boolean);
  try {
    res.json(await reviewProductionList({ channels: plot.channels, backlineItems: plot.backlineItems, elements, messages: req.body?.messages }));
  } catch (err) {
    if (err instanceof AiError) return res.status(err.status).json({ error: err.message });
    console.error('Stage plot AI review failed:', err);
    res.status(502).json({ error: 'The AI assistant is unavailable right now.' });
  }
}));

// Applies the suggestions the person ticked. Everything is re-checked against the list as it is now, so a stale or
// hand-made request can only add new rows or fill details that are still empty.
router.post('/:eventId/ai-review/apply', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageEvents) return res.status(403).json({ error: 'Not authorized.' });
  const { accountId } = req.membership;
  const raw = Array.isArray(req.body?.suggestions) ? req.body.suggestions : [];
  const result = await withSerializableTransaction(prisma, async (tx) => {
    const plot = await tx.stagePlot.findUnique({ where: { accountId_eventId: { accountId, eventId: req.params.eventId } }, include: { channels: true, backlineItems: true } });
    if (!plot) return null;
    const suggestions = cleanSuggestions(raw.map((item) => ({ ...item, phantomPower: item?.phantomPower ? 'yes' : '', powerNeeded: item?.powerNeeded ? 'yes' : '' })), plot.channels, plot.backlineItems);
    let next = plot.channels.reduce((max, c) => Math.max(max, c.channelNumber), 0) + 1;
    for (const s of suggestions) {
      const fields = Object.fromEntries(['inputType', 'standType', 'connectionType', 'preferredDevice', 'monitorMix', 'powerDetails', 'phantomPower', 'powerNeeded', 'groupName'].filter((key) => s[key] !== undefined && s[key] !== '' && s[key] !== false).map((key) => [key, s[key]]));
      if (s.action === 'add_backline') {
        await tx.stagePlotBacklineItem.create({ data: { stagePlotId: plot.id, item: s.item, quantity: s.quantity, groupName: s.groupName || null } });
      } else if (s.action === 'add') {
        await tx.stagePlotChannel.create({ data: { stagePlotId: plot.id, channelNumber: next++, source: s.source, ...fields } });
      } else {
        await tx.stagePlotChannel.update({ where: { id: s.channelId }, data: fields });
      }
    }
    return { applied: suggestions.length, channels: await tx.stagePlotChannel.findMany({ where: { stagePlotId: plot.id }, orderBy: { channelNumber: 'asc' } }), backlineItems: await tx.stagePlotBacklineItem.findMany({ where: { stagePlotId: plot.id }, orderBy: { createdAt: 'asc' } }) };
  });
  if (!result) return res.status(404).json({ error: 'Stage plot not found.' });
  res.json(result);
}));

// Autosave — debounced client-side (see StagePlotEditorPage.jsx), writes
// just this one page's scene, never the whole plot. thumbnailBase64 is a
// data-URL PNG (canvas.toDataURL()) re-uploaded through the same Supabase
// Storage path every other document type uses; optional so a save can skip
// re-uploading the image when only, say, a page rename happened.
const ADVANCING_ITEMS = ['plot', 'inputs', 'backline', 'schedule'];

// Mark one part of the rider as confirmed (or not) with the venue — the advancing checklist.
router.patch('/:eventId/advancing', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageEvents) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const { item, confirmed, note, dueDate } = req.body || {};
  if (!ADVANCING_ITEMS.includes(item)) return res.status(400).json({ error: 'Unknown advancing item.' });
  if (dueDate !== undefined && dueDate !== null && !(typeof dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dueDate) && !Number.isNaN(Date.parse(`${dueDate}T12:00:00Z`)))) {
    return res.status(400).json({ error: 'dueDate must be a date like 2027-03-01, or null to clear it.' });
  }
  if (note != null && (typeof note !== 'string' || note.length > 500)) return res.status(400).json({ error: 'note must be text of at most 500 characters.' });
  const plot = await prisma.stagePlot.findUnique({
    where: { accountId_eventId: { accountId: req.membership.accountId, eventId: req.params.eventId } },
    select: { id: true, advancing: true },
  });
  if (!plot) return res.status(404).json({ error: 'Stage plot not found.' });
  const current = plot.advancing && typeof plot.advancing === 'object' ? plot.advancing : {};
  const next = { ...current };
  if (dueDate !== undefined) {
    // A due date is a reminder, not a confirmation: it never touches the confirmed state. Setting one creates (or
    // moves) an emailed reminder; clearing it removes the reminder. Confirming the item completes the reminder.
    const accountId = req.membership.accountId;
    const dueDates = { ...(current.dueDates || {}) };
    const reminderIds = { ...(current.reminderIds || {}) };
    const existingId = reminderIds[item];
    if (dueDate === null) {
      if (existingId) await prisma.reminder.deleteMany({ where: { id: existingId, accountId } });
      delete dueDates[item]; delete reminderIds[item];
    } else {
      const event = await prisma.event.findFirst({ where: { id: req.params.eventId, accountId }, select: { name: true } });
      const label = { plot: 'stage plot', inputs: 'input list', backline: 'backline', schedule: 'schedule' }[item];
      const data = { note: `Confirm the ${label} with the venue${event?.name ? ` for ${event.name}` : ''}`, remindAt: new Date(`${dueDate}T12:00:00Z`), emailEnabled: true, emailSentAt: null, emailClaimedAt: null, completedAt: current[item] ? new Date() : null };
      const existing = existingId ? await prisma.reminder.findFirst({ where: { id: existingId, accountId } }) : null;
      if (existing) await prisma.reminder.update({ where: { id: existing.id }, data });
      else {
        const created = await prisma.reminder.create({ data: { ...data, accountId, createdByUserId: req.session.userId, relatedType: 'event', relatedId: req.params.eventId, relatedName: event?.name || null } });
        reminderIds[item] = created.id;
      }
      dueDates[item] = dueDate;
    }
    next.dueDates = dueDates; next.reminderIds = reminderIds;
    const savedDue = await prisma.stagePlot.update({ where: { id: plot.id }, data: { advancing: next }, select: { advancing: true } });
    return res.json({ advancing: savedDue.advancing });
  }
  const settleReminder = async (done) => {
    const reminderId = current.reminderIds?.[item];
    if (reminderId) await prisma.reminder.updateMany({ where: { id: reminderId, accountId: req.membership.accountId }, data: { completedAt: done ? new Date() : null } });
  };
  if (confirmed === false) {
    await settleReminder(false);
    delete next[item];
  } else if (current[item]) {
    // Already confirmed: editing the note must not change when or by whom it was confirmed.
    next[item] = { ...current[item], note: note == null ? current[item].note || null : note.trim() || null };
  } else {
    await settleReminder(true);
    next[item] = { confirmedAt: new Date().toISOString(), confirmedBy: req.session.userId, note: (note || '').trim() || null };
  }
  const updated = await prisma.stagePlot.update({ where: { id: plot.id }, data: { advancing: next }, select: { advancing: true } });
  res.json({ advancing: updated.advancing });
}));

const RIDER_NOTE_KEYS = ['power', 'stage', 'sound', 'crew', 'logistics', 'hospitality', 'dietary', 'emergency', 'general'];

// Hospitality (catering, dressing room, parking, guest list) and general rider notes, as plain text.
router.patch('/:eventId/rider-notes', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageEvents) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const plot = await prisma.stagePlot.findUnique({
    where: { accountId_eventId: { accountId: req.membership.accountId, eventId: req.params.eventId } },
    select: { id: true, riderNotes: true },
  });
  if (!plot) return res.status(404).json({ error: 'Stage plot not found.' });
  const next = { ...(plot.riderNotes && typeof plot.riderNotes === 'object' ? plot.riderNotes : {}) };
  for (const key of RIDER_NOTE_KEYS) {
    if (req.body?.[key] === undefined) continue;
    if (typeof req.body[key] !== 'string' || req.body[key].length > 4000) return res.status(400).json({ error: `${key} must be text of at most 4000 characters.` });
    const text = req.body[key].trim();
    if (text) next[key] = text; else delete next[key];
  }
  const updated = await prisma.stagePlot.update({ where: { id: plot.id }, data: { riderNotes: next }, select: { riderNotes: true } });
  res.json({ riderNotes: updated.riderNotes });
}));

router.patch('/:eventId/pages/:pageId', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageEvents) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const plot = await loadOwnedPlot(req.membership.accountId, req.params.eventId);
  if (!plot) return res.status(404).json({ error: 'Stage plot not found.' });
  const page = plot.pages.find((p) => p.id === req.params.pageId);
  if (!page) return res.status(404).json({ error: 'Page not found.' });

  const { scene, name, thumbnailBase64, expectedUpdatedAt } = req.body || {};
  if (scene !== undefined && !isSceneObject(scene)) return res.status(400).json({ error: 'scene must be an object.' });
  if (name !== undefined && !isNonEmptyText(name)) return res.status(400).json({ error: 'name must be a non-empty string.' });
  const data = {};
  if (scene !== undefined) data.scene = scene;
  if (name !== undefined) data.name = name;
  if (expectedUpdatedAt && new Date(expectedUpdatedAt).getTime() !== page.updatedAt.getTime()) {
    return res.status(409).json({ error: 'This stage plot page was updated in another session. Reload before saving again.', code: 'STALE_STAGE_PLOT_PAGE' });
  }
  if (thumbnailBase64) {
    const buffer = decodeStagePlotThumbnail(thumbnailBase64);
    if (!process.env.CI || isFileStorageConfigured()) {
      data.thumbnailStorageKey = await uploadFile({ accountId: req.membership.accountId, buffer, contentType: 'image/png' });
    }
  }
  if (Object.keys(data).length === 0) return res.status(400).json({ error: 'Nothing to update.' });

  const write = expectedUpdatedAt
    ? await prisma.stagePlotPage.updateMany({ where: { id: page.id, updatedAt: new Date(expectedUpdatedAt) }, data })
    : { count: 1 };
  if (write.count === 0) {
    await deleteStagePlotThumbnailIfUnused(data.thumbnailStorageKey);
    return res.status(409).json({ error: 'This stage plot page was updated in another session. Reload before saving again.', code: 'STALE_STAGE_PLOT_PAGE' });
  }
  const updated = expectedUpdatedAt
    ? await prisma.stagePlotPage.findUnique({ where: { id: page.id } })
    : await prisma.stagePlotPage.update({ where: { id: page.id }, data });
  if (page.thumbnailStorageKey && page.thumbnailStorageKey !== updated.thumbnailStorageKey) {
    await deleteStagePlotThumbnailIfUnused(page.thumbnailStorageKey);
  }
  res.json({ page: { id: updated.id, order: updated.order, name: updated.name, scene: updated.scene, hasThumbnail: !!updated.thumbnailStorageKey, updatedAt: updated.updatedAt } });
}));

// Returns the signed URL as JSON rather than a redirect — a redirect would
// make the browser follow the Supabase leg with the SAME credentialed
// fetch() request that hit this route, and Supabase's signed-URL response
// carries a wildcard Access-Control-Allow-Origin, which browsers reject
// outright for a credentialed request (CORS forbids `*` + credentials
// together). Splitting into two hops lets the client fetch this route with
// credentials (it needs the session) and the Supabase URL without them (it
// doesn't — the signed token is itself the auth).
router.get('/:eventId/pages/:pageId/thumbnail', asyncHandler(async (req, res) => {
  const plot = await loadOwnedPlot(req.membership.accountId, req.params.eventId);
  const page = plot?.pages.find((p) => p.id === req.params.pageId);
  if (!page?.thumbnailStorageKey) return res.status(404).json({ error: 'No thumbnail yet.' });
  const url = await getSignedDownloadUrl(page.thumbnailStorageKey, `${page.name || 'page'}.png`);
  res.json({ url });
}));

router.post('/:eventId/pages', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageEvents) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const plot = await loadOwnedPlot(req.membership.accountId, req.params.eventId);
  if (!plot) return res.status(404).json({ error: 'Stage plot not found.' });
  if (req.body?.name !== undefined && !isNonEmptyText(req.body.name)) return res.status(400).json({ error: 'name must be a non-empty string.' });
  let page;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const pages = await prisma.stagePlotPage.findMany({ where: { stagePlotId: plot.id }, select: { order: true } });
    const nextOrder = pages.reduce((max, candidate) => Math.max(max, candidate.order), -1) + 1;
    try {
      page = await prisma.stagePlotPage.create({ data: { stagePlotId: plot.id, order: nextOrder, name: req.body?.name || `Page ${nextOrder + 1}` } });
      break;
    } catch (err) {
      if (err.code !== 'P2002' || attempt === 4) throw err;
    }
  }
  res.status(201).json({ page: { id: page.id, order: page.order, name: page.name, scene: page.scene, hasThumbnail: false, updatedAt: page.updatedAt } });
}));

// A stage plot always keeps at least one page — deleting the last one would
// leave the editor with nothing to show and no way back in through the UI.
//
// elementId on StagePlotChannel is a loose reference into this page's scene
// JSON (no foreign key — see the schema comment), so nothing at the DB
// level cleans it up. Without this, deleting a page leaves every channel
// linked to an icon on it permanently orphaned: a dead elementId that will
// never match anything again, sitting forever in the I/O list. Deleting
// (not unlinking) those channels here matches the "list mirrors what's
// actually on stage" behavior an icon's own delete already has.
router.delete('/:eventId/pages/:pageId', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageEvents) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const plot = await loadOwnedPlot(req.membership.accountId, req.params.eventId);
  if (!plot) return res.status(404).json({ error: 'Stage plot not found.' });
  const page = plot.pages.find((p) => p.id === req.params.pageId);
  if (!page) return res.status(404).json({ error: 'Page not found.' });
  if (plot.pages.length <= 1) return res.status(400).json({ error: 'A stage plot needs at least one page.' });

  const elementIds = (page.scene?.elements || []).map((e) => e.id).filter(Boolean);
  let deletedChannelIds = [];
  if (elementIds.length) {
    const orphaned = await prisma.stagePlotChannel.findMany({
      where: { stagePlotId: plot.id, elementId: { in: elementIds } },
      select: { id: true },
    });
    deletedChannelIds = orphaned.map((c) => c.id);
    if (deletedChannelIds.length) {
      await prisma.stagePlotChannel.deleteMany({ where: { id: { in: deletedChannelIds } } });
    }
  }

  await prisma.stagePlotPage.delete({ where: { id: page.id } });
  await deleteStagePlotThumbnailIfUnused(page.thumbnailStorageKey);
  res.json({ ok: true, deletedChannelIds });
}));

// Channel number is server-assigned (next available), not client-chosen —
// avoids the client needing to predict/resolve @@unique([stagePlotId,
// channelNumber]) conflicts itself.
router.post('/:eventId/channels', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageEvents) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const plot = await prisma.stagePlot.findUnique({
    where: { accountId_eventId: { accountId: req.membership.accountId, eventId: req.params.eventId } },
    include: { channels: true },
  });
  if (!plot) return res.status(404).json({ error: 'Stage plot not found.' });
  const { source, musicianName, phantomPower, powerNeeded, monitorNotes, elementId } = req.body || {};
  if (!isNonEmptyText(source)) return res.status(400).json({ error: 'source is required.' });

  // "Next available" is read-then-write, not atomic — two requests close
  // enough together (e.g. duplicating several icons at once) can both read
  // the same max and collide on @@unique([stagePlotId, channelNumber]).
  // Retrying with a fresh max on that specific conflict is safe (channel
  // numbers have no meaning beyond "next"), and caps out fast since it only
  // ever re-fires on an actual collision, not on every request.
  const data = {
    stagePlotId: plot.id,
    source: source.trim(),
    musicianName: musicianName || null,
    phantomPower: !!phantomPower,
    powerNeeded: !!powerNeeded,
    monitorNotes: monitorNotes || null,
    elementId: elementId || null,
    groupName: cleanGroupName(req.body?.groupName),
    ...stagePlotAudioData(req.body),
  };
  let channel;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const existing = await prisma.stagePlotChannel.findMany({ where: { stagePlotId: plot.id }, select: { channelNumber: true } });
    const nextChannelNumber = existing.reduce((max, c) => Math.max(max, c.channelNumber), 0) + 1;
    try {
      // eslint-disable-next-line no-await-in-loop
      channel = await prisma.stagePlotChannel.create({ data: { ...data, channelNumber: nextChannelNumber } });
      break;
    } catch (err) {
      if (err.code !== 'P2002' || attempt === 9) throw err;
      // A short random pause so simultaneous requests stop re-reading the same maximum in lockstep.
      // eslint-disable-next-line no-await-in-loop
      await new Promise((resolve) => { setTimeout(resolve, Math.random() * 25 * (attempt + 1)); });
    }
  }
  res.status(201).json({ channel });
}));

// Drag-to-reorder from StagePlotChannelList.jsx — channelNumber IS the
// display order (there's no separate sort field), so reordering means
// renumbering every row 1..N in the new order. Done in two passes inside
// one transaction: first move every row to a negative, guaranteed-unused
// number, then assign the real 1..N — a single-pass renumber would
// transiently collide with @@unique([stagePlotId, channelNumber]) the
// moment two rows' old/new numbers cross.
router.post('/:eventId/channels/reorder', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageEvents) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const plot = await prisma.stagePlot.findUnique({
    where: { accountId_eventId: { accountId: req.membership.accountId, eventId: req.params.eventId } },
    include: { channels: true },
  });
  if (!plot) return res.status(404).json({ error: 'Stage plot not found.' });

  const { orderedIds } = req.body || {};
  const ownedIds = new Set(plot.channels.map((c) => c.id));
  if (!Array.isArray(orderedIds) || new Set(orderedIds).size !== orderedIds.length || orderedIds.length !== plot.channels.length || !orderedIds.every((id) => ownedIds.has(id))) {
    return res.status(400).json({ error: 'orderedIds must list exactly this stage plot\'s channels, once each.' });
  }

  await prisma.$transaction([
    ...orderedIds.map((id, i) => prisma.stagePlotChannel.update({ where: { id }, data: { channelNumber: -(i + 1) } })),
    ...orderedIds.map((id, i) => prisma.stagePlotChannel.update({ where: { id }, data: { channelNumber: i + 1 } })),
  ]);

  const channels = await prisma.stagePlotChannel.findMany({ where: { stagePlotId: plot.id }, orderBy: { channelNumber: 'asc' } });
  res.json({ channels });
}));

async function loadOwnedChannel(accountId, eventId, channelId) {
  const channel = await prisma.stagePlotChannel.findUnique({ where: { id: channelId }, include: { stagePlot: true } });
  if (!channel || channel.stagePlot.accountId !== accountId || channel.stagePlot.eventId !== eventId) return null;
  return channel;
}

router.patch('/:eventId/channels/:channelId', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageEvents) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const channel = await loadOwnedChannel(req.membership.accountId, req.params.eventId, req.params.channelId);
  if (!channel) return res.status(404).json({ error: 'Channel not found.' });

  const { channelNumber, source, musicianName, phantomPower, powerNeeded, monitorNotes, elementId } = req.body || {};
  if (channelNumber !== undefined && !isChannelNumber(channelNumber)) return res.status(400).json({ error: 'channelNumber must be a positive whole number.' });
  if (source !== undefined && !isNonEmptyText(source)) return res.status(400).json({ error: 'source cannot be blank.' });
  const data = {};
  if (channelNumber !== undefined) data.channelNumber = channelNumber;
  if (source !== undefined) data.source = source;
  if (musicianName !== undefined) data.musicianName = musicianName || null;
  if (phantomPower !== undefined) data.phantomPower = !!phantomPower;
  if (powerNeeded !== undefined) data.powerNeeded = !!powerNeeded;
  if (monitorNotes !== undefined) data.monitorNotes = monitorNotes || null;
  if (elementId !== undefined) data.elementId = elementId || null;
  if (req.body?.groupName !== undefined) data.groupName = cleanGroupName(req.body.groupName);
  Object.assign(data, stagePlotAudioData(req.body));

  try {
    const updated = await prisma.stagePlotChannel.update({ where: { id: channel.id }, data });
    res.json({ channel: updated });
  } catch (err) {
    if (err.code === 'P2002') return res.status(409).json({ error: 'That channel number is already in use.' });
    throw err;
  }
}));

router.delete('/:eventId/channels/:channelId', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageEvents) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const channel = await loadOwnedChannel(req.membership.accountId, req.params.eventId, req.params.channelId);
  if (!channel) return res.status(404).json({ error: 'Channel not found.' });
  await prisma.stagePlotChannel.delete({ where: { id: channel.id } });
  res.json({ ok: true });
}));

// No server-assigned numbering like channels above — backline items don't
// map to a numbered input, so there's no @@unique to retry against.
router.post('/:eventId/backline-items', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageEvents) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const plot = await loadOwnedPlot(req.membership.accountId, req.params.eventId);
  if (!plot) return res.status(404).json({ error: 'Stage plot not found.' });
  const { item, quantity, providedBy, notesHtml, fragile } = req.body || {};
  if (!isNonEmptyText(item)) return res.status(400).json({ error: 'item is required.' });

  const created = await prisma.stagePlotBacklineItem.create({
    data: {
      stagePlotId: plot.id,
      item: item.trim(),
      quantity: Number.isFinite(Number(quantity)) && Number(quantity) > 0 ? Math.trunc(Number(quantity)) : 1,
      providedBy: providedBy || null,
      notesHtml: notesHtml || null,
      fragile: !!fragile,
      groupName: cleanGroupName(req.body?.groupName),
    },
  });
  res.status(201).json({ item: created });
}));

async function loadOwnedBacklineItem(accountId, eventId, itemId) {
  const item = await prisma.stagePlotBacklineItem.findUnique({ where: { id: itemId }, include: { stagePlot: true } });
  if (!item || item.stagePlot.accountId !== accountId || item.stagePlot.eventId !== eventId) return null;
  return item;
}

router.patch('/:eventId/backline-items/:itemId', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageEvents) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const item = await loadOwnedBacklineItem(req.membership.accountId, req.params.eventId, req.params.itemId);
  if (!item) return res.status(404).json({ error: 'Backline item not found.' });

  const { item: name, quantity, providedBy, notesHtml, fragile } = req.body || {};
  if (name !== undefined && !isText(name)) return res.status(400).json({ error: 'item must be a string.' });
  const data = {};
  if (name !== undefined) data.item = name;
  if (quantity !== undefined) data.quantity = Number.isFinite(Number(quantity)) && Number(quantity) > 0 ? Math.trunc(Number(quantity)) : 1;
  if (providedBy !== undefined) data.providedBy = providedBy || null;
  if (notesHtml !== undefined) data.notesHtml = notesHtml || null;
  if (fragile !== undefined) data.fragile = !!fragile;
  if (req.body?.groupName !== undefined) data.groupName = cleanGroupName(req.body.groupName);

  const updated = await prisma.stagePlotBacklineItem.update({ where: { id: item.id }, data });
  res.json({ item: updated });
}));

router.delete('/:eventId/backline-items/:itemId', asyncHandler(async (req, res) => {
  if (!effectivePermissions(req.membership).manageEvents) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  const item = await loadOwnedBacklineItem(req.membership.accountId, req.params.eventId, req.params.itemId);
  if (!item) return res.status(404).json({ error: 'Backline item not found.' });
  await prisma.stagePlotBacklineItem.delete({ where: { id: item.id } });
  res.json({ ok: true });
}));

export const publicStagePlotsRouter = Router();
const publicStagePlotLimiter = createRateLimiter('public-stage-plot', { windowMs: 60 * 1000, limit: 90 });

publicStagePlotsRouter.get('/:token', publicStagePlotLimiter, asyncHandler(async (req, res) => {
  const share = await prisma.stagePlotShare.findUnique({
    where: { tokenHash: hashToken(req.params.token) },
    include: { stagePlot: { include: { pages: true, channels: true, backlineItems: true, revisions: true } } },
  });
  if (!share) return res.status(404).json({ error: 'This stage plot link is invalid.' });
  const availability = linkAvailability(share);
  if (availability !== 'active') return res.status(410).json({ error: availability === 'revoked' ? 'This stage plot link has been revoked.' : 'This stage plot link has expired.', reason: availability });

  const revision = share.stagePlot.revisions.find((item) => item.revisionNumber === share.publishedRevisionNumber);
  const event = await prisma.event.findFirst({ where: { id: share.stagePlot.eventId, accountId: share.stagePlot.accountId, deletedAt: null }, select: { name: true, eventType: true, eventDate: true, startTime: true, endTime: true, venue: true } });
  const snapshot = revision?.snapshot || buildStagePlotSnapshot(share.stagePlot, event);
  const pages = await Promise.all((snapshot.pages || []).slice().sort((a, b) => a.order - b.order).map(async (page, index) => ({
    id: `page-${index}`,
    order: page.order,
    name: page.name,
    imageUrl: page.thumbnailStorageKey ? await getSignedDownloadUrl(page.thumbnailStorageKey, `${page.name || 'stage-plot'}.png`).catch(() => null) : null,
  })));
  const updated = await prisma.stagePlotShare.update({ where: { id: share.id }, data: { lastViewedAt: new Date(), viewCount: { increment: 1 } } });
  res.json({
    stagePlot: {
      name: snapshot.name,
      event: snapshot.event,
      pages,
      channels: snapshot.channels || [],
      backlineItems: snapshot.backlineItems || [],
      riderNotes: snapshot.riderNotes || {},
      updatedAt: revision?.contentUpdatedAt || stagePlotContentUpdatedAt(share.stagePlot),
    },
    share: { expiresAt: updated.expiresAt, viewCount: updated.viewCount, revision: revision ? revisionSummary(revision) : null },
  });
}));

export default router;
