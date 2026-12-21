// The production-list assistant: reads what is already on the list, the backline and the plot, then (1) proposes rows a
// sound engineer would obviously add (an 8 piece kit needs its 8 mics), (2) proposes filling the spec details of rows
// that are missing them (mic or DI, stand, connection, 48V), and (3) asks the few questions it can't answer itself.
// Nothing here saves anything. Every suggestion is re-checked against the live list before it is applied, and a
// detail the person already typed is never overwritten.
import { askJson, object, string, list } from './ai.js';

const clip = (value, length) => String(value ?? '').slice(0, length).trim();
export const INPUT_TYPES = ['mic', 'di', 'line', 'playback', 'wireless'];
export const STAND_TYPES = ['straight', 'boom', 'short-boom', 'clip', 'none'];
export const CONNECTION_TYPES = ['xlr', 'trs', 'ts', 'usb', 'ethernet'];
const TEXT_FIELDS = ['preferredDevice', 'monitorMix', 'powerDetails'];
const MAX_SUGGESTIONS = 40;
const MAX_QUESTIONS = 4;

const SCHEMA = object({
  summary: string('One or two plain sentences: what you noticed about this list.'),
  suggestions: list(object({
    action: string('"add" for a new input row, or "fill" to complete an existing row.'),
    channelNumber: string('For "fill": the number of the existing channel. Empty for "add".'),
    source: string('For "add": the new row\'s name, such as "Kick In" or "Snare Top". Empty for "fill".'),
    inputType: string('One of mic, di, line, playback, wireless, or empty.'),
    preferredDevice: string('A common model, such as "Shure SM57" or "Radial JDI". Empty if unsure.'),
    standType: string('One of straight, boom, short-boom, clip, none, or empty.'),
    connectionType: string('One of xlr, trs, ts, usb, ethernet, or empty.'),
    phantomPower: string('"yes" only if the device needs 48V (condensers, active DIs), else empty.'),
    powerNeeded: string('"yes" only if the position needs AC power, else empty.'),
    monitorMix: string('A monitor mix such as "Mix 1 wedge", only if the list already shows one. Else empty.'),
    powerDetails: string('Power detail such as "Two outlets at keys". Empty if unsure.'),
    reason: string('One short sentence: why, in plain words.'),
  })),
  questions: list(object({
    question: string('A short, plain question for the artist.'),
    why: string('What it changes on the list.'),
    options: list(string(), 'Two to five short answers to pick from.'),
  })),
});

const SYSTEM = 'You are a veteran live-sound production manager helping an artist complete the input list on their technical rider. You know standard industry practice and common gear. You are practical and brief.';

function taskText() {
  return `Review this rider's input list, backline and stage plot items and help complete it.

1. ADD rows a professional would obviously need for instruments already on the list or plot. Example: an 8 piece drum kit needs kick in, kick out, snare top, snare bottom, hi-hat, rack tom 1, rack tom 2, floor tom and two overheads. A bass needs a DI or amp mic. Keys need a stereo DI pair. Never add what is already there, and never invent instruments nobody mentioned.
2. FILL the missing details of existing rows (mic or DI, a common model, stand, connection, 48V for condensers). Use "fill" with that row's channelNumber. Only fill what is empty. Never contradict something already entered.
3. ASK at most ${MAX_QUESTIONS} short questions, only where the answer changes the list and cannot be worked out from it (for example "Does the bass player use an amp mic, a DI, or both?", "Wedges or in-ears?", "How many vocalists sing?"). Offer two to five options. Do not ask anything the data or earlier answers already settle.
Use earlier answers. Prefer fewer, high-value suggestions over many guesses. Leave a field empty when you are not sure. Use these values only: inputType = mic, di, line, playback or wireless; standType = straight, boom, short-boom, clip or none; connectionType = xlr, trs, ts, usb or ethernet.`;
}

const describeChannel = (c) => ({
  channel: c.channelNumber, source: c.source, musician: c.musicianName || '', inputType: c.inputType || '', device: c.preferredDevice || '', stand: c.standType || '', connection: c.connectionType || '',
  phantom48V: !!c.phantomPower, acPower: !!c.powerNeeded, monitorMix: c.monitorMix || '',
});

export function reviewData({ channels = [], backlineItems = [], elements = [], answers = [] }) {
  return JSON.stringify({
    inputList: channels.map(describeChannel),
    backline: backlineItems.map((b) => ({ item: b.item, quantity: b.quantity, providedBy: b.providedBy || '' })),
    plotItems: elements.slice(0, 200),
    answersSoFar: answers.slice(0, 12).map((a) => ({ question: clip(a.question, 300), answer: clip(a.answer, 300) })),
  });
}

const yes = (value) => /^y/i.test(String(value || ''));
const oneOf = (value, allowed) => (allowed.includes(String(value || '').trim().toLowerCase()) ? String(value).trim().toLowerCase() : '');

// Turns raw model output (or a client-echoed list) into a list that is safe to show and apply, checked against the
// channels as they are right now: "fill" only touches empty details of a real row, "add" never repeats an existing source.
export function cleanSuggestions(raw, channels) {
  const byNumber = new Map(channels.map((c) => [String(c.channelNumber), c]));
  const sources = new Set(channels.map((c) => c.source.trim().toLowerCase()));
  const out = [];
  for (const item of (Array.isArray(raw) ? raw : []).slice(0, MAX_SUGGESTIONS * 2)) {
    const details = {
      inputType: oneOf(item?.inputType, INPUT_TYPES), standType: oneOf(item?.standType, STAND_TYPES), connectionType: oneOf(item?.connectionType, CONNECTION_TYPES),
      ...Object.fromEntries(TEXT_FIELDS.map((key) => [key, clip(item?.[key], 120)])),
      phantomPower: yes(item?.phantomPower), powerNeeded: yes(item?.powerNeeded),
    };
    const reason = clip(item?.reason, 240);
    if (item?.action === 'add') {
      const source = clip(item.source, 100);
      if (!source || sources.has(source.toLowerCase())) continue;
      sources.add(source.toLowerCase());
      out.push({ action: 'add', source, ...details, reason });
    } else if (item?.action === 'fill') {
      const channel = byNumber.get(String(item.channelNumber ?? '').trim());
      if (!channel) continue;
      const fill = {};
      for (const key of ['inputType', 'standType', 'connectionType', ...TEXT_FIELDS]) if (details[key] && !channel[key]) fill[key] = details[key];
      if (details.phantomPower && !channel.phantomPower) fill.phantomPower = true;
      if (details.powerNeeded && !channel.powerNeeded) fill.powerNeeded = true;
      if (!Object.keys(fill).length) continue;
      out.push({ action: 'fill', channelNumber: channel.channelNumber, channelId: channel.id, source: channel.source, ...fill, reason });
    }
    if (out.length >= MAX_SUGGESTIONS) break;
  }
  return out.map((s, i) => ({ id: `s${i}`, ...s }));
}

export async function reviewProductionList({ channels, backlineItems, elements, answers }, ask = askJson) {
  const answer = await ask({ task: taskText(), system: SYSTEM, data: reviewData({ channels, backlineItems, elements, answers }), schema: SCHEMA, maxTokens: 6000, effort: 'medium' });
  const answered = new Set((answers || []).map((a) => clip(a.question, 300).toLowerCase()));
  const questions = (Array.isArray(answer.questions) ? answer.questions : [])
    .map((q) => ({ question: clip(q?.question, 200), why: clip(q?.why, 200), options: (Array.isArray(q?.options) ? q.options : []).map((o) => clip(o, 60)).filter(Boolean).slice(0, 5) }))
    .filter((q) => q.question && !answered.has(q.question.toLowerCase()))
    .slice(0, MAX_QUESTIONS).map((q, i) => ({ id: `q${i}`, ...q }));
  return { summary: clip(answer.summary, 400), suggestions: cleanSuggestions(answer.suggestions, channels), questions };
}
