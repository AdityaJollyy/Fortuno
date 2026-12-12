-- DropIndex
DROP INDEX "transactions_userId_idx";

-- CreateIndex
CREATE INDEX "transactions_userId_date_idx" ON "transactions"("userId", "date");
