-- Contacts Resend rejected during a sync, so one bad address doesn't stop the rest.
ALTER TABLE "MarketingContact" ADD COLUMN "syncError" TEXT;
