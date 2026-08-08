-- AlterTable: voiding keeps the invoice on record instead of deleting it
ALTER TABLE "Invoice" ADD COLUMN "voidedAt" DATETIME;
ALTER TABLE "Invoice" ADD COLUMN "voidReason" TEXT;

-- DropIndex: a voided month must be invoiceable again, so the "one invoice per
-- month" rule moves to the application layer, which can ignore voided ones.
DROP INDEX "Invoice_clientId_periodYear_periodMonth_key";

-- CreateIndex: the lookups that relied on it stay fast
CREATE INDEX "Invoice_clientId_periodYear_periodMonth_idx" ON "Invoice"("clientId", "periodYear", "periodMonth");
