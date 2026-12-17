// One-time script — run this yourself, in your own terminal, NOT pasted
// into chat, so your password never ends up in a conversation transcript.
//
// Usage (from server/):  node _scratch_publish_ai_copy.mjs
// It will prompt for your platform-admin email and password interactively.
// Your password is visible while typing (deliberately simple rather than a
// hand-rolled masked-input trick, which risks hanging depending on terminal
// type) — nothing is logged or stored anywhere.
//
// What it does: logs into production, fetches the current live website
// config, surgically patches only the specific AI-marketing text fields
// added this session (and ONLY if the stored value still exactly matches
// the known old text — otherwise it skips that field and tells you, rather
// than clobbering something you may have since edited by hand), then saves
// the full config back. Every other field (pricing, testimonials, legal,
// etc.) round-trips unchanged. Tested end-to-end against local dev before
// handing this to you — safe to run, and safe to re-run (a second run finds
// everything already applied and changes nothing).
import readline from 'node:readline';

const BASE_URL = process.env.BASE_URL || 'https://evl-production.up.railway.app/api';

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
function prompt(question) {
  return new Promise((resolve) => rl.question(question, resolve));
}

async function main() {
  const email = await prompt('Platform admin email: ');
  const password = await prompt('Password: ');
  rl.close();

  const loginRes = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!loginRes.ok) throw new Error(`Login failed: ${loginRes.status} ${await loginRes.text()}`);
  const { user } = await loginRes.json();
  if (!user.isPlatformOwner && !user.adminPermissions?.manageWebsite) {
    throw new Error(`Logged in as ${email}, but this account can't manage the website config (isPlatformOwner=${user.isPlatformOwner}, adminPermissions=${JSON.stringify(user.adminPermissions)}).`);
  }
  const cookie = loginRes.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  if (!cookie.includes('connect.sid=')) throw new Error('Login succeeded but no session cookie was returned.');
  console.log(`Logged in as ${email}.`);

  const getRes = await fetch(`${BASE_URL}/admin/website/config`, { headers: { Cookie: cookie } });
  if (!getRes.ok) throw new Error(`Fetching config failed: ${getRes.status} ${await getRes.text()}`);
  const { config } = await getRes.json();

  const OLD_HERO_DESCRIPTION = "GigWorks is the business software for entertainment agencies and bandleaders who book out multiple musicians — proposals, contracts, and invoicing for your clients, plus the day-of details connected to who's actually on the gig.";
  const NEW_HERO_DESCRIPTION = "GigWorks is the business software for entertainment agencies and bandleaders who book out multiple musicians — proposals, contracts, and invoicing for your clients, the day-of details connected to who's actually on the gig, and AI that reads contractor replies and drafts your proposals so less of it lands on you.";
  const OLD_PAIN_POINT_0_FIX = "Every contractor's status is tracked per event, and they can confirm or decline from a link on their own phone — no more guessing.";
  const NEW_PAIN_POINT_0_FIX = "Every contractor's status is tracked per event — they can confirm or decline from a link on their own phone, or just reply to your email and let AI update their status the moment the reply comes in.";
  const NEW_GROUP_ITEMS = {
    clients: 'AI drafts a priced proposal straight from a client’s inquiry',
    roster: 'AI reads a contractor’s email reply and updates their status automatically',
    oversight: 'Ask the GigWorks Assistant instead of digging through menus',
  };
  const NEW_FAQ_ITEM = {
    question: 'Does GigWorks use AI? What does it actually do, and is my data safe?',
    answer: "Yes — GigWorks uses AI in two places today: reading a contractor's email reply to automatically update their confirm or decline status (always marked with a small AI badge, so you can see at a glance what it set versus what you changed by hand), and the GigWorks Assistant, a chat built into the app you can ask about your schedule or use to draft a proposal, create a reminder, or update a booking. Anything the Assistant proposes is shown to you first — nothing saves until you confirm it. Your account data is only ever used to answer your own questions or process your own emails, processed through Anthropic's Claude API, never used to train any AI model or shared with other accounts.",
  };

  const applied = [];
  const skipped = [];

  if (config.hero.description === OLD_HERO_DESCRIPTION) { config.hero.description = NEW_HERO_DESCRIPTION; applied.push('hero.description'); }
  else skipped.push('hero.description (stored value has already changed since — left untouched)');

  if (config.painPoints.items[0]?.fix === OLD_PAIN_POINT_0_FIX) { config.painPoints.items[0].fix = NEW_PAIN_POINT_0_FIX; applied.push('painPoints.items[0].fix'); }
  else skipped.push('painPoints.items[0].fix (stored value has already changed since — left untouched)');

  for (const group of config.features.groups) {
    const newItem = NEW_GROUP_ITEMS[group.id];
    if (!newItem) continue;
    if (group.items.includes(newItem)) { skipped.push(`features.groups[${group.id}].items (already present)`); continue; }
    group.items.push(newItem);
    applied.push(`features.groups[${group.id}].items`);
  }

  if (config.faq.items.some((item) => item.question === NEW_FAQ_ITEM.question)) skipped.push('faq.items (AI question already present)');
  else { config.faq.items.push(NEW_FAQ_ITEM); applied.push('faq.items (new AI question appended)'); }

  const putRes = await fetch(`${BASE_URL}/admin/website/config`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ config }),
  });
  if (!putRes.ok) throw new Error(`Saving config failed: ${putRes.status} ${await putRes.text()}`);

  console.log('\nApplied:', applied.length ? applied : '(none)');
  console.log('Skipped:', skipped.length ? skipped : '(none)');
  console.log('\nDone — production website config published.');
}

main().catch((err) => { console.error('\nFailed:', err.message); process.exit(1); });
