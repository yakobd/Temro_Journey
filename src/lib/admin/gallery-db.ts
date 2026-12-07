import "server-only";

import type { Prisma } from "../../generated/prisma/client";
import type { AuditChange } from "./event-form";
import { galleryAudit } from "./gallery-rules";

/**
 * Record a gallery change in the program's audit log, merged with the same admin's gallery
 * changes of the last ten minutes (src/lib/admin/gallery-rules.ts).
 */
export async function writeGalleryAudit(
  tx: Prisma.TransactionClient,
  eventId: number,
  admin: { uid: number; name: string },
  change: AuditChange,
): Promise<void> {
  const latest = await tx.adminAudit.findFirst({ where: { eventId }, orderBy: { createdAt: "desc" } });
  const write = galleryAudit(
    latest && {
      id: latest.id,
      telegramUserId: Number(latest.telegramUserId),
      createdAt: latest.createdAt.getTime(),
      changes: latest.changes as unknown as AuditChange[],
    },
    admin,
    Date.now(),
    change,
  );
  const changes = write.changes as unknown as Prisma.InputJsonValue;
  if (write.kind === "update") await tx.adminAudit.update({ where: { id: write.id }, data: { changes } });
  else await tx.adminAudit.create({ data: { eventId, telegramUserId: BigInt(admin.uid), adminName: admin.name, changes } });
}
