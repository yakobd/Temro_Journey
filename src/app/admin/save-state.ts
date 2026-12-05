import type { FormField } from "@/lib/admin/event-form";

/** Result of saving the program form (useActionState). */
export interface SaveState {
  status: "idle" | "saved" | "unchanged" | "error";
  message: string | null;
  errors: Partial<Record<FormField, string>>;
  /** The program's updatedAt after a save: the form sends it back to detect a conflicting edit. */
  version: string | null;
  /** Bumps on every save, so the form can tell repeated results apart. */
  savedAt: number;
}

export const INITIAL_SAVE_STATE: SaveState = { status: "idle", message: null, errors: {}, version: null, savedAt: 0 };
