// Ensembles on a proposal or contract are priced from their members' own rates. Each member sits on one of their pricing
// tiers (for example "Local", "Regional", "Travel"), so one ensemble covers every distance: pick the tier for the gig and
// the price follows. Members and their rates are internal: clients only ever see the instruments and the total
// (the server strips `members` from anything sent to a client).
import { getPricingTiers, getPricingTier } from './pricingTiers';
import { formatInstrumentLine } from './contractorGroups';

const norm = (value) => String(value || '').trim().toLowerCase();

// The members of a saved group, each on their first (cheapest) tier until told otherwise.
export function ensembleMembers(group, contractors) {
  return (group?.contractorIds || [])
    .map((id) => contractors.find((c) => c.id === id))
    .filter(Boolean)
    .map((c) => ({ contractorId: c.id, instrument: formatInstrumentLine(c), tierId: getPricingTier(c, group.memberTiers?.[c.id])?.id || '' }));
}

const contractorOf = (member, contractors) => contractors.find((c) => c.id === member.contractorId);

export function memberTier(member, contractors) {
  const contractor = contractorOf(member, contractors);
  return contractor ? getPricingTier(contractor, member.tierId) : null;
}

export const memberPrice = (member, contractors) => Number(memberTier(member, contractors)?.price) || 0;
export const membersTotal = (members, contractors) => (members || []).reduce((sum, member) => sum + memberPrice(member, contractors), 0);

// Every tier name any member has, in the order first seen: the choices for "rate for this gig".
export function tierNamesFor(members, contractors) {
  const names = [];
  for (const member of members || []) {
    const contractor = contractorOf(member, contractors);
    for (const tier of contractor ? getPricingTiers(contractor) : []) {
      if (tier.name && !names.some((n) => norm(n) === norm(tier.name))) names.push(tier.name);
    }
  }
  return names;
}

// The tier name every member is on, or '' when they differ ("mixed").
export function commonTierName(members, contractors) {
  const names = (members || []).map((m) => norm(memberTier(m, contractors)?.name));
  return names.length && names.every((n) => n === names[0]) ? memberTier(members[0], contractors)?.name || '' : '';
}

// Puts every member on the tier called `name`. A member with no tier of that name stays where they are and is listed
// in `missing`, so the person can check them instead of the price quietly being wrong.
export function applyTierName(members, contractors, name) {
  const missing = [];
  const next = members.map((member) => {
    const contractor = contractorOf(member, contractors);
    const match = contractor ? getPricingTiers(contractor).find((t) => norm(t.name) === norm(name)) : null;
    if (!match) { missing.push(member.instrument); return member; }
    return { ...member, tierId: match.id };
  });
  return { members: next, missing };
}
