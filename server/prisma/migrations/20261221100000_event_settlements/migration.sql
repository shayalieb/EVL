ALTER TABLE "Account" ADD COLUMN "settlementDefaults" JSONB NOT NULL DEFAULT '{}';

CREATE TABLE "EventSettlement" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "commissionRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "commissionBase" TEXT NOT NULL DEFAULT 'full',
    "bandFeeCents" INTEGER,
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "snapshot" JSONB,
    "history" JSONB NOT NULL DEFAULT '[]',
    "closedAt" TIMESTAMP(3),
    "closedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventSettlement_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EventSettlement_eventId_key" ON "EventSettlement"("eventId");
CREATE INDEX "EventSettlement_accountId_idx" ON "EventSettlement"("accountId");

ALTER TABLE "EventSettlement" ADD CONSTRAINT "EventSettlement_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EventSettlement" ADD CONSTRAINT "EventSettlement_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backend-only table: no REST-role exposure.
ALTER TABLE "EventSettlement" ENABLE ROW LEVEL SECURITY;
