// Everything the assistant reports about *how* it answered, kept apart from the
// tool loop: which records an answer drew on, what to suggest asking next, and
// what a request cost. None of it is shown to the model.

// Friendly names for the read tools, shown to the user while the assistant works
// and as "Checked: ..." under an answer.
export const TOOL_LABELS = {
  get_upcoming_schedule: 'your upcoming schedule',
  search_bookings: 'your bookings',
  get_open_proposals: 'open proposals',
  get_overdue_invoices: 'overdue invoices',
  find_invoices: 'invoices',
  get_events_needing_attention: 'events that need attention',
  search_staffing_events: 'events',
  get_financial_snapshot: 'your financial snapshot',
  find_client: 'clients',
  get_client_summary: 'client details',
  find_contractor: 'contractors',
  get_contractor_summary: 'contractor details',
  get_contractor_responses: 'contractor replies',
  get_pending_contractor_payments: 'pending contractor payments',
  get_due_reminders: 'your reminders',
  find_venue: 'venues',
  get_offerings_summary: 'your offerings and pricing',
  find_help_article: 'the Help Center',
  web_search: 'the web',
};

export function statusForTool(name) {
  const label = TOOL_LABELS[name];
  if (label) return `Checking ${label}…`;
  if (name === 'navigate_to' || String(name).startsWith('propose_')) return 'Preparing that for you…';
  return 'Working on it…';
}

// What each tool's results point at, so an answer can link to the real records.
// Only shapes confirmed in runTool: anything else is listed by name without links.
const SOURCE_SHAPES = {
  get_upcoming_schedule: { type: 'booking', id: 'id', label: (r) => r.eventName },
  search_bookings: { type: 'booking', id: 'id', label: (r) => r.eventName },
  get_open_proposals: { type: 'booking', id: 'bookingId', label: (r) => (r.recipient ? `Proposal for ${r.recipient}` : 'Proposal') },
  get_overdue_invoices: { type: 'booking', id: 'bookingId', label: (r) => (r.recipient ? `Invoice for ${r.recipient}` : 'Invoice') },
  get_events_needing_attention: { type: 'event', id: 'id', label: (r) => r.name },
  search_staffing_events: { type: 'event', id: 'id', label: (r) => r.name },
  find_client: { type: 'client', id: 'id', label: (r) => r.name },
  find_venue: { type: 'venue', id: 'id', label: (r) => r.name },
};

const MAX_SOURCES = 6;

// Returns [{ type, id, label }] for records in one tool result (capped).
export function recordSourcesFromResult(toolName, result) {
  const shape = SOURCE_SHAPES[toolName];
  if (!shape || !Array.isArray(result)) return [];
  const out = [];
  for (const row of result) {
    const id = row?.[shape.id];
    const label = shape.label(row);
    if (typeof id === 'string' && id && typeof label === 'string' && label.trim()) out.push({ type: shape.type, id, label: label.trim().slice(0, 80) });
    if (out.length >= MAX_SOURCES) break;
  }
  return out;
}

// Builds the final "where this came from" block: the kinds of data checked, plus
// links to individual records (de-duplicated, capped).
export function buildSources(toolNames, records) {
  const checked = [...new Set(toolNames.map((name) => TOOL_LABELS[name]).filter(Boolean))];
  const seen = new Set();
  const linked = [];
  for (const record of records) {
    const key = `${record.type}:${record.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    linked.push(record);
    if (linked.length >= MAX_SOURCES) break;
  }
  return { checked, records: linked };
}

// Follow-up questions are chosen from what the assistant actually looked at, not
// invented by the model: free, instant, and always something it can really do.
const FOLLOW_UPS = {
  get_overdue_invoices: ['Draft a reminder email for the overdue invoices', 'Which clients owe the most?'],
  find_invoices: ['Which of these are still unpaid?', 'What is my total outstanding balance?'],
  get_open_proposals: ['Which proposals have waited longest for a reply?', 'Draft a follow-up email for the oldest proposal'],
  get_upcoming_schedule: ['Which of these events still need musicians?', 'What needs my attention this week?'],
  search_bookings: ['Show the open proposals for these bookings', 'Which of these have unpaid deposits?'],
  get_events_needing_attention: ['Who has not replied to availability requests?', 'Help me fix the first one'],
  get_contractor_responses: ['Who has not replied yet?', 'Draft a nudge email to those contractors'],
  get_pending_contractor_payments: ['What is my total owed to contractors?', 'Show my financial snapshot'],
  get_financial_snapshot: ['Show my overdue invoices', 'What payments are pending for contractors?'],
  find_client: ['Show this client\'s bookings and invoices'],
  get_client_summary: ['Do they have any unpaid invoices?', 'Remind me to follow up with them next week'],
  find_contractor: ['Is this person free on a specific date?', 'Show what we owe them'],
  get_due_reminders: ['What needs my attention this week?'],
  find_venue: ['Show upcoming events at this venue'],
  get_offerings_summary: ['Draft a proposal using these offerings'],
  find_help_article: ['Show me the next step', 'Where do I find this in the app?'],
};

export function followUpSuggestions(toolNames, { max = 3, askedQuestion = '' } = {}) {
  const asked = String(askedQuestion).trim().toLowerCase();
  const out = [];
  for (const name of [...toolNames].reverse()) {
    for (const suggestion of FOLLOW_UPS[name] || []) {
      if (suggestion.toLowerCase() === asked || out.includes(suggestion)) continue;
      out.push(suggestion);
      if (out.length >= max) return out;
    }
  }
  return out;
}

// ---- Usage and cost ----

export function emptyUsage() {
  return { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, requests: 0 };
}

export function addUsage(total, usage) {
  total.requests += 1;
  if (!usage) return total;
  total.inputTokens += usage.input_tokens || 0;
  total.outputTokens += usage.output_tokens || 0;
  total.cacheReadTokens += usage.cache_read_input_tokens || 0;
  total.cacheWriteTokens += usage.cache_creation_input_tokens || 0;
  return total;
}

// Approximate list prices, US dollars per million tokens, for the model the
// assistant runs on. An estimate for budgeting, not an invoice: update these if
// the model or its pricing changes.
export const ASSISTANT_PRICE_PER_MTOK = { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 };

export function estimateCostUsd(usage, prices = ASSISTANT_PRICE_PER_MTOK) {
  return (
    (usage.inputTokens * prices.input)
    + (usage.outputTokens * prices.output)
    + (usage.cacheReadTokens * prices.cacheRead)
    + (usage.cacheWriteTokens * prices.cacheWrite)
  ) / 1_000_000;
}
