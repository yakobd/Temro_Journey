import { describe, expect, it } from "vitest";
import { addisInstant } from "../src/lib/ethiopian-date";
import { dueReminders, groupBySendTime, type DueEvent, type DueLog, type DueSubscriber, type DueSubscription } from "./due";

/** Instant for a wall-clock time in Addis Ababa. */
const addis = (month: number, day: number, hour = 0, minute = 0, year = 2026) =>
  addisInstant({ year, month, day }, hour, minute);

// እሑድ ታኅሣሥ ፲፩ = Sunday 2026-12-20, 09:30 Addis. Its reminders: Dec 6, Dec 13 (Sundays), Dec 17 (Thursday)
// at 09:00, and Saturday Dec 19 at 18:00 (the evening before).
const ZEMA: DueEvent = { id: 3, startsAt: addis(12, 20, 9, 30), published: true };
// One week later: Sunday 2026-12-27.
const RUN: DueEvent = { id: 4, startsAt: addis(12, 27, 9, 30), published: true };

const EARLY = addis(11, 1); // subscribed long before any send time
const sub = (id: number, extra: Partial<DueSubscriber> = {}): DueSubscriber => ({
  id,
  active: true,
  subscribedAll: false,
  subscribedAllAt: null,
  ...extra,
});
const subscription = (subscriberId: number, eventId: number, createdAt = EARLY): DueSubscription => ({
  subscriberId,
  eventId,
  createdAt,
});

function run(
  now: number,
  {
    events = [ZEMA],
    subscribers = [sub(1)],
    subscriptions = [subscription(1, ZEMA.id)],
    logs = [] as DueLog[],
  }: {
    events?: DueEvent[];
    subscribers?: DueSubscriber[];
    subscriptions?: DueSubscription[];
    logs?: DueLog[];
  } = {},
) {
  return dueReminders(events, subscribers, subscriptions, logs, now);
}

const summary = (list: { subscriberId: number; eventId: number; offsetDays: number }[]) =>
  list.map((r) => `${r.subscriberId}/${r.eventId}/${r.offsetDays}`);

describe("send time and catch-up window", () => {
  it("a normal day: due at 09:00 exactly", () => {
    const { due, missed } = run(addis(12, 6, 9, 0));
    expect(summary(due)).toEqual(["1/3/14"]);
    expect(due[0].at).toBe(Date.UTC(2026, 11, 6, 6, 0));
    expect(missed).toEqual([]);
  });

  it("nothing before 09:00", () => {
    expect(run(addis(12, 6, 8, 59))).toEqual({ due: [], missed: [] });
  });

  it("bot down until 11:00: still sent that day", () => {
    expect(summary(run(addis(12, 6, 11, 0)).due)).toEqual(["1/3/14"]);
  });

  it("the 21:00 run is the last chance", () => {
    expect(summary(run(addis(12, 6, 21, 0)).due)).toEqual(["1/3/14"]);
  });

  it("bot down until 22:00: skipped and reported as missed, not sent", () => {
    const { due, missed } = run(addis(12, 6, 22, 0));
    expect(due).toEqual([]);
    expect(summary(missed)).toEqual(["1/3/14"]);
  });

  it("never sends the 14-day reminder on a later day (bot down for days)", () => {
    for (const day of [7, 8, 12]) {
      expect(run(addis(12, day, 10, 0))).toEqual({ due: [], missed: [] });
    }
  });

  it("finds the 7-day and the 3-day (Thursday) reminders on their days", () => {
    expect(summary(run(addis(12, 13, 9, 0)).due)).toEqual(["1/3/7"]);
    expect(summary(run(addis(12, 17, 9, 30)).due)).toEqual(["1/3/3"]);
  });

  it("sends each reminder once: a logged one is not due again", () => {
    const logs = [{ subscriberId: 1, eventId: ZEMA.id, offsetDays: 14 }];
    expect(run(addis(12, 6, 9, 30), { logs })).toEqual({ due: [], missed: [] });
  });

  it("lists several reminders on the same day, earliest event first", () => {
    const { due } = run(addis(12, 13, 9, 0), {
      events: [RUN, ZEMA],
      subscriptions: [subscription(1, ZEMA.id), subscription(1, RUN.id)],
    });
    expect(summary(due)).toEqual(["1/3/7", "1/4/14"]);
  });
});

describe("the evening-before reminder", () => {
  it("is due at 18:00 the day before, not earlier", () => {
    expect(run(addis(12, 19, 9, 0))).toEqual({ due: [], missed: [] });
    expect(run(addis(12, 19, 17, 59))).toEqual({ due: [], missed: [] });
    const { due } = run(addis(12, 19, 18, 0));
    expect(summary(due)).toEqual(["1/3/1"]);
    expect(due[0].at).toBe(Date.UTC(2026, 11, 19, 15, 0));
  });

  it("catches up until 21:00, then counts as missed", () => {
    expect(summary(run(addis(12, 19, 20, 30)).due)).toEqual(["1/3/1"]);
    expect(summary(run(addis(12, 19, 21, 0)).due)).toEqual(["1/3/1"]);
    const { due, missed } = run(addis(12, 19, 22, 0));
    expect(due).toEqual([]);
    expect(summary(missed)).toEqual(["1/3/1"]);
  });

  it("is never sent on the program day itself", () => {
    expect(run(addis(12, 20, 9, 0))).toEqual({ due: [], missed: [] });
  });

  it("subscribed two days before: only the evening-before reminder, and it comes", () => {
    const subscriptions = [subscription(1, ZEMA.id, addis(12, 18, 12, 0))];
    expect(run(addis(12, 18, 21, 0), { subscriptions })).toEqual({ due: [], missed: [] }); // the 3-day one is not owed
    expect(summary(run(addis(12, 19, 18, 0), { subscriptions }).due)).toEqual(["1/3/1"]);
  });

  it("'all' turned on the morning before still gets it", () => {
    const subscribers = [sub(1, { subscribedAll: true, subscribedAllAt: addis(12, 19, 10, 0) })];
    expect(summary(run(addis(12, 19, 18, 0), { subscribers, subscriptions: [] }).due)).toEqual(["1/3/1"]);
  });

  it("subscribed after 18:00 the evening before: nothing", () => {
    const subscriptions = [subscription(1, ZEMA.id, addis(12, 19, 18, 30))];
    expect(run(addis(12, 19, 19, 0), { subscriptions })).toEqual({ due: [], missed: [] });
  });
});

describe("who is eligible", () => {
  it("subscribed after the 14-day send time: no 14-day reminder, but the 7-day one comes", () => {
    const subscriptions = [subscription(1, ZEMA.id, addis(12, 6, 9, 5))];
    expect(run(addis(12, 6, 11, 0), { subscriptions })).toEqual({ due: [], missed: [] });
    expect(run(addis(12, 6, 22, 0), { subscriptions })).toEqual({ due: [], missed: [] }); // not "missed" either
    expect(summary(run(addis(12, 13, 9, 0), { subscriptions }).due)).toEqual(["1/3/7"]);
  });

  it("subscribed exactly at the send time does not count as before", () => {
    const subscriptions = [subscription(1, ZEMA.id, addis(12, 6, 9, 0))];
    expect(run(addis(12, 6, 9, 30), { subscriptions }).due).toEqual([]);
  });

  it("subscribedAll covers every published event, from subscribedAllAt on", () => {
    const subscribers = [sub(1, { subscribedAll: true, subscribedAllAt: EARLY })];
    const { due } = run(addis(12, 13, 9, 0), { events: [ZEMA, RUN], subscribers, subscriptions: [] });
    expect(summary(due)).toEqual(["1/3/7", "1/4/14"]);
  });

  it("subscribedAll turned on after the send time does not send it", () => {
    const subscribers = [sub(1, { subscribedAll: true, subscribedAllAt: addis(12, 13, 10, 0) })];
    expect(run(addis(12, 13, 11, 0), { subscribers, subscriptions: [] }).due).toEqual([]);
  });

  it("subscribedAll without a timestamp is not trusted", () => {
    const subscribers = [sub(1, { subscribedAll: true, subscribedAllAt: null })];
    expect(run(addis(12, 13, 9, 0), { subscribers, subscriptions: [] }).due).toEqual([]);
  });

  it("an earlier single subscription counts even if 'all' came later", () => {
    const subscribers = [sub(1, { subscribedAll: true, subscribedAllAt: addis(12, 13, 10, 0) })];
    const subscriptions = [subscription(1, ZEMA.id, EARLY)];
    expect(summary(run(addis(12, 13, 11, 0), { subscribers, subscriptions }).due)).toEqual(["1/3/7"]);
  });

  it("unsubscribed with /stop: nothing is sent", () => {
    const subscribers = [sub(1, { active: false })];
    expect(run(addis(12, 6, 9, 0), { subscribers })).toEqual({ due: [], missed: [] });
  });

  it("only the subscribers of that event", () => {
    const subscribers = [sub(1), sub(2)];
    const subscriptions = [subscription(2, RUN.id)];
    expect(run(addis(12, 6, 9, 0), { subscribers, subscriptions }).due).toEqual([]);
  });

  it("a program added later reaches everyone on 'all programs', with no new subscription", () => {
    // The committee adds the Timket exhibition (Monday 2027-01-18) on Dec 6, long after these people chose "all".
    const TIMKET: DueEvent = { id: 15, startsAt: addis(1, 18, 9, 30, 2027), published: true };
    const subscribers = [sub(1, { subscribedAll: true, subscribedAllAt: EARLY }), sub(2)];
    const subscriptions = [subscription(2, ZEMA.id)];
    const on = (month: number, day: number, hour: number, year = 2027) =>
      summary(run(addis(month, day, hour, 0, year), { events: [ZEMA, TIMKET], subscribers, subscriptions }).due);
    expect(on(1, 4, 9)).toEqual(["1/15/14"]);
    expect(on(1, 11, 9)).toEqual(["1/15/7"]);
    expect(on(1, 15, 9)).toEqual(["1/15/3"]);
    expect(on(1, 17, 18)).toEqual(["1/15/1"]);
  });

  it("a program of two days: every reminder counts to the first day, none on the second", () => {
    const TIMKET: DueEvent = { id: 15, startsAt: addis(1, 18, 9, 30, 2027), published: true };
    const subscriptions = [subscription(1, TIMKET.id)];
    const at = (day: number, hour: number) => summary(run(addis(1, day, hour, 0, 2027), { events: [TIMKET], subscriptions }).due);
    expect(at(17, 18)).toEqual(["1/15/1"]);
    expect(at(18, 18)).toEqual([]);
  });

  it("subscribed to one program that is then unpublished: no message, the reminders just stop", () => {
    const hidden = { ...ZEMA, published: false };
    expect(run(addis(12, 13, 9, 0), { events: [hidden] })).toEqual({ due: [], missed: [] });
  });

  it("unpublished event: nothing is sent, even under subscribedAll", () => {
    const hidden = { ...ZEMA, published: false };
    const subscribers = [sub(1, { subscribedAll: true, subscribedAllAt: EARLY })];
    expect(run(addis(12, 6, 9, 0), { events: [hidden], subscribers })).toEqual({ due: [], missed: [] });
  });
});

describe("event date changed after a reminder was sent", () => {
  // The 14-day reminder went out on Dec 6 for Dec 20; then the program moved a week later, to Dec 27.
  const moved = { ...ZEMA, startsAt: addis(12, 27, 9, 30) };
  const logs = [{ subscriberId: 1, eventId: ZEMA.id, offsetDays: 14 }];

  it("does not send the 14-day reminder again for the new date", () => {
    expect(run(addis(12, 13, 9, 0), { events: [moved], logs })).toEqual({ due: [], missed: [] });
  });

  it("sends the remaining reminders on the new schedule", () => {
    expect(summary(run(addis(12, 20, 9, 0), { events: [moved], logs }).due)).toEqual(["1/3/7"]);
    expect(summary(run(addis(12, 24, 9, 0), { events: [moved], logs }).due)).toEqual(["1/3/3"]);
  });

  it("no longer sends on the old dates", () => {
    expect(run(addis(12, 17, 9, 0), { events: [moved], logs }).due).toEqual([]);
  });
});

describe("groupBySendTime: one message per subscriber and send time", () => {
  const twoSundays = { events: [RUN, ZEMA], subscriptions: [subscription(1, ZEMA.id), subscription(1, RUN.id)] };
  const batches = (list: ReturnType<typeof groupBySendTime>) =>
    list.map((b) => `${b.subscriberId}@${b.at}: ${summary(b.reminders).join(" + ")}`);

  it("two reminders at the same time go in one message, soonest program first", () => {
    const now = addis(12, 13, 9, 0);
    const { due } = run(now, twoSundays);
    expect(batches(groupBySendTime(due))).toEqual([`1@${addis(12, 13, 9, 0)}: 1/3/7 + 1/4/14`]);
  });

  it("one already sent: the other goes alone", () => {
    const logs = [{ subscriberId: 1, eventId: RUN.id, offsetDays: 14 }];
    const { due } = run(addis(12, 13, 9, 30), { ...twoSundays, logs });
    expect(batches(groupBySendTime(due))).toEqual([`1@${addis(12, 13, 9, 0)}: 1/3/7`]);
  });

  it("each subscriber gets their own message", () => {
    const subscribers = [sub(1), sub(2)];
    const subscriptions = [...twoSundays.subscriptions, subscription(2, RUN.id)];
    const { due } = run(addis(12, 13, 9, 0), { events: [RUN, ZEMA], subscribers, subscriptions });
    expect(batches(groupBySendTime(due))).toEqual([`1@${addis(12, 13, 9, 0)}: 1/3/7 + 1/4/14`, `2@${addis(12, 13, 9, 0)}: 2/4/14`]);
  });

  it("different send times stay separate messages (a 09:00 caught up at 18:00)", () => {
    const at9 = addis(12, 19, 9, 0);
    const at18 = addis(12, 19, 18, 0);
    const list = groupBySendTime([
      { subscriberId: 1, eventId: 4, offsetDays: 7, at: at9 },
      { subscriberId: 1, eventId: 3, offsetDays: 1, at: at18 },
    ]);
    expect(list.map((b) => b.reminders.length)).toEqual([1, 1]);
  });
});
