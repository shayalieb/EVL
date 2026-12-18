import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { serializeIcon } from '../lib/stagePlotIcons.js';

const router = Router();
router.use(requireAuth);

// The icon library the stage plot editors draw from. Shared by every account; read-only here.
router.get('/', asyncHandler(async (_req, res) => {
  const rows = await prisma.stagePlotIcon.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] });
  res.set('Cache-Control', 'private, max-age=300');
  res.json(rows.map(serializeIcon));
}));

export default router;
