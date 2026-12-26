import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { CAMPAIGN_ROLE } from '@/src/lib/campaignRegistration';
import { getPrisma } from '../config/db';

async function run() {
  const [id, action] = process.argv.slice(2);
  if (!id || !/^[a-zA-Z0-9_-]{4,64}$/.test(id) || (action !== undefined && action !== '--rotate')) {
    throw new Error('Usage: tsx src/backend/scripts/provisionCampaignStaff.ts CAMPAIGN_ID [--rotate]');
  }
  const prisma = getPrisma();
  try {
    const existing = await prisma.adminUser.findUnique({ where: { admin_id: id }, select: { id: true, role: true } });
    if (existing && (existing.role !== CAMPAIGN_ROLE || action !== '--rotate')) throw new Error('This staff ID already exists. Use a new ID or rotate an existing campaign credential.');
    if (!existing && action === '--rotate') throw new Error('The campaign account does not exist.');
    const password = randomBytes(24).toString('base64url');
    const hash = await bcrypt.hash(password, 12);
    if (existing) {
      const updated = await prisma.adminUser.updateMany({ where: { id: existing.id, role: CAMPAIGN_ROLE }, data: { password: hash } });
      if (updated.count !== 1) throw new Error('The campaign role changed. No credential was issued.');
    } else {
      await prisma.adminUser.create({ data: { admin_id: id, password: hash, role: CAMPAIGN_ROLE } });
    }
    process.stdout.write(JSON.stringify({ staffId: id, password }) + '\n');
  } finally { await prisma.$disconnect(); }
}

run().catch(error => { console.error(error instanceof Error ? error.message : 'Campaign provisioning failed.'); process.exitCode = 1; });
