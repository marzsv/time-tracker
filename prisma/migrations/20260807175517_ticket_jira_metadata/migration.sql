-- AlterTable: metadata carried over from the Jira export
ALTER TABLE "Ticket" ADD COLUMN "issueType" TEXT;
ALTER TABLE "Ticket" ADD COLUMN "priority" TEXT;
ALTER TABLE "Ticket" ADD COLUMN "assignee" TEXT;
ALTER TABLE "Ticket" ADD COLUMN "url" TEXT;
