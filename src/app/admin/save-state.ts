import type { FormField } from "@/lib/admin/event-form";
import type { MonthThemeField } from "@/lib/admin/month-theme-form";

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

/** Result of saving one month theme. */
export interface MonthSaveState {
  status: "idle" | "saved" | "unchanged" | "error";
  message: string | null;
  errors: Partial<Record<MonthThemeField, string>>;
  /** The theme's updatedAt after a save ("" while it has never been saved) */
  version: string | null;
  savedAt: number;
}

export const INITIAL_MONTH_SAVE_STATE: MonthSaveState = { status: "idle", message: null, errors: {}, version: null, savedAt: 0 };
