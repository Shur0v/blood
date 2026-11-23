BEGIN;

-- The deployed broadcast migration used PostgreSQL's default ON UPDATE NO ACTION.
-- Match Prisma's ON UPDATE CASCADE while preserving rows and delete behavior.
ALTER TABLE "DonorBroadcastChallenge"
    DROP CONSTRAINT "DonorBroadcastChallenge_user_id_fkey",
    ADD CONSTRAINT "DonorBroadcastChallenge_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "DonorBroadcastRequest"
    DROP CONSTRAINT "DonorBroadcastRequest_user_id_fkey",
    ADD CONSTRAINT "DonorBroadcastRequest_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
