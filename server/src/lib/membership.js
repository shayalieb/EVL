import { prisma } from './prisma.js';
import { activeVerticals } from './verticals.js';

export const PERMISSION_KEYS = [
  'manageContractors',
  'manageClients',
  'manageVenues',
  'manageBookings',
  'manageEvents',
  'manageEmailTemplates',
  'manageOfferings',
  'manageSettings',
  'viewFinancials',
  'recordFinancialTransactions',
  'exportFinancialReports',
  // Read access per area. The manage* permissions above only gate changes, so without these every
  // member could read all of an account's clients, contractors, bookings and so on.
  'viewClients',
  'viewContractors',
  'viewBookings',
  'viewEvents',
  'viewVenues',
  'viewOfferings',
  // Seeing a gig's settlement and closing it out: the owner, or a trusted office user or CPA.
  'closeOutGigs',
];

export const VIEW_KEYS = ['viewClients', 'viewContractors', 'viewBookings', 'viewEvents', 'viewVenues', 'viewOfferings'];

// Managing something means seeing the records it depends on: you cannot book a client you cannot see.
export const IMPLIED_VIEWS = {
  closeOutGigs: ['viewEvents'],
  manageClients: ['viewClients'],
  manageContractors: ['viewContractors'],
  manageVenues: ['viewVenues'],
  manageOfferings: ['viewOfferings'],
  manageBookings: ['viewBookings', 'viewClients', 'viewVenues', 'viewOfferings'],
  manageEvents: ['viewEvents', 'viewClients', 'viewVenues', 'viewContractors', 'viewOfferings'],
};

export function emptyPermissions() {
  return Object.fromEntries(PERMISSION_KEYS.map((k) => [k, false]));
}

export function allPermissions() {
  return Object.fromEntries(PERMISSION_KEYS.map((k) => [k, true]));
}

export function sanitizePermissions(input) {
  const safe = emptyPermissions();
  for (const key of PERMISSION_KEYS) {
    if (input && typeof input[key] === 'boolean') safe[key] = input[key];
  }
  // Existing members who could manage bookings already had full access to
  // Financials before these permissions existed. Preserve that access until
  // an owner explicitly customizes the new controls.
  for (const key of ['viewFinancials', 'recordFinancialTransactions', 'exportFinancialReports']) {
    if (input?.[key] === undefined) safe[key] = !!input?.manageBookings;
  }
  // Members saved before the view switches existed could read everything. Keep that until an owner
  // turns a switch off, so nobody loses access just because this shipped.
  for (const key of VIEW_KEYS) {
    if (input?.[key] === undefined) safe[key] = true;
  }
  return safe;
}

export const RECORD_PAYMENT_MESSAGE = 'Recording a payment needs the "Record Financial Transactions" permission. Ask your account owner.';

// Writing anything at all, such as a reminder, takes at least one permission to change or record something.
// A member who can only look cannot.
const CONTRIBUTOR_KEYS = PERMISSION_KEYS.filter((key) => key.startsWith('manage') || key === 'recordFinancialTransactions' || key === 'closeOutGigs');
export function canContribute(membership) {
  const permissions = effectivePermissions(membership);
  return CONTRIBUTOR_KEYS.some((key) => permissions[key]);
}

// Owner/admin always have every permission regardless of what's stored;
// the stored `permissions` JSON only has teeth for role === 'member'.
export function effectivePermissions(membership) {
  if (!membership) return emptyPermissions();
  if (membership.role === 'owner' || membership.role === 'admin') return allPermissions();
  const safe = sanitizePermissions(membership.permissions);
  // Applied here, not when saving, so what an owner chose is kept and removing a manage permission
  // later does not leave views switched on that nobody asked for.
  for (const [manageKey, views] of Object.entries(IMPLIED_VIEWS)) {
    if (safe[manageKey]) for (const view of views) safe[view] = true;
  }
  return safe;
}

// Users created before Accounts/Memberships existed have no Membership row.
// Rather than locking them out, give them an owner Membership on an account
// of their own the first time they're seen — preserves prior behavior
// (every existing user effectively owned their own data already).
export async function getMembershipWithAccount(userId) {
  const existing = await prisma.membership.findUnique({ where: { userId }, include: { account: true } });
  if (existing) return existing;

  try {
    return await prisma.$transaction(async (tx) => {
      // approvedAt set immediately — this is a legacy pre-Account user being
      // auto-provisioned, not a cold public self-signup, so it never needed
      // review (see schema.prisma's Account.approvedAt).
      const account = await tx.account.create({ data: { approvedAt: new Date() } });
      return tx.membership.create({
        data: { userId, accountId: account.id, role: 'owner', permissions: allPermissions() },
        include: { account: true },
      });
    });
  } catch (err) {
    // Concurrent request already created it — just return that one.
    if (err.code === 'P2002') {
      return prisma.membership.findUnique({ where: { userId }, include: { account: true } });
    }
    throw err;
  }
}

// Statuses that block access once billing exists — mirrored between here
// (client-facing) and attachMembership below (server-enforced). 'past_due'
// deliberately isn't included: Stripe's own Smart Retries give a grace
// period there, same as most SaaS billing.
const BLOCKING_SUBSCRIPTION_STATUSES = ['canceled', 'unpaid', 'incomplete_expired'];

export function isSubscriptionBlocked(account) {
  if (!!account.subscriptionStatus && BLOCKING_SUBSCRIPTION_STATUSES.includes(account.subscriptionStatus)) return true;
  // Design partner free-access grant (see the NDA's "Program Access"
  // section, designPartnerAgreements.js) ending — treated exactly like any
  // other lapsed-billing account (same PendingApprovalPage plan picker),
  // never a hard lockout. !subscriptionStatus means no plan has been
  // chosen yet; the moment one is (any status at all, not just "active"),
  // this stops tripping for good — it never re-blocks a design partner
  // who's already paying.
  if (account.freeAccessExpiresAt && new Date(account.freeAccessExpiresAt) <= new Date() && !account.subscriptionStatus) return true;
  return false;
}

export function serializeMembership(membership) {
  if (!membership) {
    return {
      accountId: null, role: null, permissions: emptyPermissions(),
      vertical: null, allVerticalsEnabled: false, activeVerticals: [],
      accountApproved: false,
      agreementsRequired: false, agreementsSigned: false,
      isDesignPartner: false, freeAccessExpiresAt: null,
      subscriptionStatus: null, planTier: null, seatLimit: null, agencyGroupLimit: null, trialEndsAt: null, subscriptionBlocked: false,
    };
  }
  return {
    accountId: membership.accountId,
    role: membership.role,
    permissions: effectivePermissions(membership),
    vertical: membership.account.vertical,
    allVerticalsEnabled: membership.account.allVerticalsEnabled,
    activeVerticals: activeVerticals(membership.account),
    // Drives the client-side pending-approval gate (App.jsx) — checked here
    // rather than only in attachMembership below, since /auth/login and
    // /auth/me don't route through that middleware, and the client needs to
    // know this *before* it starts fetching account data, not after every
    // fetch fails.
    accountApproved: !!membership.account.approvedAt,
    // Drives the client-side design-partner-agreements gate (App.jsx), same
    // reasoning as accountApproved above — checked here so the client knows
    // before it starts fetching account data, not after every fetch 403s.
    agreementsRequired: !!membership.account.agreementsRequiredAt,
    agreementsSigned: !!membership.account.agreementsSignedAt,
    // Design partner display tag + free-access-until date, for the
    // PendingApprovalPage.jsx copy variant and AppLayout.jsx's 30-day
    // notice banner — see isSubscriptionBlocked above for the actual gate.
    isDesignPartner: membership.account.isDesignPartner,
    freeAccessExpiresAt: membership.account.freeAccessExpiresAt,
    // GigWorks' own subscription (see lib/plans.js) — the frontend gate
    // (App.jsx) and the Plan settings tab both need these.
    subscriptionStatus: membership.account.subscriptionStatus,
    planTier: membership.account.planTier,
    seatLimit: membership.account.seatLimit,
    agencyGroupLimit: membership.account.agencyGroupLimit,
    trialEndsAt: membership.account.trialEndsAt,
    subscriptionBlocked: isSubscriptionBlocked(membership.account),
  };
}

// Express middleware for team.js routes — loads the caller's membership onto req.
export async function attachMembership(req, res, next) {
  const membership = await getMembershipWithAccount(req.session.userId);
  if (!membership) return res.status(403).json({ error: 'No account access.' });
  // A platform admin can disable an account (see admin.js) — this is the
  // one choke point every account-scoped route already runs through, so
  // it's enforced here rather than duplicated per route.
  if (membership.account.disabledAt) {
    return res.status(403).json({ error: 'This account has been disabled.' });
  }
  // Defense in depth — the client already gates on accountApproved (see
  // serializeMembership) and shouldn't ever reach a data route in this
  // state, but this is the real enforcement boundary regardless.
  if (!membership.account.approvedAt) {
    return res.status(403).json({ error: 'This account is pending approval.' });
  }
  // Design partner / test user program (server/src/lib/designPartnerAgreements.js)
  // — same defense-in-depth reasoning as approvedAt above. The client gates
  // on agreementsRequired/agreementsSigned (see serializeMembership) and
  // shows SignAgreementsPage.jsx instead of ever reaching a data route here.
  if (membership.account.agreementsRequiredAt && !membership.account.agreementsSignedAt) {
    return res.status(403).json({ error: 'Design partner agreements must be signed before you can access this account.' });
  }
  // A subscription that lapsed *after* being active — distinct from the
  // approvedAt check above ("never set up billing" vs. "billing lapsed").
  // Null subscriptionStatus never trips this: accounts that predate billing,
  // or that an admin created directly (admin.js sets approvedAt itself,
  // without ever touching Stripe), aren't affected.
  if (isSubscriptionBlocked(membership.account)) {
    return res.status(403).json({ error: 'Your subscription is inactive. Update your billing to regain access.' });
  }
  req.membership = membership;
  next();
}

// Same as attachMembership but without the approvedAt/subscription checks —
// for the subscription routes themselves (routes/subscription.js), which an
// unapproved-because-no-plan-yet or a billing-lapsed account both need to
// reach in order to fix that. Still blocks disabledAt; a platform-disabled
// account has no legitimate reason to touch its own billing either.
export async function attachMembershipForBilling(req, res, next) {
  const membership = await getMembershipWithAccount(req.session.userId);
  if (!membership) return res.status(403).json({ error: 'No account access.' });
  if (membership.account.disabledAt) {
    return res.status(403).json({ error: 'This account has been disabled.' });
  }
  req.membership = membership;
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.membership.role)) {
      return res.status(403).json({ error: 'Not authorized.' });
    }
    next();
  };
}

// For platform-admin routes (server/src/routes/admin.js), which aren't
// scoped to — or dependent on — the caller's own business account.
export async function attachUser(req, res, next) {
  const user = await prisma.user.findUnique({ where: { id: req.session.userId } });
  if (!user) return res.status(401).json({ error: 'Not authenticated.' });
  req.user = user;
  next();
}

export function requirePlatformAdmin(req, res, next) {
  if (!req.user?.isPlatformAdmin) {
    return res.status(403).json({ error: 'Not authorized.' });
  }
  next();
}

// Scoped platform-admin capability check — 'manageAccounts' |
// 'manageAccountStatus' | 'manageSupport' | 'manageAdmins'. Only meaningful
// once requirePlatformAdmin has already run (req.user is set). The owner
// always bypasses this, same as it bypasses everything else.
export function requireAdminPermission(permission) {
  return (req, res, next) => {
    if (req.user?.isPlatformOwner) return next();
    if (req.user?.adminPermissions?.[permission]) return next();
    return res.status(403).json({ error: 'Not authorized.' });
  };
}
