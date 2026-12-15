-- AlterTable
ALTER TABLE "MedicalReport" ADD COLUMN     "timeline_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Prescription" ADD COLUMN     "clinical_visit_id" TEXT;

-- CreateTable
CREATE TABLE "ClinicalDoctor" (
    "id" TEXT NOT NULL,
    "partner_subject" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "registration" TEXT NOT NULL,
    "evidence_ref" TEXT NOT NULL,
    "reviewed_by" TEXT NOT NULL,
    "verified_until" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "ClinicalDoctor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClinicalPractice" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "evidence_ref" TEXT NOT NULL,
    "reviewed_by" TEXT NOT NULL,
    "verified_until" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "ClinicalPractice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClinicalAssignment" (
    "id" TEXT NOT NULL,
    "doctor_id" TEXT NOT NULL,
    "practice_id" TEXT NOT NULL,
    "verified_until" TIMESTAMP(3) NOT NULL,
    "government_verified_until" TIMESTAMP(3),
    "evidence_ref" TEXT NOT NULL,
    "government_evidence_ref" TEXT,
    "reviewed_by" TEXT NOT NULL,
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "ClinicalAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClinicalVisit" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "assignment_id" TEXT NOT NULL,
    "encounter_reference" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "patient_granted_at" TIMESTAMP(3),
    "patient_report_access" BOOLEAN NOT NULL DEFAULT false,
    "patient_prescription_access" BOOLEAN NOT NULL DEFAULT false,
    "revoked_at" TIMESTAMP(3),

    CONSTRAINT "ClinicalVisit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClinicalAccessEvent" (
    "id" TEXT NOT NULL,
    "visit_id" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "resource_ref" TEXT NOT NULL DEFAULT '',
    "opened_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClinicalAccessEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClinicalDoctor_partner_subject_key" ON "ClinicalDoctor"("partner_subject");

-- CreateIndex
CREATE UNIQUE INDEX "ClinicalDoctor_registration_key" ON "ClinicalDoctor"("registration");

-- CreateIndex
CREATE INDEX "ClinicalAssignment_practice_id_idx" ON "ClinicalAssignment"("practice_id");

-- CreateIndex
CREATE UNIQUE INDEX "ClinicalAssignment_doctor_id_practice_id_key" ON "ClinicalAssignment"("doctor_id", "practice_id");

-- CreateIndex
CREATE INDEX "ClinicalVisit_user_id_created_at_idx" ON "ClinicalVisit"("user_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "ClinicalVisit_assignment_id_encounter_reference_key" ON "ClinicalVisit"("assignment_id", "encounter_reference");

-- CreateIndex
CREATE UNIQUE INDEX "ClinicalAccessEvent_visit_id_section_resource_ref_key" ON "ClinicalAccessEvent"("visit_id", "section", "resource_ref");

-- CreateIndex
CREATE INDEX "Prescription_clinical_visit_id_idx" ON "Prescription"("clinical_visit_id");

-- AddForeignKey
ALTER TABLE "Prescription" ADD CONSTRAINT "Prescription_clinical_visit_id_fkey" FOREIGN KEY ("clinical_visit_id") REFERENCES "ClinicalVisit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClinicalAssignment" ADD CONSTRAINT "ClinicalAssignment_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "ClinicalDoctor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClinicalAssignment" ADD CONSTRAINT "ClinicalAssignment_practice_id_fkey" FOREIGN KEY ("practice_id") REFERENCES "ClinicalPractice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClinicalVisit" ADD CONSTRAINT "ClinicalVisit_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClinicalVisit" ADD CONSTRAINT "ClinicalVisit_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "ClinicalAssignment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClinicalAccessEvent" ADD CONSTRAINT "ClinicalAccessEvent_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "ClinicalVisit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Keep clinical changes inside the existing recovery maintenance gate.
CREATE TRIGGER bloodnet_maintenance_write_guard BEFORE INSERT OR UPDATE OR DELETE ON "ClinicalDoctor"
FOR EACH ROW EXECUTE FUNCTION bloodnet_maintenance_write_guard();
CREATE TRIGGER bloodnet_maintenance_write_guard BEFORE INSERT OR UPDATE OR DELETE ON "ClinicalPractice"
FOR EACH ROW EXECUTE FUNCTION bloodnet_maintenance_write_guard();
CREATE TRIGGER bloodnet_maintenance_write_guard BEFORE INSERT OR UPDATE OR DELETE ON "ClinicalAssignment"
FOR EACH ROW EXECUTE FUNCTION bloodnet_maintenance_write_guard();
CREATE TRIGGER bloodnet_maintenance_write_guard BEFORE INSERT OR UPDATE OR DELETE ON "ClinicalVisit"
FOR EACH ROW EXECUTE FUNCTION bloodnet_maintenance_write_guard();
CREATE TRIGGER bloodnet_maintenance_write_guard BEFORE INSERT OR UPDATE OR DELETE ON "ClinicalAccessEvent"
FOR EACH ROW EXECUTE FUNCTION bloodnet_maintenance_write_guard();
