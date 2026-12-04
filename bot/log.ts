/** Timestamped console logging for the bot process (PM2 keeps the output in production). */

function line(level: string, args: unknown[]): unknown[] {
  return [new Date().toISOString(), level, ...args];
}

export const log = {
  info: (...args: unknown[]) => console.log(...line("INFO ", args)),
  warn: (...args: unknown[]) => console.warn(...line("WARN ", args)),
  error: (...args: unknown[]) => console.error(...line("ERROR", args)),
};
