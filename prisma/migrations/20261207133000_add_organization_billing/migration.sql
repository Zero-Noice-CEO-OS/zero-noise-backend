-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "billingCycle" TEXT,
ADD COLUMN     "creditAmount" INTEGER,
ADD COLUMN     "periodEnd" TIMESTAMP(3),
ADD COLUMN     "periodStart" TIMESTAMP(3),
ADD COLUMN     "seatCount" INTEGER,
ADD COLUMN     "teamId" UUID,
ADD COLUMN     "teamName" TEXT;

-- CreateTable
CREATE TABLE "TeamSubscription" (
    "teamId" UUID NOT NULL,
    "plan" TEXT NOT NULL,
    "billingCycle" TEXT NOT NULL,
    "seats" INTEGER NOT NULL,
    "renewalSeats" INTEGER,
    "unitAmount" INTEGER NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "TeamSubscription_pkey" PRIMARY KEY ("teamId")
);

-- CreateTable
CREATE TABLE "TeamBillingOrder" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "teamId" UUID NOT NULL,
    "teamName" TEXT NOT NULL,
    "plan" TEXT NOT NULL,
    "billingCycle" TEXT NOT NULL,
    "seats" INTEGER NOT NULL,
    "unitAmount" INTEGER NOT NULL,
    "subtotal" INTEGER NOT NULL,
    "tax" INTEGER NOT NULL,
    "credit" INTEGER NOT NULL,
    "subscriptionVersion" INTEGER,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "validUntil" TIMESTAMP(3) NOT NULL,
    "razorpayOrderId" TEXT,
    "paymentId" TEXT,
    "fulfilledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamBillingOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TeamBillingOrder_razorpayOrderId_key" ON "TeamBillingOrder"("razorpayOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamBillingOrder_paymentId_key" ON "TeamBillingOrder"("paymentId");

-- CreateIndex
CREATE INDEX "TeamBillingOrder_teamId_validUntil_idx" ON "TeamBillingOrder"("teamId", "validUntil");

-- CreateIndex
CREATE INDEX "Invoice_teamId_idx" ON "Invoice"("teamId");

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamSubscription" ADD CONSTRAINT "TeamSubscription_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamBillingOrder" ADD CONSTRAINT "TeamBillingOrder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamBillingOrder" ADD CONSTRAINT "TeamBillingOrder_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
