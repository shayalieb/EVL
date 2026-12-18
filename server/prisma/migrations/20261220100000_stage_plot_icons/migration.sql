-- CreateTable
CREATE TABLE "StagePlotIcon" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "svg" TEXT NOT NULL,
    "defaultWidthFt" DOUBLE PRECISION,
    "defaultDepthFt" DOUBLE PRECISION,
    "linearKind" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "source" TEXT NOT NULL DEFAULT 'system',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StagePlotIcon_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StagePlotIcon_category_sortOrder_idx" ON "StagePlotIcon"("category", "sortOrder");
