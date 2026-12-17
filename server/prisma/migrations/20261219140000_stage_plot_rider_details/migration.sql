ALTER TABLE "StagePlot" ADD COLUMN "riderNotes" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "StagePlotChannel" ADD COLUMN "splitTo" TEXT, ADD COLUMN "talkback" TEXT;
ALTER TABLE "StagePlotBacklineItem" ADD COLUMN "fragile" BOOLEAN NOT NULL DEFAULT false;
