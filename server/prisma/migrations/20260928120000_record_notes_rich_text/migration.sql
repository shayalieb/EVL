-- AlterTable
ALTER TABLE "ClientNote" ADD COLUMN "bodyHtml" TEXT;

-- CreateTable
CREATE TABLE "RecordNote" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "authorUserId" TEXT,
    "authorName" TEXT,
    "type" TEXT NOT NULL DEFAULT 'general',
    "body" TEXT NOT NULL,
    "bodyHtml" TEXT,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RecordNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RecordNote_accountId_entityType_entityId_createdAt_idx" ON "RecordNote"("accountId", "entityType", "entityId", "createdAt");

-- CreateIndex
CREATE INDEX "RecordNote_accountId_createdAt_idx" ON "RecordNote"("accountId", "createdAt");

-- AddForeignKey
ALTER TABLE "RecordNote" ADD CONSTRAINT "RecordNote_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
