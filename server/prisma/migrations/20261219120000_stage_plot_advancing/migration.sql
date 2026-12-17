-- Advancing checklist for a stage plot (what has been confirmed with the venue).
ALTER TABLE "StagePlot" ADD COLUMN "advancing" JSONB NOT NULL DEFAULT '{}';
