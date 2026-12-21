-- CreateTable
CREATE TABLE "ContractorGoogleConnection" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "contractorId" TEXT NOT NULL,
    "accessTokenEncrypted" TEXT NOT NULL,
    "refreshTokenEncrypted" TEXT,
    "accessTokenExpiresAt" TIMESTAMP(3) NOT NULL,
    "calendarId" TEXT,
    "timeZone" TEXT,
    "syncedEventIds" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'active',
    "lastError" TEXT,
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContractorGoogleConnection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ContractorGoogleConnection_accountId_contractorId_key" ON "ContractorGoogleConnection"("accountId", "contractorId");

-- AddForeignKey
ALTER TABLE "ContractorGoogleConnection" ADD CONSTRAINT "ContractorGoogleConnection_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
