ALTER TABLE "Notification" ADD COLUMN "deliveryKey" TEXT;
CREATE UNIQUE INDEX "Notification_deliveryKey_key" ON "Notification"("deliveryKey");

CREATE TABLE "BrowserPushSubscription" (
    "endpoint" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    CONSTRAINT "BrowserPushSubscription_pkey" PRIMARY KEY ("endpoint"),
    CONSTRAINT "BrowserPushSubscription_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "BrowserPushSubscription_userId_idx" ON "BrowserPushSubscription"("userId");
