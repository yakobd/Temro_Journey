import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ACTION_PERMISSIONS,
  PAGE_PERMISSIONS,
  can,
  canDo,
  canOpen,
  resolveRole,
  summaryChatIds,
  type AdminAction,
  type AdminPage,
  type AdminRole,
} from "./permissions";

const OWNER_ID = 111;
const OWNERS = [OWNER_ID];

const owner = resolveRole(OWNER_ID, OWNERS, null);
// Added on the dashboard with the defaults: edits programs, sends nothing.
const editor = resolveRole(222, OWNERS, { canEditPrograms: true, canSendMessages: false, receivesSummaries: false });
// Sends messages but does not edit programs.
const messenger = resolveRole(333, OWNERS, { canEditPrograms: false, canSendMessages: true, receivesSummaries: true });
// Removed from the dashboard: no AdminUser row any more.
const removed = resolveRole(444, OWNERS, null);

const ROLES: Record<string, AdminRole | null> = { owner, editor, messenger, removed };

/** Who may open each page: owner, editor, messenger, removed. */
const PAGES: Record<AdminPage, [boolean, boolean, boolean, boolean]> = {
  "/admin": [true, true, true, false],
  "/admin/events/[slug]": [true, true, false, false],
  "/admin/events/new": [true, true, false, false],
  "/admin/months": [true, true, false, false],
  "/admin/stats": [true, true, true, false],
  "/admin/subscribers": [true, true, true, false],
  "/admin/subscribers/[id]": [true, true, true, false],
  "/admin/messages": [true, false, true, false],
  "/admin/messages/new": [true, false, true, false],
  "/admin/inbox": [true, false, true, false],
  "/admin/admins": [true, false, false, false],
};

const ACTIONS: Record<AdminAction, [boolean, boolean, boolean, boolean]> = {
  saveEvent: [true, true, false, false],
  createEvent: [true, true, false, false],
  saveMonthTheme: [true, true, false, false],
  uploadPhoto: [true, true, false, false],
  uploadGalleryPhoto: [true, true, false, false],
  saveGalleryCaption: [true, true, false, false],
  moveGalleryPhoto: [true, true, false, false],
  deleteGalleryPhoto: [true, true, false, false],
  queueBroadcast: [true, false, true, false],
  cancelBroadcast: [true, false, true, false],
  replyToInbox: [true, false, true, false],
  setInboxDone: [true, false, true, false],
  // Only owners turn the inbox on or off, even admins who may answer it.
  setInboxEnabled: [true, false, false, false],
  addAdmin: [true, false, false, false],
  saveAdminPermissions: [true, false, false, false],
  removeAdmin: [true, false, false, false],
};

describe("roles", () => {
  it("owners come from ADMIN_CHAT_IDS, whatever the database says", () => {
    expect(owner).toEqual({ kind: "owner" });
    expect(resolveRole(OWNER_ID, OWNERS, { canEditPrograms: false, canSendMessages: false, receivesSummaries: false })).toEqual({ kind: "owner" });
  });

  it("admins carry their own permissions; without a row there is no role", () => {
    expect(editor).toMatchObject({ kind: "admin", canEditPrograms: true, canSendMessages: false });
    expect(removed).toBeNull();
    expect(resolveRole(0, OWNERS, { canEditPrograms: true, canSendMessages: true, receivesSummaries: true })).toBeNull();
  });
});

describe("permissions per page and action", () => {
  const names = Object.keys(ROLES);
  for (const [page, expected] of Object.entries(PAGES) as [AdminPage, boolean[]][]) {
    it(`page ${page}`, () => {
      expect(names.map((n) => canOpen(ROLES[n], page))).toEqual(expected);
    });
  }
  for (const [action, expected] of Object.entries(ACTIONS) as [AdminAction, boolean[]][]) {
    it(`action ${action}`, () => {
      expect(names.map((n) => canDo(ROLES[n], action))).toEqual(expected);
    });
  }

  it("covers every page and action in the tables", () => {
    expect(Object.keys(PAGES).sort()).toEqual(Object.keys(PAGE_PERMISSIONS).sort());
    expect(Object.keys(ACTIONS).sort()).toEqual(Object.keys(ACTION_PERMISSIONS).sort());
  });

  it("only owners see Telegram ids, manage admins and change settings", () => {
    for (const p of ["seeTelegramIds", "manageAdmins", "manageSettings"] as const) {
      expect(can(owner, p)).toBe(true);
      expect(can(editor, p)).toBe(false);
      expect(can(messenger, p)).toBe(false);
      expect(can(removed, p)).toBe(false);
    }
  });
});

describe("summary recipients", () => {
  it("every owner, plus admins who asked, each once", () => {
    expect(
      summaryChatIds(
        [1, 2],
        [
          { telegramUserId: 3, receivesSummaries: true },
          { telegramUserId: 4, receivesSummaries: false },
          { telegramUserId: 2, receivesSummaries: true },
        ],
      ),
    ).toEqual([1, 2, 3]);
  });
});

// ---------------------------------------------------------------------------
// The code checks those permissions: every admin page calls requirePage() with its own route,
// and every server action and admin API route calls adminFor() with its own action.

const APP = join(process.cwd(), "src", "app");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

describe("every admin route checks its permission on each request", () => {
  const pages = files(join(APP, "admin")).filter((f) => f.endsWith(`${sep}page.tsx`));
  // Sign-in pages are for people who are not signed in yet.
  const open = new Set(["/admin/signin", "/admin/login"]);

  it("finds the admin pages", () => {
    expect(pages.length).toBeGreaterThanOrEqual(Object.keys(PAGE_PERMISSIONS).length);
  });

  for (const file of pages) {
    const route = "/" + relative(APP, file).split(sep).slice(0, -1).join("/");
    if (open.has(route)) continue;
    it(`${route} calls requirePage("${route}")`, () => {
      expect(Object.keys(PAGE_PERMISSIONS)).toContain(route);
      expect(readFileSync(file, "utf8")).toContain(`requirePage("${route}")`);
    });
  }

  // Every server-action file of the admin pages: actions.ts and *-actions.ts.
  const actionFiles = files(join(APP, "admin")).filter((f) => /(^|[\\/-])actions\.ts$/.test(f));
  const source = actionFiles.map((f) => readFileSync(f, "utf8")).join("\n");
  // Checked by the upload routes themselves, below.
  const routeActions = new Set(["uploadPhoto", "uploadGalleryPhoto"]);

  it("finds the server-action files", () => {
    expect(actionFiles.length).toBeGreaterThanOrEqual(4);
  });

  for (const action of Object.keys(ACTION_PERMISSIONS).filter((a) => !routeActions.has(a))) {
    it(`server action ${action} calls adminFor("${action}")`, () => {
      const body = source.slice(source.indexOf(`export async function ${action}(`));
      expect(body.length).toBeLessThan(source.length);
      const firstLines = body.split("\n").slice(0, 3).join("\n");
      expect(firstLines).toContain(`adminFor("${action}")`);
    });
  }

  it("no exported server action skips the check", () => {
    const exported = [...source.matchAll(/export async function (\w+)\(/g)].map((m) => m[1]);
    const unchecked = exported.filter((a) => !(a in ACTION_PERMISSIONS));
    // login and logout are for signing in and out.
    expect(unchecked.sort()).toEqual(["login", "logout"]);
  });

  it("the photo upload routes check their own action", () => {
    expect(readFileSync(join(APP, "api", "admin", "photo", "route.ts"), "utf8")).toContain('adminFor("uploadPhoto")');
    expect(readFileSync(join(APP, "api", "admin", "gallery", "route.ts"), "utf8")).toContain('adminFor("uploadGalleryPhoto")');
  });

  it("every admin API route checks a permission", () => {
    for (const file of files(join(APP, "api", "admin")).filter((f) => f.endsWith("route.ts"))) {
      expect(readFileSync(file, "utf8"), file).toMatch(/adminFor\("\w+"\)/);
    }
  });
});
