-- AlterTable
ALTER TABLE "InboxMessage" ADD COLUMN "ccAddresses" TEXT[] DEFAULT ARRAY[]::TEXT[];
