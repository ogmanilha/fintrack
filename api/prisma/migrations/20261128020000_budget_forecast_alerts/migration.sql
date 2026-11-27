-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'BUDGET_WARNING';
ALTER TYPE "NotificationType" ADD VALUE 'BUDGET_EXCEEDED';
ALTER TYPE "NotificationType" ADD VALUE 'BALANCE_FORECAST_NEGATIVE';

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "amount" INTEGER,
ADD COLUMN     "budgetId" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "budgetAlertThreshold" INTEGER NOT NULL DEFAULT 80,
ADD COLUMN     "budgetAlertsEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "forecastAlertsEnabled" BOOLEAN NOT NULL DEFAULT true;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_budgetId_fkey" FOREIGN KEY ("budgetId") REFERENCES "Budget"("id") ON DELETE CASCADE ON UPDATE CASCADE;

