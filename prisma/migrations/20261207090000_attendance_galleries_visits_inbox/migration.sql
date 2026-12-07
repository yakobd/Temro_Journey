-- "እገኛለሁ" (RSVPs), photo galleries, livestream and recording links, visitor counts, the owners'
-- settings and the optional inbox. Additive only: the previous release still runs on it.

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "liveUrl" TEXT,
ADD COLUMN     "recordingUrl" TEXT,
ADD COLUMN     "showRsvpCount" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Rsvp" (
    "subscriberId" INTEGER NOT NULL,
    "eventId" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Rsvp_pkey" PRIMARY KEY ("subscriberId","eventId")
);

-- CreateTable
CREATE TABLE "GalleryPhoto" (
    "id" SERIAL NOT NULL,
    "eventId" INTEGER NOT NULL,
    "path" TEXT NOT NULL,
    "thumbPath" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "caption" TEXT,
    "position" INTEGER NOT NULL,
    "uploadedByName" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GalleryPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DailyPageView" (
    "day" DATE NOT NULL,
    "path" TEXT NOT NULL,
    "views" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "DailyPageView_pkey" PRIMARY KEY ("day","path")
);

-- CreateTable
CREATE TABLE "DailyVisit" (
    "day" DATE NOT NULL,
    "views" INTEGER NOT NULL DEFAULT 0,
    "uniques" INTEGER NOT NULL DEFAULT 0,
    "telegramViews" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "DailyVisit_pkey" PRIMARY KEY ("day")
);

-- CreateTable
CREATE TABLE "AppSetting" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "inboxEnabled" BOOLEAN NOT NULL DEFAULT false,
    "updatedByName" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AppSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InboxMessage" (
    "id" SERIAL NOT NULL,
    "subscriberId" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "telegramMessageId" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "doneAt" TIMESTAMPTZ(3),
    "doneByName" TEXT,

    CONSTRAINT "InboxMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InboxReply" (
    "id" SERIAL NOT NULL,
    "messageId" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "createdByUserId" BIGINT NOT NULL,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "sentAt" TIMESTAMPTZ(3),

    CONSTRAINT "InboxReply_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Rsvp_eventId_idx" ON "Rsvp"("eventId");

-- CreateIndex
CREATE INDEX "GalleryPhoto_eventId_position_idx" ON "GalleryPhoto"("eventId", "position");

-- CreateIndex
CREATE INDEX "InboxMessage_createdAt_idx" ON "InboxMessage"("createdAt");

-- CreateIndex
CREATE INDEX "InboxMessage_subscriberId_createdAt_idx" ON "InboxMessage"("subscriberId", "createdAt");

-- CreateIndex
CREATE INDEX "InboxReply_status_createdAt_idx" ON "InboxReply"("status", "createdAt");

-- CreateIndex
CREATE INDEX "InboxReply_messageId_idx" ON "InboxReply"("messageId");

-- AddForeignKey
ALTER TABLE "Rsvp" ADD CONSTRAINT "Rsvp_subscriberId_fkey" FOREIGN KEY ("subscriberId") REFERENCES "Subscriber"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rsvp" ADD CONSTRAINT "Rsvp_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GalleryPhoto" ADD CONSTRAINT "GalleryPhoto_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InboxMessage" ADD CONSTRAINT "InboxMessage_subscriberId_fkey" FOREIGN KEY ("subscriberId") REFERENCES "Subscriber"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InboxReply" ADD CONSTRAINT "InboxReply_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "InboxMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;



-- Links are https only (the hosts are checked by the app: src/lib/media-links.ts).
ALTER TABLE "Event" ADD CONSTRAINT "Event_liveUrl_check" CHECK ("liveUrl" IS NULL OR ("liveUrl" LIKE 'https://%' AND char_length("liveUrl") <= 500));
ALTER TABLE "Event" ADD CONSTRAINT "Event_recordingUrl_check" CHECK ("recordingUrl" IS NULL OR ("recordingUrl" LIKE 'https://%' AND char_length("recordingUrl") <= 500));

ALTER TABLE "GalleryPhoto" ADD CONSTRAINT "GalleryPhoto_position_check" CHECK ("position" >= 0);
ALTER TABLE "GalleryPhoto" ADD CONSTRAINT "GalleryPhoto_caption_check" CHECK ("caption" IS NULL OR char_length("caption") BETWEEN 1 AND 300);

ALTER TABLE "DailyPageView" ADD CONSTRAINT "DailyPageView_views_check" CHECK ("views" >= 0);
ALTER TABLE "DailyVisit" ADD CONSTRAINT "DailyVisit_counts_check" CHECK ("views" >= 0 AND "uniques" >= 0 AND "telegramViews" >= 0);

-- One settings row.
ALTER TABLE "AppSetting" ADD CONSTRAINT "AppSetting_single_row_check" CHECK ("id" = 1);

ALTER TABLE "InboxMessage" ADD CONSTRAINT "InboxMessage_text_check" CHECK (char_length("text") BETWEEN 1 AND 4000);
ALTER TABLE "InboxReply" ADD CONSTRAINT "InboxReply_text_check" CHECK (char_length("text") BETWEEN 1 AND 1000);
ALTER TABLE "InboxReply" ADD CONSTRAINT "InboxReply_status_check" CHECK ("status" IN ('queued', 'sending', 'sent', 'failed', 'blocked'));

-- Audit entries about the owners' settings (subject "settings").
ALTER TABLE "AdminAudit" DROP CONSTRAINT "AdminAudit_subject_name_check";
ALTER TABLE "AdminAudit" ADD CONSTRAINT "AdminAudit_subject_name_check" CHECK ("subject" IS NULL OR "subject" IN ('admins', 'messages', 'settings'));
