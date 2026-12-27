-- CreateTable
CREATE TABLE "Tap" (
    "number" INTEGER NOT NULL,
    "productId" TEXT,
    "name" TEXT,
    "note" TEXT,
    "tappedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tap_pkey" PRIMARY KEY ("number")
);

-- AddForeignKey
ALTER TABLE "Tap" ADD CONSTRAINT "Tap_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;
