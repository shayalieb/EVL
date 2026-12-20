// The prompts for each AI feature, and the checks on what comes back. Nothing here saves or sends anything.
import { askJson, object, string, list } from './ai.js';

const clip = (value, length) => String(value ?? '').slice(0, length);
const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
const isTime = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
export const RUN_OF_SHOW_TYPE_VALUES = ['load_in', 'setup', 'soundcheck', 'doors', 'ceremony', 'cocktail_hour', 'dinner', 'set', 'break', 'load_out', 'other'];

const INQUIRY_FIELDS = ['clientFirstName', 'clientLastName', 'email', 'phone', 'eventName', 'eventType', 'eventDate', 'guestCount', 'brideName', 'groomName', 'venueName', 'venueAddress', 'venueCity', 'venueState', 'notes'];

export async function readInquiry({ text, eventTypes = [], today }, ask = askJson) {
  const answer = await ask({
    task: `Pull the booking details out of this inquiry. Today is ${today}. Leave a field empty if the text does not say. eventDate is YYYY-MM-DD; if no year is given use the next such date. notes holds requests and anything else worth keeping, briefly. ${eventTypes.length ? `For eventType use one of: ${eventTypes.join(', ')}, or leave empty.` : ''}`,
    system: 'You read inquiries sent to an events and entertainment business.',
    data: clip(text, 12000),
    schema: object(Object.fromEntries(INQUIRY_FIELDS.map((field) => [field, string()]))),
  });
  const fields = Object.fromEntries(INQUIRY_FIELDS.map((field) => [field, clip(answer[field], field === 'notes' ? 2000 : 200).trim()]));
  if (!isDate(fields.eventDate)) fields.eventDate = '';
  if (fields.eventType && eventTypes.length && !eventTypes.includes(fields.eventType)) fields.eventType = '';
  return fields;
}

export async function draftReply({ facts, thread, instruction, businessName }, ask = askJson) {
  const answer = await ask({
    task: `Write an email reply to the client on behalf of ${businessName || 'the business'}. ${instruction ? `The person sending it asks: ${clip(instruction, 1000)}` : 'Answer what the client last asked, or follow up politely if nothing is outstanding.'} Use only facts given. Where something is unknown, say you will confirm it. Do not promise prices, dates or availability that are not in the facts. Plain text, short paragraphs, sign off with the business name.`,
    system: 'You draft client email for an events business. A person reads and edits every draft before it is sent.',
    data: `Facts:\n${facts}\n\nConversation, oldest first:\n${thread || '(none yet)'}`,
    schema: object({ subject: string(), body: string() }),
    maxTokens: 6000,
    effort: 'medium',
  });
  return { subject: clip(answer.subject, 300).trim(), body: clip(answer.body, 6000).trim() };
}

export async function buildSetLists({ songs, eventDetails, requests, doNotPlay, sets, minutes }, ask = askJson) {
  const catalog = songs.map((song, index) => `${index + 1}. ${song.songTitle}${song.description ? ` (${clip(song.description, 80)})` : ''}`).join('\n');
  const answer = await ask({
    task: `Build ${sets} set${sets === 1 ? '' : 's'} of about ${minutes} minutes each (allow about 4 minutes a song) from the numbered song library. Choose only by number, never repeat a song, never include anything on the do-not-play list, include client requests that are in the library, and order each set so the energy builds. In note, say briefly what you did and name any requested song that is not in the library.`,
    system: 'You are a bandleader planning a live show.',
    data: `Event: ${eventDetails}\nClient requests: ${clip(requests, 4000) || '(none)'}\nDo not play: ${clip(doNotPlay, 2000) || '(none)'}\n\nSong library:\n${catalog}`,
    schema: object({ sets: list(object({ name: string(), songNumbers: list({ type: 'integer' }) })), note: string() }),
    maxTokens: 8000,
    effort: 'medium',
  });
  const used = new Set();
  return {
    note: clip(answer.note, 1000),
    sets: (answer.sets || []).slice(0, sets).map((set, index) => ({
      name: clip(set.name, 80).trim() || `Set ${index + 1}`,
      songs: (set.songNumbers || []).filter((n) => songs[n - 1] && !used.has(n) && used.add(n)).map((n) => songs[n - 1]),
    })).filter((set) => set.songs.length),
  };
}

export async function buildRunOfShow({ eventDetails, instruction }, ask = askJson) {
  const answer = await ask({
    task: `Draft a run of show for this event, in time order. time is 24-hour HH:MM. Work from the times given; where they are missing, use typical spacing and say so in details. ${instruction ? `The planner asks: ${clip(instruction, 1000)}` : ''}`,
    system: 'You are an experienced event producer.',
    data: clip(eventDetails, 8000),
    schema: object({ items: list(object({ type: { type: 'string', enum: RUN_OF_SHOW_TYPE_VALUES }, time: string(), name: string(), details: string() })) }),
    maxTokens: 6000,
    effort: 'medium',
  });
  return (answer.items || []).slice(0, 60).map((item) => ({
    type: RUN_OF_SHOW_TYPE_VALUES.includes(item.type) ? item.type : 'other',
    time: isTime(item.time) ? item.time : '',
    name: clip(item.name, 200),
    details: clip(item.details, 1000),
  }));
}

export async function reviewSettlement({ figures, context }, ask = askJson) {
  const answer = await ask({
    task: 'Check this gig settlement before it is closed. List only concrete problems worth a person checking: likely missing expenses given the event, totals that disagree, unpaid or unusual amounts, notes that mention money not reflected in the figures. Do not repeat the warnings already listed. An empty list is a good answer.',
    system: 'You are a careful bookkeeper for a band and events business. All amounts are in dollars.',
    data: `Settlement:\n${JSON.stringify(figures)}\n\nEvent context:\n${clip(context, 4000)}`,
    schema: object({ findings: list(object({ severity: { type: 'string', enum: ['check', 'problem'] }, text: string() })) }),
    maxTokens: 6000,
    effort: 'medium',
  });
  return (answer.findings || []).slice(0, 10).map((item) => ({ severity: item.severity === 'problem' ? 'problem' : 'check', text: clip(item.text, 500) }));
}

export const CLIENT_INTENTS = ['approval', 'change_request', 'question', 'cancellation', 'other'];

export async function classifyClientReply({ text }, ask = askJson) {
  const answer = await ask({
    task: 'Say what this email from a client is mainly doing, and summarise it in one short sentence. approval = they accept or confirm something; change_request = they want something changed; question = they need an answer; cancellation = they are cancelling or may cancel; other = anything else.',
    system: 'You sort client email for an events business.',
    data: clip(text, 8000),
    schema: object({ intent: { type: 'string', enum: CLIENT_INTENTS }, summary: string() }),
    maxTokens: 2000,
  });
  return { intent: CLIENT_INTENTS.includes(answer.intent) ? answer.intent : 'other', summary: clip(answer.summary, 240).trim() };
}

export async function summarizeBriefing({ items }, ask = askJson) {
  const answer = await ask({
    task: 'In at most three short sentences, say what to deal with first today and why. Refer only to the items listed.',
    system: 'You are the operations assistant of an events business.',
    data: items.map((item) => `- ${item.title}: ${item.detail}`).join('\n'),
    schema: object({ summary: string() }),
    maxTokens: 2000,
  });
  return clip(answer.summary, 700).trim();
}
