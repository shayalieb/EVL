// Decides which unread conversations are news since the last check. The first
// check only learns what is already there, so opening the app never floods you.
export function freshMessages(latest, seen, { first }) {
  const fresh = [];
  for (const item of latest) {
    if (!seen.has(item.messageId)) { seen.add(item.messageId); if (!first) fresh.push(item); }
  }
  return fresh;
}

export const CHANNEL_WORD = { email: 'email', sms: 'text message', whatsapp: 'WhatsApp message' };

export function alertTitle(item) {
  return `New ${CHANNEL_WORD[item.channel] || 'message'} from ${item.from || 'someone'}`;
}

export function pageTitleWithCount(base, count) {
  const clean = String(base || '').replace(/^\(\d+\)\s*/, '');
  return count > 0 ? `(${count}) ${clean}` : clean;
}
