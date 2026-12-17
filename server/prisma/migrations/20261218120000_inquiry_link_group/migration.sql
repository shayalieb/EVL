-- The managed group an inquiry was received for, carried onto the booking it creates.
ALTER TABLE "InquiryLink" ADD COLUMN "groupId" TEXT;
