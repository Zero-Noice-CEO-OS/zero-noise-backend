CREATE TABLE "NativePushDevice" (
    "token" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "NativePushDevice_pkey" PRIMARY KEY ("token")
);

CREATE TABLE "NativePushReceipt" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "deviceUpdatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NativePushReceipt_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "NativePushDevice_userId_idx" ON "NativePushDevice"("userId");
CREATE INDEX "NativePushReceipt_createdAt_idx" ON "NativePushReceipt"("createdAt");
ALTER TABLE "NativePushDevice" ADD CONSTRAINT "NativePushDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "NativePushReceipt" ADD CONSTRAINT "NativePushReceipt_token_fkey" FOREIGN KEY ("token") REFERENCES "NativePushDevice"("token") ON DELETE CASCADE ON UPDATE CASCADE;
