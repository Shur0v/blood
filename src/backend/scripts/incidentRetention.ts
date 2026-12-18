import { getPrisma } from '../config/db';

// Intended for a scheduled operations job. No deletion unless explicitly enabled.
export async function incidentRetention(apply = false, now = new Date()) {
  const db = getPrisma();
  const photosBefore = new Date(now.getTime() - 90 * 86400000);
  const detailsBefore = new Date(now);
  detailsBefore.setUTCFullYear(detailsBefore.getUTCFullYear() - 1);
  const summary = { eligibleFiles: 0, eligibleDetails: 0, applied: apply };
  let cursor = '';
  for (;;) {
    const next = await db.$transaction(
      async (tx) => {
        const batch = await tx.communityIncident.findMany({
          where: { closed: { lt: photosBefore }, hold: false, id: { gt: cursor } },
          select: { id: true, closed: true, reporter: true, description: false },
          orderBy: { id: 'asc' },
          take: 250,
        });
        if (!batch.length) return null;
        const photos = { incident: { in: batch.map((c) => c.id) } };
        const expired = batch
          .filter((c) => c.closed && c.closed < detailsBefore && c.reporter)
          .map((c) => c.id);
        const count = await tx.incidentAttachment.count({ where: photos });
        if (apply) {
          await tx.incidentAttachment.deleteMany({ where: photos });
          if (expired.length) {
            await tx.incidentReviewEvent.updateMany({
              where: { incident: { in: expired } },
              data: { note: null },
            });
            await tx.communityIncident.updateMany({
              where: { id: { in: expired }, hold: false },
              data: { reporter: null, description: null, assigned: null },
            });
          }
        }
        return { cursor: batch[batch.length - 1].id, count, details: expired.length };
      },
      { isolationLevel: 'Serializable' },
    );
    if (!next) break;
    cursor = next.cursor;
    summary.eligibleFiles += next.count;
    summary.eligibleDetails += next.details;
  }
  return summary;
}

if (process.argv[1]?.endsWith('incidentRetention.ts')) {
  incidentRetention(process.argv.includes('--apply'))
    .then((summary) => console.log(JSON.stringify(summary)))
    .catch(() => {
      console.error('Retention could not finish. Check database access and retry.');
      process.exitCode = 1;
    })
    .finally(() => getPrisma().$disconnect());
}
