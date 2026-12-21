import { prisma } from './prisma.js';
import { allPermissions } from './membership.js';

const PLANS = ['solo', 'team', 'studio', 'agency'];
const INTERVALS = ['month', 'year'];

// One new owner, their account and the first membership, all or nothing. Shared by password signup and Google signup so the two
// can never drift apart (plan, trial and approval handling are identical).
export function createSignupAccount({ firstName, lastName, email, phone = null, passwordHash = null, googleId = null, googleHostedDomain = null, accountVertical, selectedPlan, billingInterval, groupCount, source = 'public' }) {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: { firstName: firstName.trim(), lastName: lastName.trim(), email, phone: phone || null, passwordHash, googleId, googleHostedDomain },
    });
    const account = await tx.account.create({
      data: {
        ...(accountVertical ? { vertical: accountVertical } : {}),
        signupSource: source,
        signupPlan: PLANS.includes(selectedPlan) ? selectedPlan : null,
        signupInterval: INTERVALS.includes(billingInterval) ? billingInterval : null,
        agencyGroupLimit: selectedPlan === 'agency' ? Math.min(500, Math.max(2, Number.parseInt(groupCount, 10) || 2)) : null,
      },
    });
    const membership = await tx.membership.create({
      data: { userId: user.id, accountId: account.id, role: 'owner', permissions: allPermissions() },
    });
    await tx.accountActivity.create({ data: { accountId: account.id, actorUserId: user.id, type: 'account_created', summary: googleId ? 'Account created from public signup with Google' : 'Account created from public signup', metadata: { source, selectedPlan: selectedPlan || null, billingInterval: billingInterval || null, groupCount: selectedPlan === 'agency' ? account.agencyGroupLimit : null } } });
    return { user, membership, account };
  });
}
