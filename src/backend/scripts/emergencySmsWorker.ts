import nextEnv from '@next/env';
import { setTimeout as wait } from 'node:timers/promises';

async function main() {
  nextEnv.loadEnvConfig(process.cwd(), process.env.NODE_ENV !== 'production');
  const { runSandboxBatch, sandboxEnabled } = await import('../services/emergencySms');
  const { runDonorBroadcastSimulation } = await import('@/src/lib/donorBroadcast.server');
  const { readMaintenance } = await import('@/src/lib/maintenanceState.server');
  const { getPrisma } = await import('../config/db');
  if (!sandboxEnabled()) throw new Error('Emergency SMS worker requires EMERGENCY_SMS_MODE=sandbox.');
  let running = true;
  process.once('SIGINT', () => { running = false; });
  process.once('SIGTERM', () => { running = false; });
  let nextCleanup = 0;
  while (running) {
    try {
      if (!readMaintenance().enabled) {
        if (Date.now() >= nextCleanup) {
          nextCleanup = Date.now() + 300_000;
          const now = new Date();
          await getPrisma().donorBroadcastChallenge.deleteMany({ where: { expires_at: { lte: now } } });
          await getPrisma().donorBroadcastRequest.deleteMany({ where: { status: 'QUOTED', expires_at: { lte: now } } });
        }
        if (await runDonorBroadcastSimulation()) continue;
        if (process.env.NODE_ENV !== 'production' && await runSandboxBatch()) continue;
      }
    } catch {
      console.error('Emergency SMS simulation batch unavailable; will retry.');
    }
    await wait(2000);
  }
  await getPrisma().$disconnect();
}

main().catch(() => { console.error('Emergency SMS simulation worker could not start.'); process.exitCode = 1; });
