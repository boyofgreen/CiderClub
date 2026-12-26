-- "Mark Picked Up" used to replace BILLED with PICKED_UP, which dropped paid
-- orders from revenue and let them be charged again. pickedUpAt records the pickup.
UPDATE "Order" SET "status" = 'BILLED' WHERE "status" = 'PICKED_UP' AND "billedAt" IS NOT NULL;
