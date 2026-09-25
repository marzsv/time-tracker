-- AlterTable: how many months after the month worked the client pays.
-- Defaults to 0 so existing clients keep meaning "paid the same month" until
-- the lag is configured on the client page.
ALTER TABLE "Client" ADD COLUMN "paymentLagMonths" INTEGER NOT NULL DEFAULT 0;
