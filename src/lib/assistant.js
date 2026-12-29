import { API_BASE, apiFetch } from '../context/AuthContext';

// Conversation history now lives server-side (see getAssistantMessages/
// clearAssistantMessages below) — the server loads recent turns itself,
// nothing to send here. Returns { answer, pendingAction, link } —
// pendingAction/link are null unless the assistant proposed a write or a
// navigation shortcut; nothing is applied until confirmAssistantAction is
// called separately, with the user's explicit confirmation.
export async function askAssistant(question) {
  return apiFetch('/assistant/ask', {
    method: 'POST',
    body: JSON.stringify({ question }),
  });
}

// Same as askAssistant, but the reply arrives as it is written. `handlers` may include
// onDelta(text), onReset() (discard what was streamed so far: the assistant is using a
// tool), and onStatus(text). Resolves with the same { answer, pendingAction, link, meta }
// as askAssistant. If streaming cannot start (a proxy that buffers, an old server), it
// falls back to the plain request so the question is never lost.
export async function askAssistantStream(question, handlers = {}) {
  let res;
  try {
    res = await fetch(`${API_BASE}/assistant/ask-stream`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({ question }),
    });
  } catch {
    return askAssistant(question);
  }
  const type = res.headers.get('content-type') || '';
  if (!res.ok || !type.includes('text/event-stream') || !res.body) {
    // Errors (limits, permissions) come back as ordinary JSON; the plain path reports them.
    if (res.ok || res.status === 404) return askAssistant(question);
    let body = null;
    try { body = await res.json(); } catch { /* empty */ }
    const err = new Error(body?.error || 'Something went wrong. Please try again.');
    err.status = res.status;
    throw err;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let result = null;
  let failure = null;
  const handle = (block) => {
    let event = 'message';
    let data = '';
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data += line.slice(5).trim();
    }
    if (!data) return;
    let payload;
    try { payload = JSON.parse(data); } catch { return; }
    if (event === 'delta') handlers.onDelta?.(payload.text || '');
    else if (event === 'reset') handlers.onReset?.();
    else if (event === 'status') handlers.onStatus?.(payload.text || '');
    else if (event === 'done') result = payload;
    else if (event === 'error') failure = payload.error || 'The assistant is unavailable right now.';
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index;
    while ((index = buffer.indexOf('\n\n')) !== -1) {
      handle(buffer.slice(0, index));
      buffer = buffer.slice(index + 2);
    }
  }
  if (buffer.trim()) handle(buffer);
  if (failure) throw new Error(failure);
  if (!result) throw new Error('The connection dropped before the answer finished. Please try again.');
  return result;
}

// The executable proposal stays server-side. The client returns only its
// opaque, short-lived id and (when duplicate clients were found) the user's
// explicit comparison choice.
export async function confirmAssistantAction(proposalId, clientChoice = null, isEmail = false, acknowledged = false) {
  const data = await apiFetch(isEmail ? '/assistant/send-email' : '/assistant/confirm-action', {
    method: 'POST',
    body: JSON.stringify({ proposalId, clientChoice, acknowledged }),
  });
  return data;
}

// The audit trail of confirmed writes the assistant has made for this
// account — not a conversation transcript, just what actually changed,
// most recent first.
export async function listAssistantActivity() {
  const data = await apiFetch('/assistant/activity');
  return data.actions;
}

// This user's own chat with the assistant — oldest first, capped to the
// last 7 days server-side. Distinct from listAssistantActivity above:
// this is the actual conversation text, private to the person who asked.
export async function getAssistantMessages() {
  const data = await apiFetch('/assistant/messages');
  return [
    ...data.messages.map((message) => ({ ...message, sortAt: message.createdAt })),
    ...(data.pendingActions || []).map((pendingAction) => ({
      role: 'assistant',
      content: pendingAction.emailPreview ? 'Review the recipients and message below before sending.' : 'Pending confirmation — this record is not saved in Gigworks yet.',
      pendingAction,
      sortAt: pendingAction.createdAt,
    })),
  ].sort((a, b) => new Date(a.sortAt) - new Date(b.sortAt));
}

// Wipes this user's entire persisted chat (not just the 7-day window) —
// only ever their own, never a teammate's.
export async function clearAssistantMessages() {
  return apiFetch('/assistant/messages', { method: 'DELETE' });
}

export async function getAssistantTrainingProgress() {
  const data = await apiFetch('/assistant/training');
  return data.progress;
}

export async function saveAssistantTrainingProgress(guideId, update) {
  const data = await apiFetch(`/assistant/training/${encodeURIComponent(guideId)}`, { method: 'PUT', body: JSON.stringify(update) });
  return data.progress;
}

// Returns { title, hours, offerings, lineItems, summary } — offerings are
// real catalog objects (matched server-side against the account's actual
// pricing), lineItems are the assistant's own priced estimates for
// anything not in the catalog.
export async function draftProposal(bookingId, inquiryText) {
  const data = await apiFetch('/assistant/draft-proposal', {
    method: 'POST',
    body: JSON.stringify({ bookingId, inquiryText }),
  });
  return data.draft;
}
