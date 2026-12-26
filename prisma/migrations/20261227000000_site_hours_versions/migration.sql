-- CreateTable
CREATE TABLE "SiteHoursVersion" (
    "version" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteHoursVersion_pkey" PRIMARY KEY ("version")
);

-- Hours used to be kept in one setting, without history. Carry them over.
INSERT INTO "SiteHoursVersion" ("version", "data", "createdAt")
SELECT 1, "value"::jsonb, "updatedAt" FROM "Setting" WHERE "key" = 'siteHours';
