-- A venue can remember its stage (size, shape, audience side) for stage plots.
ALTER TABLE "Venue" ADD COLUMN "stage" JSONB;
