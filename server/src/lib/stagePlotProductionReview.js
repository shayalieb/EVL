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
export const PRESET_GROUPS = ['Drums', 'Percussion', 'Bass', 'Guitars', 'Keys', 'Vocals', 'Horns', 'Playback', 'Systems'];
const TEXT_FIELDS = ['preferredDevice', 'monitorMix', 'powerDetails'];
const MAX_SUGGESTIONS = 40;
const MAX_QUESTIONS_PER_TURN = 2;
const MAX_MESSAGES = 24;

const SCHEMA = object({
  suggestions: list(object({
    action: string('"add" for a new input row, "fill" to complete an existing row, or "add_backline" for a piece of gear or a system (PA, LED wall, lighting) that is not an input.'),
    channelNumber: string('For "fill": the number of the existing channel. Empty for "add".'),
    item: string('For "add_backline": the gear or system, such as "Line array PA" or "LED wall". Empty otherwise.'),
    quantity: string('For "add_backline": how many, as a number. Empty otherwise.'),
    groupName: string('The section it belongs to. Use one of the groups already on the list when it fits, else one of: '+PRESET_GROUPS.join(', ')+'. Systems holds PA, LED and lighting. For "fill", only if the row has no group yet.'),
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
  reply: string('What you say to the person next: what you noticed or what their last answer changed, then at most two short questions. Plain words, no lists of rows (those go in suggestions).'),
  quickReplies: list(string(), 'Two to five short tap-to-send answers to the question you just asked. Empty if the question needs a typed answer.'),
  done: string('"yes" once you have enough to finish the list and have nothing more to ask, otherwise "no".'),
});

const SYSTEM = 'You are a veteran live-sound production manager helping an artist complete the input list on their technical rider. You know standard industry practice and common gear. You are practical and brief.';

function taskText() {
  return `You are in a short conversation with the artist about their rider's input list. Each turn, read the list, backline, plot items and the conversation so far, then reply.

Your job:
1. ADD rows a professional would obviously need for instruments already on the list or plot. Example: an 8 piece drum kit needs kick in, kick out, snare top, snare bottom, hi-hat, rack tom 1, rack tom 2, floor tom and two overheads. A bass needs a DI or amp mic. Keys need a stereo DI pair. Never add what is already there, and never invent instruments nobody mentioned.
2. FILL the missing details of existing rows (mic or DI, a common model, stand, connection, 48V for condensers, AC power). Use "fill" with that row's channelNumber. Only fill what is empty. Never contradict something already entered.
Give every row you add a groupName, and fill the group of existing rows that have none, so the list reads in sections (Drums, Guitars, Vocals, Keys...). Reuse the group names already used on the list. PA, LED walls and lighting are not inputs: add them with "add_backline" in the Systems group, and ask who provides the PA and what size of room or crowd it must cover.
3. TALK. Open (when the conversation is empty, or the artist's first message is only a request) with one or two sentences on what you noticed, then ask at most ${MAX_QUESTIONS_PER_TURN} short questions that change the list and cannot be worked out from it: how the bassist plays (amp mic, DI or both), wedges or in-ears, who sings, what keys or electronics are plugged in, what needs AC power. Build on each answer, and never repeat a question that was answered. If the person asks you something (why a mic, can you change something), answer it briefly and adjust the suggestions. When you have what a spec sheet needs, say what you set up, set done to "yes" and stop asking.
Return ONLY the suggestions that are new or changed this turn (the page keeps the earlier ones), so replies stay short. If the artist asks for something specific such as "add 8pc drum mics" or "what does this list need?", do exactly that: add the rows or answer. Prefer fewer, high-value suggestions over many guesses. Leave a field empty when unsure. Use these values only: inputType = mic, di, line, playback or wireless; standType = straight, boom, short-boom, clip or none; connectionType = xlr, trs, ts, usb or ethernet.`;
}

const describeChannel = (c) => ({
  channel: c.channelNumber, group: c.groupName || '', source: c.source, musician: c.musicianName || '', inputType: c.inputType || '', device: c.preferredDevice || '', stand: c.standType || '', connection: c.connectionType || '',
  phantom48V: !!c.phantomPower, acPower: !!c.powerNeeded, monitorMix: c.monitorMix || '',
});

export function reviewData({ channels = [], backlineItems = [], elements = [], messages = [] }) {
  return JSON.stringify({
    inputList: channels.map(describeChannel),
    backline: backlineItems.map((b) => ({ item: b.item, quantity: b.quantity, group: b.groupName || '', providedBy: b.providedBy || '' })),
    plotItems: elements.slice(0, 200),
    conversation: cleanMessages(messages).map((m) => ({ from: m.role === 'user' ? 'artist' : 'you', text: m.text })),
  });
}

// The conversation as the client echoes it: only the two roles, bounded text, bounded length, most recent last.
export function cleanMessages(messages) {
  return (Array.isArray(messages) ? messages : [])
    .filter((m) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.text === 'string' && m.text.trim())
    .slice(-MAX_MESSAGES).map((m) => ({ role: m.role, text: clip(m.text, 600) }));
}

const yes = (value) => /^y/i.test(String(value || ''));
const oneOf = (value, allowed) => (allowed.includes(String(value || '').trim().toLowerCase()) ? String(value).trim().toLowerCase() : '');

// Turns raw model output (or a client-echoed list) into a list that is safe to show and apply, checked against the
// channels as they are right now: "fill" only touches empty details of a real row, "add" never repeats an existing source.
export function cleanSuggestions(raw, channels, backlineItems = []) {
  const byNumber = new Map(channels.map((c) => [String(c.channelNumber), c]));
  const sources = new Set(channels.map((c) => c.source.trim().toLowerCase()));
  const gear = new Set(backlineItems.map((b) => b.item.trim().toLowerCase()));
  const out = [];
  for (const item of (Array.isArray(raw) ? raw : []).slice(0, MAX_SUGGESTIONS * 2)) {
    const details = {
      inputType: oneOf(item?.inputType, INPUT_TYPES), standType: oneOf(item?.standType, STAND_TYPES), connectionType: oneOf(item?.connectionType, CONNECTION_TYPES),
      ...Object.fromEntries(TEXT_FIELDS.map((key) => [key, clip(item?.[key], 120)])),
      phantomPower: yes(item?.phantomPower), powerNeeded: yes(item?.powerNeeded), groupName: clip(item?.groupName, 40),
    };
    const reason = clip(item?.reason, 240);
    if (item?.action === 'add_backline') {
      const name = clip(item.item, 100);
      if (!name || gear.has(name.toLowerCase())) continue;
      gear.add(name.toLowerCase());
      const quantity = Math.min(Math.max(Math.trunc(Number(item.quantity)) || 1, 1), 999);
      out.push({ action: 'add_backline', item: name, quantity, groupName: details.groupName, reason });
    } else if (item?.action === 'add') {
      const source = clip(item.source, 100);
      if (!source || sources.has(source.toLowerCase())) continue;
      sources.add(source.toLowerCase());
      out.push({ action: 'add', source, ...details, reason });
    } else if (item?.action === 'fill') {
      const channel = byNumber.get(String(item.channelNumber ?? '').trim());
      if (!channel) continue;
      const fill = {};
      for (const key of ['inputType', 'standType', 'connectionType', 'groupName', ...TEXT_FIELDS]) if (details[key] && !channel[key]) fill[key] = details[key];
      if (details.phantomPower && !channel.phantomPower) fill.phantomPower = true;
      if (details.powerNeeded && !channel.powerNeeded) fill.powerNeeded = true;
      if (!Object.keys(fill).length) continue;
      out.push({ action: 'fill', channelNumber: channel.channelNumber, channelId: channel.id, source: channel.source, ...fill, reason });
    }
    if (out.length >= MAX_SUGGESTIONS) break;
  }
  return out.map((s, i) => ({ id: `s${i}`, ...s }));
}

export async function reviewProductionList({ channels, backlineItems, elements, messages }, ask = askJson) {
  const answer = await ask({ task: taskText(), system: SYSTEM, data: reviewData({ channels, backlineItems, elements, messages }), schema: SCHEMA, maxTokens: 4000, effort: 'low', model: process.env.STAGE_PLOT_AI_MODEL || 'claude-sonnet-5-5' });
  return {
    reply: clip(answer.reply, 1200),
    quickReplies: (Array.isArray(answer.quickReplies) ? answer.quickReplies : []).map((o) => clip(o, 60)).filter(Boolean).slice(0, 5),
    done: yes(answer.done),
    suggestions: cleanSuggestions(answer.suggestions, channels, backlineItems),
  };
}
