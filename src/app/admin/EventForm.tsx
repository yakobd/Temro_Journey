"use client";

import Image from "next/image";
import { startTransition, useActionState, useState, type ChangeEvent, type FormEvent } from "react";
import {
  FIELD_LABELS,
  datePreview,
  formWarnings,
  rangePreview,
  timePreview,
  type EventFormInput,
  type FormField,
  type NewEventFormInput,
  type WarningContext,
} from "@/lib/admin/event-form";
import { TIME_TBA, VENUE_TBA } from "@/lib/event-display";
import { DETAILS_TBA } from "@/lib/event-page";
import { createEvent, saveEvent } from "./actions";
import { ChangeOfferBanner } from "./ChangeOfferBanner";
import { LinesEditor } from "./LinesEditor";
import { INITIAL_SAVE_STATE } from "./save-state";
import styles from "./admin.module.css";

/** Same limits as the server (src/lib/admin/photo.ts); checked here first to save a slow upload. */
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

type Props =
  | {
      /** Edit a stored program */
      mode: "edit";
      slug: string;
      initial: EventFormInput;
      /** updatedAt when the page was loaded, to catch a conflicting edit by another admin */
      version: string;
      context: WarningContext;
      /** How many said "እገኛለሁ" (for the admins; public only if showRsvpCount) */
      rsvpCount: number;
    }
  | {
      /** Add a new program (with its slug) */
      mode: "create";
      initial: NewEventFormInput;
      context: WarningContext;
    };

export function EventForm(props: Props) {
  const { mode, context } = props;
  const editSlug = mode === "edit" ? props.slug : null;
  const [values, setValues] = useState<NewEventFormInput>(
    mode === "edit" ? { ...props.initial, slug: props.slug } : props.initial,
  );
  const [state, formAction, pending] = useActionState(
    editSlug === null ? createEvent : saveEvent.bind(null, editSlug),
    INITIAL_SAVE_STATE,
  );
  // The save whose "tell subscribers?" offer was dismissed (each save brings its own).
  const [dismissedOffer, setDismissedOffer] = useState(0);
  const offer = state.status === "saved" && state.offer && dismissedOffer !== state.savedAt ? state.offer : null;
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const set = (field: FormField) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const value = e.target instanceof HTMLInputElement && e.target.type === "checkbox" ? e.target.checked : e.target.value;
    setValues((v) => ({ ...v, [field]: value }));
  };

  const warnings = formWarnings(values, context);
  const errors = state.errors;
  const date = datePreview(values.date);
  const range = rangePreview(values.date, values.endDate);
  const endDay = datePreview(values.endDate);
  const time = timePreview(values.time);

  // Submit by hand rather than letting <form action> do it: after an action React resets the
  // form, which unticks a controlled checkbox that started unticked ("ሰዓቱ ተረጋግጧል", "«እገኛለሁ»
  // ያሉትን ቁጥር…") while the state still says ticked, so the next save would quietly turn it off.
  // The action prop stays for a submit before the page has hydrated.
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    startTransition(() => formAction(data));
  }

  async function uploadPhoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || editSlug === null) return;
    setPhotoError(null);
    if (!PHOTO_TYPES.includes(file.type)) return setPhotoError("የ jpg፣ png ወይም webp ፎቶ ብቻ ይስቀሉ።");
    if (file.size > MAX_PHOTO_BYTES) return setPhotoError("ፎቶው ከአምስት ሜጋባይት መብለጥ የለበትም።");

    setPhotoBusy(true);
    try {
      const body = new FormData();
      body.append("slug", editSlug);
      body.append("photo", file);
      const res = await fetch("/api/admin/photo", { method: "POST", body });
      const json = (await res.json().catch(() => ({}))) as { path?: string; error?: string };
      if (!res.ok || !json.path) setPhotoError(json.error ?? "ፎቶውን መስቀል አልተቻለም፤ እንደገና ይሞክሩ።");
      else setValues((v) => ({ ...v, speakerPhoto: json.path! }));
    } catch {
      setPhotoError("ፎቶውን መስቀል አልተቻለም፤ ኢንተርኔቱን አረጋግጠው እንደገና ይሞክሩ።");
    } finally {
      setPhotoBusy(false);
    }
  }

  const text = (
    field: FormField,
    props: { hint?: string; placeholder?: string; multiline?: boolean; required?: boolean; latin?: boolean; url?: boolean } = {},
  ) => (
    <label className={styles.field}>
      <span className={styles.label}>{FIELD_LABELS[field]}</span>
      {props.multiline ? (
        <textarea
          className={`${styles.textarea} ${errors[field] ? styles.invalid : ""}`}
          name={field}
          value={values[field] as string}
          onChange={set(field)}
          placeholder={props.placeholder}
          aria-invalid={!!errors[field]}
        />
      ) : (
        <input
          className={`${styles.input} ${errors[field] ? styles.invalid : ""}`}
          name={field}
          value={values[field] as string}
          onChange={set(field)}
          placeholder={props.placeholder}
          required={props.required}
          aria-invalid={!!errors[field]}
          {...(props.latin || props.url ? { dir: "ltr", lang: "en", autoCapitalize: "none", autoCorrect: "off", spellCheck: false } : {})}
          {...(props.url ? { type: "url", inputMode: "url" as const } : {})}
        />
      )}
      {props.hint && <span className={styles.hint}>{props.hint}</span>}
      {errors[field] && <span className={styles.error}>{errors[field]}</span>}
    </label>
  );

  return (
    <form action={formAction} onSubmit={submit} className={styles.form} noValidate>
      {mode === "edit" && <input type="hidden" name="version" value={state.version ?? props.version} />}
      <input type="hidden" name="speakerPhoto" value={values.speakerPhoto} />

      <fieldset className={styles.fieldset}>
        <legend>ስም</legend>
        {mode === "create" ? (
          text("slug", {
            required: true,
            latin: true,
            placeholder: "timket-exhibition",
            hint: "በአስተዳዳሪ ገጹ አድራሻና በቴሌግራም አገናኞች ውስጥ ይገባል። በላቲን ትናንሽ ፊደላት፣ በቁጥሮችና በሰረዝ ብቻ። መርሐግብሩ ከተፈጠረ በኋላ አይቀየርም።",
          })
        ) : (
          <div className={styles.field}>
            <span className={styles.label}>{FIELD_LABELS.slug}</span>
            <span className={styles.preview} dir="ltr" lang="en">
              {props.slug}
            </span>
            <span className={styles.hint}>የአድራሻ ስሙ አይቀየርም።</span>
          </div>
        )}
        {text("title", { required: true })}
        {text("shortTitle", { required: true, hint: "በካርታው ማረፊያ፣ በቴሌግራም መልእክቶችና በማሳሰቢያዎቹ ላይ የሚታይ አጭር ስም።" })}
      </fieldset>

      <fieldset className={styles.fieldset}>
        <legend>ቀንና ሰዓት</legend>
        <label className={styles.field}>
          <span className={styles.label}>{FIELD_LABELS.date}</span>
          <input
            type="date"
            className={`${styles.input} ${errors.date ? styles.invalid : ""}`}
            name="date"
            value={values.date}
            onChange={set("date")}
            required
          />
          <span className={styles.preview} aria-live="polite">
            {date ?? "—"}
          </span>
          {errors.date && <span className={styles.error}>{errors.date}</span>}
        </label>
        <label className={styles.field}>
          <span className={styles.label}>{FIELD_LABELS.endDate}</span>
          <input
            type="date"
            className={`${styles.input} ${errors.endDate ? styles.invalid : ""}`}
            name="endDate"
            value={values.endDate}
            min={values.date || undefined}
            onChange={set("endDate")}
          />
          <span className={styles.preview} aria-live="polite">
            {range ? `መርሐግብሩ፦ ${range}` : values.endDate ? (endDay ?? "—") : "አንድ ቀን"}
          </span>
          <span className={styles.hint}>
            ለአንድ ቀን መርሐግብር ባዶ ይተዉት። ቆጠራውና ማሳሰቢያዎቹ ወደ መጀመሪያው ቀን ይቆጥራሉ፤ መርሐግብሩ እስከ መጨረሻው ቀን ማብቂያ ድረስ «እየተካሄደ» ይባላል።
          </span>
          {errors.endDate && <span className={styles.error}>{errors.endDate}</span>}
        </label>
        <label className={styles.field}>
          <span className={styles.label}>{FIELD_LABELS.time}</span>
          <input
            type="time"
            step={60}
            className={`${styles.input} ${errors.time ? styles.invalid : ""}`}
            name="time"
            value={values.time}
            onChange={set("time")}
            required
          />
          <span className={styles.preview} aria-live="polite">
            {time ? `በኢትዮጵያ ሰዓት፦ ${time}` : "—"}
          </span>
          {errors.time && <span className={styles.error}>{errors.time}</span>}
        </label>
        <label className={styles.check}>
          <input type="checkbox" name="startTimeConfirmed" checked={values.startTimeConfirmed} onChange={set("startTimeConfirmed")} />
          <span>
            {FIELD_LABELS.startTimeConfirmed}
            <small>ካልተረጋገጠ ገጹና የቴሌግራም መልእክቶቹ «{TIME_TBA}» ይላሉ፤ ቆጠራው ግን ወደዚህ ሰዓት ይቀጥላል።</small>
          </span>
        </label>
      </fieldset>

      <fieldset className={styles.fieldset}>
        <legend>ቦታና ዝርዝር</legend>
        {text("venue", { hint: `ባዶ ከሆነ «${VENUE_TBA}» ይታያል።` })}
        {text("topic")}
        {text("topicSubtitle")}
        {text("parts", { multiline: true, placeholder: "ሀ) …\nለ) …" })}
      </fieldset>

      <fieldset className={styles.fieldset}>
        <legend>የመርሐግብሩ ገጽ</legend>
        <p className={styles.hint}>
          በመርሐግብሩ የራሱ ገጽ ላይ ይታያሉ። ሦስቱም ባዶ ከሆኑ ገጹ «{DETAILS_TBA}» ይላል። የተረጋገጠውን ብቻ ይጻፉ።
        </p>
        {text("intro", { multiline: true })}
        <LinesEditor
          name="content"
          label={FIELD_LABELS.content}
          hint="በመርሐግብሩ ላይ የሚቀርቡት፣ በየመስመሩ አንድ። ቅደም ተከተሉን በ↑ ↓ ይቀይሩ።"
          initial={props.initial.content}
          error={errors.content}
          onChange={(content) => setValues((v) => ({ ...v, content }))}
        />
        <LinesEditor
          name="goals"
          label={FIELD_LABELS.goals}
          hint="የመርሐግብሩ ዓላማዎች፣ በየመስመሩ አንድ።"
          initial={props.initial.goals}
          error={errors.goals}
          onChange={(goals) => setValues((v) => ({ ...v, goals }))}
        />
      </fieldset>

      <fieldset className={styles.fieldset}>
        <legend>ቀጥታ ስርጭትና ቪዲዮ</legend>
        <p className={styles.hint}>
          የዩቲዩብ፣ የፌስቡክ ወይም የቴሌግራም (t.me) አድራሻ ብቻ፤ በ https:// የሚጀምር። የቀጥታ ስርጭቱ ከመርሐግብሩ አንድ ሰዓት በፊት ጀምሮ እስኪያልቅ «በቀጥታ ይከታተሉ»
          ተብሎ ይታያል፤ ቪዲዮው ከመርሐግብሩ በኋላ «ቪዲዮውን ይመልከቱ» ተብሎ ይታያል።
        </p>
        {text("liveUrl", { url: true, placeholder: "https://www.youtube.com/live/…" })}
        {text("recordingUrl", { url: true, placeholder: "https://youtu.be/…" })}
      </fieldset>

      <fieldset className={styles.fieldset}>
        <legend>«እገኛለሁ»</legend>
        {mode === "edit" && (
          <p className={styles.preview}>
            {props.rsvpCount > 0 ? `እስካሁን ${props.rsvpCount} ሰዎች በቴሌግራም «እገኛለሁ» ብለዋል።` : "እስካሁን «እገኛለሁ» ያለ የለም።"}
          </p>
        )}
        <label className={styles.check}>
          <input type="checkbox" name="showRsvpCount" checked={values.showRsvpCount} onChange={set("showRsvpCount")} />
          <span>
            {FIELD_LABELS.showRsvpCount}
            <small>ሲመረጥ የመርሐግብሩ ገጽ «N ሰዎች እንደሚገኙ ገልጸዋል» ይላል (ቁጥሩ በደቂቃ ውስጥ ይታደሳል)። ካልተመረጠ ቁጥሩን የሚያዩት አስተዳዳሪዎች ብቻ ናቸው።</small>
          </span>
        </label>
      </fieldset>

      <fieldset className={styles.fieldset}>
        <legend>ተናጋሪ</legend>
        {text("speakerTitle", { placeholder: "ለምሳሌ፦ ፕሮፌሰር" })}
        {text("speakerName")}
        <div className={styles.field}>
          <span className={styles.label}>{FIELD_LABELS.speakerPhoto}</span>
          {mode === "create" ? (
            <span className={styles.hint}>ፎቶ መርሐግብሩ ከተፈጠረ በኋላ በመርሐግብሩ ገጽ ላይ ይሰቀላል።</span>
          ) : (
            <>
              <div className={styles.photoRow}>
                {values.speakerPhoto ? (
                  <Image src={values.speakerPhoto} alt="" width={88} height={88} className={styles.photo} unoptimized />
                ) : (
                  <span className={styles.photoEmpty}>ፎቶ የለም</span>
                )}
                <label className={styles.fileLabel}>
                  {photoBusy ? "በመስቀል ላይ…" : values.speakerPhoto ? "ፎቶ ቀይር" : "ፎቶ ስቀል"}
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={uploadPhoto} disabled={photoBusy} />
                </label>
                {values.speakerPhoto && (
                  <button type="button" className={styles.btn} onClick={() => setValues((v) => ({ ...v, speakerPhoto: "" }))}>
                    አስወግድ
                  </button>
                )}
              </div>
              <span className={styles.hint}>jpg፣ png ወይም webp፣ እስከ አምስት ሜጋባይት። ፎቶው ካሬ ሆኖ ይቆረጣል። ለውጡ «አስቀምጥ» ሲጫኑ ይመዘገባል።</span>
            </>
          )}
          {(photoError ?? errors.speakerPhoto) && <span className={styles.error}>{photoError ?? errors.speakerPhoto}</span>}
        </div>
      </fieldset>

      <fieldset className={styles.fieldset}>
        <legend>ሌላ</legend>
        <label className={styles.check}>
          <input type="checkbox" name="published" checked={values.published} onChange={set("published")} />
          <span>
            {FIELD_LABELS.published}
            <small>
              ካልተመረጠ መርሐግብሩ ከካርታው፣ ከቴሌግራም መልእክቶቹና ከማሳሰቢያዎቹ ይደበቃል (መርሐግብሩ ሲሰረዝ እንዲህ ያድርጉ፤ አይጠፋም)። የማረፊያ
              ቁጥሮቹ በሚታዩት መርሐግብሮች የቀን ቅደም ተከተል ራሳቸው ይስተካከላሉ።
            </small>
          </span>
        </label>
        {text("note", { multiline: true })}
      </fieldset>

      {warnings.length > 0 && (
        <div className={styles.warnings} role="status">
          <b>ልብ ይበሉ፦</b>
          <ul>
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      <div className={styles.saveBar}>
        {offer && <ChangeOfferBanner key={state.savedAt} offer={offer} onDismiss={() => setDismissedOffer(state.savedAt)} />}
        {state.message && (
          <p
            key={state.savedAt}
            className={`${styles.status} ${state.status === "error" ? styles.bad : styles.ok}`}
            role={state.status === "error" ? "alert" : "status"}
          >
            {state.message}
          </p>
        )}
        <button type="submit" className={styles.primary} disabled={pending || photoBusy}>
          {pending ? "በማስቀመጥ ላይ…" : mode === "create" ? "መርሐግብሩን ጨምር" : "አስቀምጥ"}
        </button>
      </div>
    </form>
  );
}
