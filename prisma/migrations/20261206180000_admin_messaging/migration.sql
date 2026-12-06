-- Admins from the dashboard, the bot's heartbeat, committee messages (broadcasts) and audit
-- entries that are not about a program or a month. Additive only: the previous release still
-- runs on it (its audit entries still name exactly one program or month).

-- AlterTable
ALTER TABLE "AdminAudit" ADD COLUMN     "subject" TEXT;

-- CreateTable
CREATE TABLE "AdminUser" (
    "id" SERIAL NOT NULL,
    "telegramUserId" BIGINT NOT NULL,
    "firstName" TEXT NOT NULL,
    "username" TEXT,
    "canEditPrograms" BOOLEAN NOT NULL DEFAULT true,
    "canSendMessages" BOOLEAN NOT NULL DEFAULT false,
    "receivesSummaries" BOOLEAN NOT NULL DEFAULT false,
    "addedByName" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AdminUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BotHeartbeat" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "at" TIMESTAMPTZ(3) NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "BotHeartbeat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Broadcast" (
    "id" SERIAL NOT NULL,
    "text" TEXT NOT NULL,
    "audience" TEXT NOT NULL,
    "audienceEventId" INTEGER,
    "audienceSubscriberId" INTEGER,
    "button" TEXT,
    "buttonEventId" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "plannedCount" INTEGER NOT NULL,
    "createdByUserId" BIGINT NOT NULL,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMPTZ(3),
    "finishedAt" TIMESTAMPTZ(3),
    "cancelledAt" TIMESTAMPTZ(3),
    "cancelledByName" TEXT,

    CONSTRAINT "Broadcast_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BroadcastDelivery" (
    "id" SERIAL NOT NULL,
    "broadcastId" INTEGER NOT NULL,
    "subscriberId" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "BroadcastDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AdminUser_telegramUserId_key" ON "AdminUser"("telegramUserId");

-- CreateIndex
CREATE INDEX "Broadcast_status_createdAt_idx" ON "Broadcast"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Broadcast_audience_createdAt_idx" ON "Broadcast"("audience", "createdAt");

-- CreateIndex
CREATE INDEX "BroadcastDelivery_broadcastId_status_idx" ON "BroadcastDelivery"("broadcastId", "status");

-- CreateIndex
CREATE INDEX "BroadcastDelivery_subscriberId_idx" ON "BroadcastDelivery"("subscriberId");

-- CreateIndex
CREATE UNIQUE INDEX "BroadcastDelivery_broadcastId_subscriberId_key" ON "BroadcastDelivery"("broadcastId", "subscriberId");

-- CreateIndex
CREATE INDEX "AdminAudit_subject_createdAt_idx" ON "AdminAudit"("subject", "createdAt");

-- AddForeignKey
ALTER TABLE "Broadcast" ADD CONSTRAINT "Broadcast_audienceEventId_fkey" FOREIGN KEY ("audienceEventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Broadcast" ADD CONSTRAINT "Broadcast_audienceSubscriberId_fkey" FOREIGN KEY ("audienceSubscriberId") REFERENCES "Subscriber"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Broadcast" ADD CONSTRAINT "Broadcast_buttonEventId_fkey" FOREIGN KEY ("buttonEventId") REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BroadcastDelivery" ADD CONSTRAINT "BroadcastDelivery_broadcastId_fkey" FOREIGN KEY ("broadcastId") REFERENCES "Broadcast"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BroadcastDelivery" ADD CONSTRAINT "BroadcastDelivery_subscriberId_fkey" FOREIGN KEY ("subscriberId") REFERENCES "Subscriber"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- An audit entry is about exactly one thing: a program, a month theme, or a subject.
ALTER TABLE "AdminAudit" DROP CONSTRAINT "AdminAudit_subject_check";
ALTER TABLE "AdminAudit" ADD CONSTRAINT "AdminAudit_subject_check" CHECK (num_nonnulls("eventId", "month", "subject") = 1);
ALTER TABLE "AdminAudit" ADD CONSTRAINT "AdminAudit_subject_name_check" CHECK ("subject" IS NULL OR "subject" IN ('admins', 'messages'));

-- One heartbeat row.
ALTER TABLE "BotHeartbeat" ADD CONSTRAINT "BotHeartbeat_single_row_check" CHECK ("id" = 1);

-- Messages: what the web app may queue and the bot may record.
ALTER TABLE "Broadcast" ADD CONSTRAINT "Broadcast_text_check" CHECK (char_length("text") BETWEEN 1 AND 1000);
ALTER TABLE "Broadcast" ADD CONSTRAINT "Broadcast_status_check" CHECK ("status" IN ('queued', 'sending', 'done', 'cancelled'));
ALTER TABLE "Broadcast" ADD CONSTRAINT "Broadcast_audience_check" CHECK (
  "audience" IN ('all', 'event', 'person')
  AND (("audience" = 'event') = ("audienceEventId" IS NOT NULL))
  -- A one-person message keeps its history after that person used /forget (subscriber set null).
  AND ("audience" = 'person' OR "audienceSubscriberId" IS NULL)
);
ALTER TABLE "Broadcast" ADD CONSTRAINT "Broadcast_button_check" CHECK (
  ("button" IS NULL OR "button" IN ('event', 'map')) AND (("button" = 'event') = ("buttonEventId" IS NOT NULL))
);
ALTER TABLE "BroadcastDelivery" ADD CONSTRAINT "BroadcastDelivery_status_check" CHECK ("status" IN ('pending', 'sending', 'sent', 'failed', 'blocked'));
