-- AlterTable: the project the day-log composer charges general work to when the
-- note names no brand. Nullable, so a database that has never visited the
-- settings page keeps working: the composer falls back to asking instead.
ALTER TABLE "Settings" ADD COLUMN "defaultProjectId" TEXT;
