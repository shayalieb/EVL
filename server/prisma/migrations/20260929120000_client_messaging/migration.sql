-- AlterTable
ALTER TABLE "Client"
  ADD COLUMN "smsConsentStatus" TEXT NOT NULL DEFAULT 'unknown',
  ADD COLUMN "smsConsentedAt" TIMESTAMP(3),
  ADD COLUMN "smsOptedOutAt" TIMESTAMP(3),
  ADD COLUMN "whatsappConsentStatus" TEXT NOT NULL DEFAULT 'unknown',
  ADD COLUMN "whatsappConsentedAt" TIMESTAMP(3),
  ADD COLUMN "whatsappOptedOutAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "InboxThread"
  ADD COLUMN "contactPhone" TEXT,
  ADD COLUMN "channel" TEXT NOT NULL DEFAULT 'email';

-- AlterTable
ALTER TABLE "InboxMessage"
  ADD COLUMN "channel" TEXT NOT NULL DEFAULT 'email',
  ADD COLUMN "sentByUserId" TEXT;

-- AlterTable
ALTER TABLE "MessagingProfile" ADD COLUMN "whatsappSender" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "MessagingProfile_whatsappSender_key" ON "MessagingProfile"("whatsappSender");

-- CreateIndex
CREATE INDEX "InboxThread_accountId_clientId_channel_idx" ON "InboxThread"("accountId", "clientId", "channel");

-- Backend-only table: no REST-role exposure. (RecordNote shipped without this.)
ALTER TABLE "RecordNote" ENABLE ROW LEVEL SECURITY;
