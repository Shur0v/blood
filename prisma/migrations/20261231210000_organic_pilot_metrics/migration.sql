-- Only daily stage counts are retained. Short-lived event digests deduplicate retries.
CREATE TABLE "OrganicPilotDaily" (
  "day" date NOT NULL,
  "page_key" text NOT NULL,
  "stage" text NOT NULL,
  "count" integer NOT NULL DEFAULT 0,
  PRIMARY KEY ("day","page_key","stage")
);
CREATE TABLE "OrganicPilotReceipt" (
  "digest" text PRIMARY KEY,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "OrganicPilotReceipt_created_at_idx" ON "OrganicPilotReceipt" ("created_at");
