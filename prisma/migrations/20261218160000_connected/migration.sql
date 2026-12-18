-- CreateTable
CREATE TABLE "Presentation" (
    "slug" TEXT NOT NULL,
    "draft" JSONB NOT NULL,
    "published" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Presentation_pkey" PRIMARY KEY ("slug")
);

-- CreateTable
CREATE TABLE "PresentationRevision" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "actor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PresentationRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PresentationAccess" (
    "id" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "scopes" TEXT[],
    "starts" TIMESTAMP(3) NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,
    "disabled" BOOLEAN NOT NULL DEFAULT false,
    "revoked" BOOLEAN NOT NULL DEFAULT false,
    "version" TEXT NOT NULL,
    "brand" JSONB,

    CONSTRAINT "PresentationAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PresentationSession" (
    "digest" TEXT NOT NULL,
    "login" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PresentationSession_pkey" PRIMARY KEY ("digest")
);

-- CreateTable
CREATE TABLE "PresentationAccessEvent" (
    "id" TEXT NOT NULL,
    "login" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PresentationAccessEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IncidentViewerGrant" (
    "id" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "institution" TEXT NOT NULL,
    "evidence" TEXT NOT NULL,
    "approvedBy" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "secret" BYTEA NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,
    "lastStep" BIGINT NOT NULL DEFAULT 0,
    "disabled" BOOLEAN NOT NULL DEFAULT false,
    "session" TEXT,
    "sessionEnd" TIMESTAMP(3),

    CONSTRAINT "IncidentViewerGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityIncident" (
    "id" TEXT NOT NULL,
    "reporter" TEXT,
    "category" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "description" BYTEA,
    "observed" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "state" TEXT NOT NULL DEFAULT 'Pending',
    "assigned" TEXT,
    "duplicate" TEXT,
    "closed" TIMESTAMP(3),
    "hold" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "CommunityIncident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IncidentAttachment" (
    "id" TEXT NOT NULL,
    "incident" TEXT NOT NULL,
    "payload" BYTEA NOT NULL,

    CONSTRAINT "IncidentAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IncidentReviewEvent" (
    "id" TEXT NOT NULL,
    "incident" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "note" BYTEA,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IncidentReviewEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IncidentStaff" (
    "id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IncidentStaff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerOrganization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "approved" BOOLEAN NOT NULL DEFAULT false,
    "profile" JSONB NOT NULL,

    CONSTRAINT "PartnerOrganization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerCampaign" (
    "id" TEXT NOT NULL,
    "partner" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'Draft',
    "starts" TIMESTAMP(3) NOT NULL,
    "ends" TIMESTAMP(3) NOT NULL,
    "configuration" JSONB NOT NULL,

    CONSTRAINT "PartnerCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerPlacement" (
    "id" TEXT NOT NULL,
    "campaign" TEXT NOT NULL,
    "slot" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "city" TEXT,
    "creative" JSONB NOT NULL,

    CONSTRAINT "PartnerPlacement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerMetricDaily" (
    "placement" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PartnerMetricDaily_pkey" PRIMARY KEY ("placement","day")
);

-- CreateTable
CREATE TABLE "PartnerBudgetEntry" (
    "id" TEXT NOT NULL,
    "campaign" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "actor" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PartnerBudgetEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PresentationRevision_slug_createdAt_idx" ON "PresentationRevision"("slug", "createdAt");

-- CreateIndex
CREATE INDEX "PresentationSession_login_idx" ON "PresentationSession"("login");

-- CreateIndex
CREATE INDEX "PresentationAccessEvent_at_idx" ON "PresentationAccessEvent"("at");

-- CreateIndex
CREATE UNIQUE INDEX "IncidentViewerGrant_session_key" ON "IncidentViewerGrant"("session");

-- CreateIndex
CREATE INDEX "CommunityIncident_area_category_createdAt_idx" ON "CommunityIncident"("area", "category", "createdAt");

-- CreateIndex
CREATE INDEX "CommunityIncident_state_createdAt_id_idx" ON "CommunityIncident"("state", "createdAt", "id");

-- CreateIndex
CREATE INDEX "CommunityIncident_reporter_createdAt_idx" ON "CommunityIncident"("reporter", "createdAt");

-- CreateIndex
CREATE INDEX "IncidentAttachment_incident_idx" ON "IncidentAttachment"("incident");

-- CreateIndex
CREATE INDEX "IncidentReviewEvent_incident_at_idx" ON "IncidentReviewEvent"("incident", "at");

-- CreateIndex
CREATE INDEX "PartnerCampaign_partner_state_idx" ON "PartnerCampaign"("partner", "state");

-- CreateIndex
CREATE INDEX "PartnerPlacement_slot_country_idx" ON "PartnerPlacement"("slot", "country");

-- CreateIndex
CREATE UNIQUE INDEX "PartnerBudgetEntry_reference_key" ON "PartnerBudgetEntry"("reference");
