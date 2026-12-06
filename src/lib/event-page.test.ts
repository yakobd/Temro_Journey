import { describe, expect, it } from "vitest";
import { eventDateLong, eventDateShort } from "./event-display";
import { DETAILS_TBA, eventPageData, eventPageDescription, eventPageTitle } from "./event-page";
import { journeyFromJson } from "./event-source";
import { eventPath, eventPageUrl } from "./links";
import { monthRibbon } from "./month-themes";

const { events, themes } = journeyFromJson();
const page = (slug: string) => eventPageData(events, themes, slug);

describe("eventPageData", () => {
  it("has a page for every published program, and none for unpublished or unknown ones", () => {
    expect(events).toHaveLength(14);
    for (const e of events) expect(page(e.slug)?.event.slug).toBe(e.slug);
    expect(page("research-paper-3")).toBeNull();
    expect(page("no-such-program")).toBeNull();
  });

  it("numbers the stop among the published programs, with the previous and next ones", () => {
    const timket = page("timket-exhibition")!;
    expect([timket.event.order, timket.total]).toEqual([5, 14]);
    expect(timket.previous?.slug).toBe("run-and-walk");
    expect(timket.next?.slug).toBe("technology");
    expect(page("thanksgiving")!.previous).toBeNull();
    expect(page("closing-ceremony")!.next).toBeNull();
  });

  it("shows both days of a program of several days", () => {
    const timket = page("timket-exhibition")!.event;
    expect(eventDateLong(timket)).toBe("ሰኞ ጥር ፲ እና ማክሰኞ ጥር ፲፩ ቀን ፳፻፲፱ ዓ.ም");
    expect(eventDateShort(timket)).toBe("ጥር ፲–፲፩");
  });

  it("has the month ribbon of the program's month, or just the month without a theme", () => {
    expect(page("yaredawi-zema")!.ribbon).toEqual({
      title: "ታኅሣሥ · የያሬዳዊ ዝማሬ እና የዜማ ወር",
      purpose: "በዚኽ ወቅት የዜማ መውረድ በቤተ ክርስቲያናችን የሚዘከር በመኾኑ",
    });
    expect(page("timket-exhibition")!.ribbon).toEqual({ title: "ጥር", purpose: null });
    expect(monthRibbon({ 6: { name: "የቴክኖሎጂ ወር", purpose: null } }, 6)).toEqual({ title: "የካቲት · የቴክኖሎጂ ወር", purpose: null });
  });

  it("knows when there is nothing to show yet (the page says ዝርዝሩ በቅርቡ ይገለጻል)", () => {
    expect(page("thanksgiving")!.hasDetails).toBe(true);
    expect(page("technology")!.hasDetails).toBe(true);
    expect(page("run-and-walk")!.hasDetails).toBe(false);
    expect(page("research-paper-1")!.hasDetails).toBe(false);
    const onlyIntro = { ...events[3], intro: "መግቢያ" };
    expect(eventPageData([onlyIntro], {}, onlyIntro.slug)!.hasDetails).toBe(true);
    expect(DETAILS_TBA).toBe("ዝርዝሩ በቅርቡ ይገለጻል");
  });

  it("writes an Amharic title and share description, cut to fit", () => {
    const zema = page("yaredawi-zema")!.event;
    expect(eventPageTitle(zema)).toBe("የያሬዳዊ ዜማ እና መዝሙር መርሐግብር · ተምሮ 80");
    expect(eventPageDescription(zema, themes)).toBe("እሑድ ታኅሣሥ ፲፩ ቀን ፳፻፲፱ ዓ.ም · የያሬዳዊ ዝማሬ እና የዜማ ወር። የተምሮ ማስተማር ሰንበት ትምህርት ቤት የ80ኛ ዓመት በዓል መርሐግብር።");
    const long = eventPageDescription({ ...zema, intro: "ሀ".repeat(400) }, themes);
    expect([...long].length).toBe(200);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("links to the program pages", () => {
  it("builds the path and the public address", () => {
    expect(eventPath("timket-exhibition")).toBe("/events/timket-exhibition");
    expect(eventPageUrl("https://80th.temro.org/", "timket-exhibition")).toBe("https://80th.temro.org/events/timket-exhibition");
    expect(eventPageUrl("https://80th.temro.org", "arts")).toBe("https://80th.temro.org/events/arts");
  });

  it("only for an https site and a well-formed slug", () => {
    expect(eventPageUrl("http://localhost:3000/", "arts")).toBeNull();
    expect(eventPageUrl(null, "arts")).toBeNull();
    expect(eventPageUrl("not a url", "arts")).toBeNull();
    expect(eventPageUrl("https://80th.temro.org/", "../admin")).toBeNull();
    expect(eventPageUrl("https://80th.temro.org/", "Arts")).toBeNull();
  });
});
