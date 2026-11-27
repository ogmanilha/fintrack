-- AlterTable
ALTER TABLE "Account" ADD COLUMN     "closingDay" INTEGER,
ADD COLUMN     "creditLimit" INTEGER,
ADD COLUMN     "dueDay" INTEGER;

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "accountId" TEXT,
ADD COLUMN     "statementMonth" TEXT,
ALTER COLUMN "transactionId" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "Notification_accountId_idx" ON "Notification"("accountId");

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

