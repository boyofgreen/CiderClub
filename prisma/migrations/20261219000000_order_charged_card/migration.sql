-- Which card a card-on-file charge actually went to ("Visa •••• 4242"), so staff
-- can see it on the order when a member has more than one card.
ALTER TABLE "Order" ADD COLUMN "chargedCardLabel" TEXT;
