-- AlterTable: Jira components, joined by a line break because SQLite has no
-- array column. Null when the issue has none.
ALTER TABLE "Ticket" ADD COLUMN "components" TEXT;
