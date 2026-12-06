-- Programs of several days: the last day (Addis date); NULL for a one-day program.
ALTER TABLE "Event" ADD COLUMN "endDate" DATE;

-- Stop numbers now follow the date order of the published programs, so "order" is no longer
-- read or written. A default lets new programs be created without it, while the previous
-- release (which still reads it) keeps running after a rollback.
ALTER TABLE "Event" ALTER COLUMN "order" SET DEFAULT 0;
