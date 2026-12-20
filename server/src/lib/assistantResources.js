// The Assistant's tools for the Resources section: venues, set lists, run of show and stage plot templates, offerings
// and email templates.
//
// One rule decides what needs a click. Adding a NEW venue, set list or run of show template saves straight away: it
// touches nothing that already exists and can be deleted. Changing or deleting something, and anything with a price,
// is proposed and only happens when the user confirms.
import { randomUUID } from 'node:crypto';
import { prisma } from './prisma.js';
import { createWithPreservedId } from './idPreservingCreate.js';
import { AssistantDocumentError } from './assistantDocuments.js';

const MAX_SONGS = 80;
const MAX_VENUES_PER_CALL = 10;
export const MAX_AUTO_RECORDS = 15; // per question, so one request cannot flood a library
const SCHEDULE_TYPES = ['load_in', 'setup', 'soundcheck', 'doors', 'ceremony', 'cocktail_hour', 'dinner', 'set', 'break', 'load_out', 'other'];
const VENUE_FIELDS = ['name', 'address1', 'address2', 'city', 'state', 'zip', 'contactName', 'contactPhone', 'contactEmail', 'loadInInfo', 'locationNote'];

const str = (description) => ({ type: 'string', ...(description ? { description } : {}) });
const obj = (properties, required = []) => ({ type: 'object', properties, ...(required.length ? { required } : {}) });
const arr = (items) => ({ type: 'array', items });
const songSchema = obj({ title: str(), artist: str(), note: str('Short cue, e.g. "hora" or "first dance".') }, ['title']);
const lineSchema = obj({ type: { type: 'string', enum: SCHEDULE_TYPES }, time: str('24-hour HH:MM'), name: str(), details: str() }, ['name']);
const venueSchema = obj({ ...Object.fromEntries(VENUE_FIELDS.map((field) => [field, str()])), website: str(), capacity: str(), sourceUrl: str('Page the details came from.') }, ['name']);
const kindSchema = { type: 'string', enum: ['set_list', 'run_of_show', 'stage_plot', 'email_template', 'venue', 'offering'] };

const read = [
  { name: 'find_library', description: 'List saved set lists, run of show templates, stage plot templates or email templates, optionally filtered by name.', input_schema: obj({ kind: { type: 'string', enum: ['set_list', 'run_of_show', 'stage_plot', 'email_template'] }, query: str() }, ['kind']) },
  { name: 'get_library_item', description: 'Read one saved record in full, including every song or schedule line, before changing it.', input_schema: obj({ kind: kindSchema, id: str() }, ['kind', 'id']) },
];
const autoWrite = [
  { name: 'add_venues', description: 'Save new venues to the venue list immediately. Use when the user asks to add venues; search the web first for address, phone, email, website, capacity and load-in details, and leave out anything you could not confirm.', input_schema: obj({ venues: arr(venueSchema) }, ['venues']) },
  { name: 'create_set_list', description: 'Save a new set list to the library immediately. Include every song requested, with artist.', input_schema: obj({ name: str(), description: str(), songs: arr(songSchema) }, ['name', 'songs']) },
  { name: 'create_run_of_show_template', description: 'Save a new run of show template to the library immediately.', input_schema: obj({ name: str(), description: str(), items: arr(lineSchema) }, ['name', 'items']) },
];
const proposals = [
  { name: 'propose_update_set_list', description: 'Propose changing a set list: rename it, add songs, remove songs by title, or replace every song (which also sets their order).', input_schema: obj({ id: str(), name: str(), description: str(), addSongs: arr(songSchema), removeTitles: arr(str()), replaceSongs: arr(songSchema) }, ['id']) },
  { name: 'propose_add_song_links', description: 'Ask the user whether to add song links and sheet music to a set list. Call this after creating a set list, or when asked for links. Search the web first. videoUrl (a YouTube or other recording) and sheetUrl (sheet music or a chord chart from a legitimate publisher or library, never a pirated copy) must be copied exactly from search results; leave one out when you did not find it. Songs without one get a search page link automatically.', input_schema: obj({ id: str('The set list.'), links: arr(obj({ title: str('Song title as saved on the set list.'), videoUrl: str(), sheetUrl: str() }, ['title'])) }, ['id', 'links']) },
  { name: 'propose_update_venue', description: 'Propose changing details of a saved venue.', input_schema: obj({ id: str(), ...Object.fromEntries(VENUE_FIELDS.map((field) => [field, str()])) }, ['id']) },
  { name: 'propose_update_run_of_show_template', description: 'Propose renaming a run of show template or replacing its lines.', input_schema: obj({ id: str(), name: str(), items: arr(lineSchema) }, ['id']) },
  { name: 'propose_save_offering', description: 'Propose a new offering, or a change to one (give its id). type is general (flat price in amount) or perUnit (unitCount and ratePerUnit). Ask for the price if it was not given.', input_schema: obj({ id: str(), name: str(), details: str(), type: { type: 'string', enum: ['general', 'perUnit'] }, amount: str(), unitCount: str(), ratePerUnit: str(), category: str() }) },
  { name: 'propose_save_email_template', description: 'Propose a new email template, or a change to one (give its id).', input_schema: obj({ id: str(), name: str(), subject: str(), body: str() }) },
  { name: 'propose_rename_stage_plot_template', description: 'Propose renaming a stage plot template.', input_schema: obj({ id: str(), name: str() }, ['id', 'name']) },
  { name: 'propose_delete_resource', description: 'Propose permanently deleting one saved venue, set list, run of show template, stage plot template, offering or email template.', input_schema: obj({ kind: kindSchema, id: str() }, ['kind', 'id']) },
];

export const assistantResourceTools = [...read, ...autoWrite, ...proposals];
export const assistantResourceProposalNames = proposals.map((tool) => tool.name);
export const assistantResourceToolNames = new Set(assistantResourceTools.map((tool) => tool.name));
export const assistantAutoWriteNames = new Set(autoWrite.map((tool) => tool.name));

// Which permission each kind of record needs to change, and to look at.
const KINDS = {
  set_list: { label: 'set list', model: 'setListLibraryItem', manage: 'manageEvents', view: 'viewEvents', vertical: 'band_orchestra' },
  run_of_show: { label: 'run of show template', model: 'runOfShowLibraryItem', manage: 'manageEvents', view: 'viewEvents', vertical: 'band_orchestra' },
  stage_plot: { label: 'stage plot template', model: 'stagePlotLibraryItem', manage: 'manageEvents', view: 'viewEvents', vertical: 'band_orchestra' },
  venue: { label: 'venue', model: 'venue', manage: 'manageVenues', view: 'viewVenues' },
  offering: { label: 'offering', model: 'offering', manage: 'manageOfferings', view: 'viewOfferings' },
  email_template: { label: 'email template', manage: 'manageEmailTemplates', view: 'manageEmailTemplates' },
};
const kindOfTool = {
  add_venues: 'venue', create_set_list: 'set_list', propose_add_song_links: 'set_list', create_run_of_show_template: 'run_of_show', propose_update_set_list: 'set_list', propose_update_venue: 'venue',
  propose_update_run_of_show_template: 'run_of_show', propose_save_offering: 'offering', propose_save_email_template: 'email_template', propose_rename_stage_plot_template: 'stage_plot',
};

export function mayUseKind(kindName, action, { permissions = {}, verticals }) {
  const kind = KINDS[kindName];
  if (!kind) return false;
  if (kind.vertical && verticals && !verticals.includes(kind.vertical)) return false;
  return permissions[kind[action]] === true || permissions[kind.manage] === true;
}

// The tools this person is offered. Per-record checks happen again when a tool runs.
export function mayUseResourceTool(name, context) {
  if (kindOfTool[name]) return mayUseKind(kindOfTool[name], 'manage', context);
  const action = name === 'propose_delete_resource' ? 'manage' : 'view';
  return Object.keys(KINDS).some((kind) => mayUseKind(kind, action, context));
}

const clean = (value, max) => String(value ?? '').trim().slice(0, max);
const need = (condition, message) => { if (!condition) throw new AssistantDocumentError(message); };

export function songItems(songs) {
  return (Array.isArray(songs) ? songs : []).slice(0, MAX_SONGS)
    .map((song) => ({ id: randomUUID(), songTitle: clean(song?.title, 500), description: [clean(song?.artist, 200), clean(song?.note, 300)].filter(Boolean).join(' · '), link: '' }))
    .filter((item) => item.songTitle);
}
const scheduleItems = (items) => (Array.isArray(items) ? items : []).slice(0, 60)
  .map((item) => ({ id: randomUUID(), type: SCHEDULE_TYPES.includes(item?.type) ? item.type : 'other', time: /^([01]\d|2[0-3]):[0-5]\d$/.test(item?.time) ? item.time : '', name: clean(item?.name, 200), details: clean(item?.details, 1000) }))
  .filter((item) => item.name);
const songSearch = (items) => items.flatMap((item) => [item.songTitle, item.description]).filter(Boolean).join(' ') || null;
const lineSearch = (items) => items.flatMap((item) => [item.name, item.details]).filter(Boolean).join(' ') || null;
const webUrl = (value) => (/^https?:\/\/\S+$/i.test(clean(value, 500)) ? clean(value, 500) : '');

function venueData(input) {
  const data = {};
  for (const field of VENUE_FIELDS) {
    if (input?.[field] === undefined) continue;
    data[field] = clean(input[field], field === 'loadInInfo' || field === 'locationNote' ? 5000 : 250) || null;
  }
  if (data.contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.contactEmail)) data.contactEmail = null;
  return data;
}

const record = (db, accountId, userId, type, description, targetId = null) => db.assistantAction.create({ data: { accountId, userId, type, description, targetType: null, targetId } });

// ---- Run straight away ----

async function addVenues(accountId, userId, input, db) {
  const added = [];
  const skipped = [];
  for (const venue of (Array.isArray(input?.venues) ? input.venues : []).slice(0, MAX_VENUES_PER_CALL)) {
    const data = venueData(venue);
    if (!data.name) continue;
    // eslint-disable-next-line no-await-in-loop
    const existing = await db.venue.findFirst({ where: { accountId, name: { equals: data.name, mode: 'insensitive' }, ...(data.city ? { city: { equals: data.city, mode: 'insensitive' } } : {}) }, select: { id: true } });
    if (existing) { skipped.push(`${data.name} (already saved)`); continue; }
    const extras = [venue.capacity && `Capacity: ${clean(venue.capacity, 100)}`, webUrl(venue.website) && `Website: ${webUrl(venue.website)}`, webUrl(venue.sourceUrl) && `Source: ${webUrl(venue.sourceUrl)}`, webUrl(venue.sourceUrl) ? 'Added by the Assistant from a web search. Check the details before relying on them.' : 'Added by the Assistant.'];
    const id = randomUUID();
    // eslint-disable-next-line no-await-in-loop
    await createWithPreservedId(db.venue, { id, accountId, ...data, locationNote: [data.locationNote, ...extras].filter(Boolean).join('\n') }, accountId);
    // eslint-disable-next-line no-await-in-loop
    await record(db, accountId, userId, 'add_venue', `Added venue "${data.name}"`, id);
    added.push({ id, name: data.name });
  }
  return { added, skipped };
}

async function createLibrary(db, accountId, userId, { model, type, label, name, description, items, searchText }) {
  need(name, `The ${label} needs a name.`);
  need(items.length, `The ${label} needs at least one line.`);
  const id = randomUUID();
  await createWithPreservedId(db[model], { id, accountId, name, description: description || null, items, searchText, eventIds: [] }, accountId);
  await record(db, accountId, userId, type, `Created ${label} "${name}" (${items.length} lines)`, id);
  return { created: { id, name, count: items.length } };
}

export async function runResourceWrite(name, input, { accountId, userId }, db = prisma) {
  if (name === 'add_venues') return addVenues(accountId, userId, input, db);
  if (name === 'create_set_list') {
    const items = songItems(input?.songs);
    return createLibrary(db, accountId, userId, { model: 'setListLibraryItem', type: 'create_set_list', label: 'set list', name: clean(input?.name, 200), description: clean(input?.description, 5000), items, searchText: songSearch(items) });
  }
  if (name === 'create_run_of_show_template') {
    const items = scheduleItems(input?.items);
    return createLibrary(db, accountId, userId, { model: 'runOfShowLibraryItem', type: 'create_run_of_show', label: 'run of show template', name: clean(input?.name, 200), description: clean(input?.description, 5000), items, searchText: lineSearch(items) });
  }
  return { error: 'Unknown action.' };
}

// ---- Reading ----

const templatesOf = async (db, accountId) => (await db.accountData.findUnique({ where: { accountId }, select: { data: true } }))?.data?.emailTemplates || [];

async function loadOne(db, accountId, kindName, id) {
  if (kindName === 'email_template') return (await templatesOf(db, accountId)).find((template) => template.id === id) || null;
  return db[KINDS[kindName].model].findFirst({ where: { id: String(id || ''), accountId } });
}

export async function runResourceRead(name, input, context, db = prisma) {
  const { accountId } = context;
  const kindName = input?.kind;
  if (!mayUseKind(kindName, 'view', context)) return { error: 'This account or your permissions do not include that.' };
  if (name === 'get_library_item') {
    if (kindName === 'stage_plot') return (await db.stagePlotLibraryItem.findFirst({ where: { id: String(input.id || ''), accountId }, select: { id: true, name: true, channels: true, backlineItems: true } })) || { error: 'Not found.' };
    return (await loadOne(db, accountId, kindName, input.id)) || { error: 'Not found.' };
  }
  const query = clean(input?.query, 100);
  if (kindName === 'email_template') return (await templatesOf(db, accountId)).filter((t) => !query || `${t.name} ${t.subject}`.toLowerCase().includes(query.toLowerCase())).map((t) => ({ id: t.id, name: t.name, subject: t.subject }));
  const rows = await db[KINDS[kindName].model].findMany({
    where: { accountId, ...(query ? { name: { contains: query, mode: 'insensitive' } } : {}) },
    orderBy: { updatedAt: 'desc' }, take: 40,
  });
  return rows.map((row) => ({ id: row.id, name: row.name, ...(Array.isArray(row.items) ? { lines: row.items.length } : {}) }));
}

// ---- Song links ----

const searchUrl = (base, words) => `${base}${encodeURIComponent(words)}`;

// A link is only treated as the song's own page if a web search actually returned it, so nothing made up is saved.
// Every other song gets a search page, labelled as one.
function songLinks(setList, links, foundUrls = new Set()) {
  const key = (value) => clean(value, 500).toLowerCase();
  const found = new Map((Array.isArray(links) ? links : []).map((link) => [key(link?.title), link]));
  const real = (url) => (foundUrls.has(url) && webUrl(url) === url ? url : '');
  return (setList.items || []).filter((item) => item.songTitle && (!item.link || !item.sheetLink)).map((item) => {
    const match = found.get(key(item.songTitle));
    const words = [item.songTitle, String(item.description || '').split(' · ')[0]].filter(Boolean).join(' ');
    const video = real(match?.videoUrl);
    const sheet = real(match?.sheetUrl);
    return {
      itemId: item.id,
      title: item.songTitle,
      ...(item.link ? {} : { videoUrl: video || searchUrl('https://www.youtube.com/results?search_query=', words), videoFound: Boolean(video) }),
      ...(item.sheetLink ? {} : { sheetUrl: sheet || searchUrl('https://www.google.com/search?q=', `${words} sheet music`), sheetFound: Boolean(sheet) }),
    };
  });
}

// ---- Proposals: described now, applied only on confirmation ----

export async function buildResourceProposal(accountId, name, input, context, db = prisma) {
  const type = name.replace(/^propose_/, '');
  const kindName = name === 'propose_delete_resource' ? input?.kind : kindOfTool[name];
  need(mayUseKind(kindName, 'manage', context), 'Your account permissions do not allow that action.');
  const { label } = KINDS[kindName];
  const current = input?.id ? await loadOne(db, accountId, kindName, input.id) : null;
  if (input?.id) need(current, `That ${label} was not found.`);
  const fields = { ...input, kind: kindName, expectedUpdatedAt: current?.updatedAt?.toISOString?.() || null };
  let description;
  if (name === 'propose_delete_resource') {
    need(current, `Choose which ${label} to delete.`);
    description = `Permanently delete the ${label} "${current.name}". This cannot be undone.`;
  } else if (name === 'propose_add_song_links') {
    need(current, 'Choose which set list to add links to.');
    const songs = songLinks(current, input.links, context.foundUrls);
    need(songs.length, 'Every song on that set list already has both links.');
    const direct = songs.reduce((count, song) => count + Number(Boolean(song.videoFound)) + Number(Boolean(song.sheetFound)), 0);
    return {
      type: 'resource_add_song_links',
      description: `Add links to ${songs.length} ${songs.length === 1 ? 'song' : 'songs'} on "${current.name}"? ${direct ? `${direct} found directly; the rest open a search page.` : 'No direct pages were found, so these open a search page.'} Links you already have are kept.`,
      // Only empty fields are filled in, so later edits to the list do not matter.
      fields: { id: current.id, kind: kindName, songs, expectedUpdatedAt: null },
    };
  } else if (name === 'propose_update_set_list') {
    need(current, 'Choose which set list to change.');
    const changes = [
      input.name && `rename to "${clean(input.name, 200)}"`,
      input.replaceSongs?.length && `replace all songs with ${input.replaceSongs.length}: ${input.replaceSongs.slice(0, 8).map((s) => s.title).join(', ')}${input.replaceSongs.length > 8 ? '…' : ''}`,
      input.addSongs?.length && `add ${input.addSongs.map((s) => s.title).join(', ')}`,
      input.removeTitles?.length && `remove ${input.removeTitles.join(', ')}`,
      input.description !== undefined && 'update the description',
    ].filter(Boolean);
    need(changes.length, 'Say what to change on the set list.');
    description = `Set list "${current.name}": ${changes.join('; ')}`;
  } else if (name === 'propose_update_venue') {
    need(current, 'Choose which venue to change.');
    const data = venueData(input);
    need(Object.keys(data).length, 'Say what to change on the venue.');
    description = `Venue "${current.name}": ${Object.entries(data).map(([key, value]) => `${key} → ${value || '(empty)'}`).join(', ')}`;
  } else if (name === 'propose_update_run_of_show_template') {
    need(current && (input.name || input.items?.length), 'Say what to change on the template.');
    description = `Run of show "${current.name}": ${[input.name && `rename to "${input.name}"`, input.items?.length && `replace with ${input.items.length} lines`].filter(Boolean).join('; ')}`;
  } else if (name === 'propose_rename_stage_plot_template') {
    need(current && clean(input.name, 200), 'Give the new name.');
    description = `Rename stage plot "${current.name}" to "${clean(input.name, 200)}"`;
  } else if (name === 'propose_save_offering') {
    need(current || (clean(input.name, 200) && input.type), 'A new offering needs a name and a type.');
    const price = input.amount ? `$${input.amount}` : input.ratePerUnit ? `${input.unitCount || '?'} × $${input.ratePerUnit}` : '';
    description = `${current ? `Change offering "${current.name}"` : `New offering "${clean(input.name, 200)}"`}${input.name && current ? `, name → ${input.name}` : ''}${price ? `, price ${price}` : ''}${input.details ? `: ${clean(input.details, 200)}` : ''}`;
  } else if (name === 'propose_save_email_template') {
    need(current || (clean(input.name, 200) && clean(input.subject, 300) && clean(input.body, 10000)), 'A new template needs a name, a subject and a body.');
    description = `${current ? `Change email template "${current.name}"` : `New email template "${clean(input.name, 200)}"`}${input.subject ? `\nSubject: ${clean(input.subject, 300)}` : ''}${input.body ? `\n\n${clean(input.body, 1500)}` : ''}`;
  }
  return { type: `resource_${type}`, description, fields };
}

async function applyDelete(accountId, fields, db) {
  const kind = KINDS[fields.kind];
  if (fields.kind === 'email_template') return writeTemplates(db, accountId, (list) => list.filter((t) => t.id !== fields.id));
  await db[kind.model].deleteMany({ where: { id: fields.id, accountId } });
  return { id: fields.id };
}

// Templates live in one JSON record with a version number that the settings screen also checks.
async function writeTemplates(db, accountId, change) {
  const row = await db.accountData.findUnique({ where: { accountId } });
  need(row, 'Open Email Templates once before the Assistant changes them.');
  const data = { ...row.data, emailTemplates: change(row.data?.emailTemplates || []) };
  const { count } = await db.accountData.updateMany({ where: { accountId, version: row.version }, data: { data, version: { increment: 1 } } });
  need(count === 1, 'The templates changed while this was saving. Ask again.');
  return { id: null };
}

export async function applyResourceAction(accountId, type, fields, db = prisma) {
  const current = fields.id ? await loadOne(db, accountId, fields.kind, fields.id) : null;
  if (fields.id) need(current, `That ${KINDS[fields.kind].label} no longer exists.`);
  if (fields.expectedUpdatedAt) need(current.updatedAt.toISOString() === fields.expectedUpdatedAt, 'It changed after the Assistant prepared this. Ask again.');

  if (type === 'resource_delete_resource') return applyDelete(accountId, fields, db);
  if (type === 'resource_add_song_links') {
    const adding = new Map((fields.songs || []).map((song) => [song.itemId, song]));
    const items = (current.items || []).map((item) => {
      const song = adding.get(item.id);
      if (!song) return item;
      return { ...item, ...(!item.link && song.videoUrl ? { link: song.videoUrl } : {}), ...(!item.sheetLink && song.sheetUrl ? { sheetLink: song.sheetUrl } : {}) };
    });
    await db.setListLibraryItem.update({ where: { id: current.id }, data: { items } });
  } else if (type === 'resource_update_set_list') {
    const removed = new Set((fields.removeTitles || []).map((title) => clean(title, 500).toLowerCase()));
    const kept = fields.replaceSongs?.length ? songItems(fields.replaceSongs) : (current.items || []).filter((item) => !removed.has(String(item.songTitle).toLowerCase()));
    const items = [...kept, ...songItems(fields.addSongs)].slice(0, MAX_SONGS);
    await db.setListLibraryItem.update({ where: { id: current.id }, data: { ...(clean(fields.name, 200) ? { name: clean(fields.name, 200) } : {}), ...(fields.description !== undefined ? { description: clean(fields.description, 5000) || null } : {}), items, searchText: songSearch(items) } });
  } else if (type === 'resource_update_venue') {
    const data = venueData(fields);
    if (data.name === null) delete data.name;
    await db.venue.update({ where: { id: current.id }, data });
  } else if (type === 'resource_update_run_of_show_template') {
    const items = fields.items?.length ? scheduleItems(fields.items) : null;
    await db.runOfShowLibraryItem.update({ where: { id: current.id }, data: { ...(clean(fields.name, 200) ? { name: clean(fields.name, 200) } : {}), ...(items ? { items, searchText: lineSearch(items) } : {}) } });
  } else if (type === 'resource_rename_stage_plot_template') {
    await db.stagePlotLibraryItem.update({ where: { id: current.id }, data: { name: clean(fields.name, 200) } });
  } else if (type === 'resource_save_offering') {
    const data = {};
    for (const [field, max] of [['name', 200], ['details', 5000], ['type', 20], ['amount', 30], ['unitCount', 30], ['ratePerUnit', 30], ['category', 100]]) {
      if (fields[field] !== undefined && clean(fields[field], max)) data[field] = clean(fields[field], max);
    }
    need(!data.type || ['general', 'perUnit'].includes(data.type), 'Offering type must be flat or per unit.');
    for (const field of ['amount', 'unitCount', 'ratePerUnit']) need(!data[field] || Number(data[field]) >= 0, 'Prices and counts must be numbers.');
    if (current) {
      need(current.type !== 'package' || !data.type, 'Change a package from the Offerings page.');
      await db.offering.update({ where: { id: current.id }, data });
    } else await createWithPreservedId(db.offering, { id: randomUUID(), accountId, lineItems: [], ...data }, accountId);
  } else if (type === 'resource_save_email_template') {
    const patch = Object.fromEntries(['name', 'subject', 'body'].filter((key) => clean(fields[key], 10000)).map((key) => [key, clean(fields[key], 10000)]));
    await writeTemplates(db, accountId, (list) => (fields.id ? list.map((t) => (t.id === fields.id ? { ...t, ...patch } : t)) : [...list, { id: `tmpl-${randomUUID()}`, ...patch }]));
  } else need(false, 'Unknown action type.');
  return { id: fields.id || null };
}

// The permission a confirmed action needs, from the stored proposal.
export const resourcePermission = (fields) => KINDS[fields?.kind]?.manage;
export const RESOURCE_ACTION_TYPES = ['delete_resource', 'add_song_links', 'update_set_list', 'update_venue', 'update_run_of_show_template', 'rename_stage_plot_template', 'save_offering', 'save_email_template'].map((type) => `resource_${type}`);
