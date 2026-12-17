ALTER TABLE "StagePlotLibraryChannel" ADD COLUMN "splitTo" TEXT, ADD COLUMN "talkback" TEXT;
ALTER TABLE "StagePlotLibraryBacklineItem" ADD COLUMN "fragile" BOOLEAN NOT NULL DEFAULT false;
