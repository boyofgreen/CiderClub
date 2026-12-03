-- Newsletter for regular customers: contacts synced from Square, sent through Resend Broadcasts.
ALTER TABLE "Campaign" ADD COLUMN "resendBroadcastId" TEXT;

CREATE TABLE "MarketingContact" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "firstName" TEXT,
    "lastName" TEXT,
    "squareCustomerId" TEXT,
    "squareSubscribed" BOOLEAN NOT NULL DEFAULT true,
    "unsubscribed" BOOLEAN NOT NULL DEFAULT false,
    "unsubscribedAt" TIMESTAMP(3),
    "unsubscribeReason" TEXT,
    "inResend" BOOLEAN NOT NULL DEFAULT false,
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketingContact_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MarketingContact_email_key" ON "MarketingContact"("email");
