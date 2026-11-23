CREATE TABLE "SupportSectionSettings" (
    "scope" TEXT NOT NULL,
    "patient_aid" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SupportSectionSettings_pkey" PRIMARY KEY ("scope"),
    CONSTRAINT "SupportSectionSettings_scope_check" CHECK ("scope" IN ('global', 'bangladesh', 'india', 'pakistan', 'nepal', 'us'))
);
