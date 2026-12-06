/** Result of queueing a message (useActionState). On success the action redirects instead. */
export interface ComposeState {
  status: "idle" | "error";
  message: string | null;
}

export const INITIAL_COMPOSE_STATE: ComposeState = { status: "idle", message: null };
