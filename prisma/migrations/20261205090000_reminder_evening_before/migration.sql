-- Fourth reminder: the evening before (offset 1, 18:00 Addis).
ALTER TABLE "ReminderLog" DROP CONSTRAINT "ReminderLog_offsetDays_check";
ALTER TABLE "ReminderLog" ADD CONSTRAINT "ReminderLog_offsetDays_check" CHECK ("offsetDays" IN (14, 7, 3, 1));
