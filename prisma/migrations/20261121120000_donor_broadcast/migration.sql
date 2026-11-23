CREATE TABLE "DonorBroadcastSetting" (
    "region" TEXT PRIMARY KEY CHECK ("region" IN ('global', 'bangladesh', 'india', 'pakistan', 'nepal', 'us')),
    "enabled" BOOLEAN NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL
);

CREATE TABLE "DonorBroadcastChallenge" (
    "id" TEXT PRIMARY KEY,
    "user_id" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
    "number_hash" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "verified_at" TIMESTAMP(3)
);
CREATE INDEX "DonorBroadcastChallenge_expires_at_idx" ON "DonorBroadcastChallenge"("expires_at");

CREATE TABLE "DonorBroadcastRequest" (
    "id" TEXT PRIMARY KEY,
    "user_id" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
    "region" TEXT NOT NULL,
    "global_entry" BOOLEAN NOT NULL,
    "private_payload" TEXT NOT NULL,
    "blood_group" TEXT NOT NULL,
    "template" TEXT NOT NULL,
    "template_version" INTEGER NOT NULL,
    "coverage" INTEGER NOT NULL CHECK ("coverage" BETWEEN 0 AND 50),
    "status" TEXT NOT NULL DEFAULT 'QUOTED',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "started_at" TIMESTAMP(3),
    "finished_at" TIMESTAMP(3),
    "simulated_count" INTEGER NOT NULL DEFAULT 0 CHECK ("simulated_count" BETWEEN 0 AND 50),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "DonorBroadcastRequest_user_id_created_at_idx" ON "DonorBroadcastRequest"("user_id", "created_at");
CREATE INDEX "DonorBroadcastRequest_status_created_at_idx" ON "DonorBroadcastRequest"("status", "created_at");
