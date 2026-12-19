-- Whatnot username for the giveaway's Whatnot step. New nullable columns only; existing rows untouched.
ALTER TABLE "Entrant" ADD COLUMN "whatnotUsername" TEXT;
ALTER TABLE "Entrant" ADD COLUMN "whatnotUsernameKey" TEXT;
ALTER TABLE "Entrant" ADD COLUMN "whatnotShop" TEXT;
ALTER TABLE "Entrant" ADD COLUMN "whatnotCheck" TEXT;
ALTER TABLE "Entrant" ADD COLUMN "whatnotCheckNote" TEXT;
ALTER TABLE "Entrant" ADD COLUMN "whatnotCheckedAt" TIMESTAMP(3);

-- One Whatnot username per shop (NULLs don't collide, so rows without a username are unaffected).
CREATE UNIQUE INDEX "Entrant_whatnotShop_whatnotUsernameKey_key" ON "Entrant"("whatnotShop", "whatnotUsernameKey");
