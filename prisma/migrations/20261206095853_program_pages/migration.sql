-- Program pages (milestone 2): public intro, content and goals per program, month themes,
-- and audit entries for month themes. Additive only: the previous release still runs on it.

-- AlterTable
ALTER TABLE "AdminAudit" ADD COLUMN     "month" INTEGER,
ALTER COLUMN "eventId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "content" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "goals" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "intro" TEXT;

-- CreateTable
CREATE TABLE "MonthTheme" (
    "month" INTEGER NOT NULL,
    "name" TEXT,
    "purpose" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "MonthTheme_pkey" PRIMARY KEY ("month")
);

-- CreateIndex
CREATE INDEX "AdminAudit_month_createdAt_idx" ON "AdminAudit"("month", "createdAt");

-- AddForeignKey
ALTER TABLE "AdminAudit" ADD CONSTRAINT "AdminAudit_month_fkey" FOREIGN KEY ("month") REFERENCES "MonthTheme"("month") ON DELETE CASCADE ON UPDATE CASCADE;

-- Ethiopian months only: 1 = መስከረም … 13 = ጳጉሜ.
ALTER TABLE "MonthTheme" ADD CONSTRAINT "MonthTheme_month_check" CHECK ("month" BETWEEN 1 AND 13);

-- An audit entry is about exactly one thing: a program or a month theme.
ALTER TABLE "AdminAudit" ADD CONSTRAINT "AdminAudit_subject_check" CHECK (("eventId" IS NULL) <> ("month" IS NULL));
