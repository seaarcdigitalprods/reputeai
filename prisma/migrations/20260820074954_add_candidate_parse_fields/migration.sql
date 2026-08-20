































-- DropIndex
DROP INDEX "candidates_organization_id_created_at_idx";

-- AlterTable
ALTER TABLE "candidates" ADD COLUMN     "parse_error" TEXT,
ADD COLUMN     "parse_status" TEXT NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "resume_file_key" TEXT;

-- CreateIndex
CREATE INDEX "candidates_organization_id_parse_status_created_at_idx" ON "candidates"("organization_id", "parse_status", "created_at");
