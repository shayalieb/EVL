// Creates the owner account the CI capacity regression logs in as.
// Integration tests wipe tables, so the load test cannot rely on leftover rows.
import bcrypt from 'bcrypt';
import { prisma } from '../src/lib/prisma.js';

const email = process.env.LOAD_TEST_EMAIL || 'stripe@example.com';
const password = process.env.LOAD_TEST_PASSWORD || 'password-123';

const existing = await prisma.user.findUnique({ where: { email } });
if (!existing) {
  const account = await prisma.account.create({ data: { approvedAt: new Date() } });
  const user = await prisma.user.create({ data: { firstName: 'Load', lastName: 'Test', email, passwordHash: await bcrypt.hash(password, 4) } });
  await prisma.membership.create({ data: { userId: user.id, accountId: account.id, role: 'owner', permissions: {} } });
}
await prisma.$disconnect();
