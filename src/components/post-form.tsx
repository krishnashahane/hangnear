"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { CATEGORIES } from "@/lib/catalog";
import { checkWords, saveEvent } from "@/lib/event-actions";
import { price as money } from "@/lib/money";
import { sendPhoto, sendPoster } from "@/lib/send-photo";
import { notAllowed } from "@/lib/validate";
import { addDays, dayOf, fromLocal, type Repeat, repeats, shiftLocal, shortDay, whenRange } from "@/lib/time";
import type { Pin } from "@/lib/match";
import type { Area, Audience, CategoryId, Place, Point } from "@/lib/types";
import { describeSpot } from "@/lib/world-actions";
import { CategoryIcon, Icon } from "./icons";
import { MiniMap } from "./mini-map";
import { useStore } from "./store";
import { Field } from "./ui";
import { Streets } from "./where";
import { attempt } from "@/lib/online";
import { useT } from "@/i18n/client";

export type Draft = {
  title: string; category: CategoryId | ""; details: string; town: string; tz: string; currency: string; placeId: string | null; venue: string; address: string; lat: number; lng: number;
  startsAt: string; endsAt: string; price: string; link: string; photoId: string; photo: string; spots: string; ticketed: boolean; every: "" | Repeat["every"]; times: string; audience: Audience;
};
const STEPS = ["Basics", "Details"] as const;
/** These sit folded away under "More details". */
const EXTRA = ["price", "spots", "link", "repeat", "audience"];
const STEP_OF: Record<string, number> = { title: 0, category: 0, startsAt: 0, endsAt: 0, placeId: 0, venue: 0, address: 0, lat: 0, lng: 0, details: 1, photoId: 1, price: 1, spots: 1, link: 1, repeat: 1, audience: 1 };

const townOf = (a: Area) => ({ town: a.sub.startsWith(a.name) ? a.sub : `${a.name}, ${a.country}`, tz: a.tz, currency: a.currency });

export function PostForm({ id, start, at, place, sells = false, badges = [], every = "" }: { /** Which of women and students this host was checked for. */ badges?: Audience[]; /** Already set when a venue posts its weekly night. */ every?: Draft["every"]; /** Whether this host can sell tickets. */ sells?: boolean; id: string | null; start?: Draft; at?: Area | null; place?: Place | null }) {
  const t = useT();
  const { area: here, places, now, say } = useStore();
  const area = at ?? here;
  const router = useRouter();
  const tomorrow = addDays(dayOf(now, area.tz), 1);
  const known = place && !places.some((p) => p.id === place.id) ? [place, ...places] : places;
  const [d, setD] = useState<Draft>(() => start ?? {
    title: "", category: "", details: "", ...townOf(area), placeId: place?.id ?? null, venue: place?.name ?? (at?.id.startsWith("p") && at.name !== "This spot" ? at.name : ""), address: place ? place.area || townOf(area).town : at ? at.sub : "", lat: place?.lat ?? area.lat, lng: place?.lng ?? area.lng,
    startsAt: `${tomorrow}T18:00`, endsAt: `${tomorrow}T20:00`, price: "0", link: "", photoId: "", photo: "", spots: "", ticketed: false, every, times: every ? "8" : "4", audience: "all",
  });
  const today = dayOf(now, d.tz);
  const [step, setStep] = useState(0);
  // The server says which town, time zone and currency a spot belongs to.
  const latest = useRef(0);
  const settle = async (p: Point) => {
    const n = ++latest.current;
    const a = await describeSpot({ lat: p.lat, lng: p.lng }).catch(() => null);
    if (a && n === latest.current) setD((x) => ({ ...x, ...townOf(a) }));
  };
  // The pin follows the venue and address as they are typed, until someone places it by hand.
  const [byHand, setByHand] = useState(!!start || !!at);
  const [pin, setPin] = useState<{ state: "looking" | "none" | "busy" } | ({ state: "found" } & Pin) | null>(null);
  const asked = useRef("");
  const locate = async (venue: string, address: string) => {
    const typed = `${venue.trim()}\n${address.trim()}`;
    if (typed === asked.current || (address.trim().length < 3 && venue.trim().length < 4)) return;
    asked.current = typed;
    setPin({ state: "looking" });
    try {
      const r = await fetch(`/api/areas?${new URLSearchParams({ pin: "1", venue: venue.trim(), address: address.trim(), lat: String(area.lat), lng: String(area.lng) })}`, { signal: AbortSignal.timeout(9000) });
      const j = await r.json() as { pin?: Pin | null };
      if (asked.current !== typed) return; // something newer was typed, or the pin was placed by hand
      if (!r.ok) { asked.current = ""; setPin({ state: "busy" }); return; }
      if (!j.pin) { setPin({ state: "none" }); return; }
      const { lat, lng } = j.pin;
      setPin({ state: "found", ...j.pin });
      setD((x) => ({ ...x, lat, lng }));
      await settle({ lat, lng });
    } catch { if (asked.current === typed) { asked.current = ""; setPin({ state: "busy" }); } }
  };
  const placed = (p: Point) => { asked.current = "by hand"; setByHand(true); setPin(null); setD((x) => ({ ...x, lat: p.lat, lng: p.lng })); setBad(null); void settle(p); };
  const typed = useEffectEvent(() => { if (!byHand && !d.placeId) void locate(d.venue, d.address); });
  useEffect(() => { const wait = setTimeout(typed, 800); return () => clearTimeout(wait); }, [d.venue, d.address, d.placeId]);
  const [bad, setBad] = useState<{ field: string; error: string } | null>(null);
  const [more, setMore] = useState(!!every || !!start && (start.price !== "0" || !!start.spots || !!start.link || start.ticketed || start.audience !== "all"));
  const fail = (b: { field: string; error: string }) => { setBad(b); if (EXTRA.includes(b.field)) setMore(true); };
  const [sending, setSending] = useState(false);
  const [busy, go] = useTransition();
  const kept = `draft:${id ?? "new"}`;
  const head = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  useEffect(() => { if (moved.current) head.current?.focus(); }, [step]);
  // An update to hangnear reloads the page; what was typed is put back.
  useEffect(() => {
    try {
      const old = sessionStorage.getItem(kept);
      sessionStorage.removeItem(kept);
      if (!old) return;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- only known after the page has loaded
      setD((x) => ({ ...x, ...JSON.parse(old) as Draft })); setStep(1);
      say(t("hangnear was just updated. Your event is still here."));
    } catch { /* storage is off, or the draft can't be read */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const set = (p: Partial<Draft>) => { setD((x) => ({ ...x, ...p })); setBad(null); };
  const err = (f: string) => bad?.field === f && t.known(bad.error);
  const jump = (n: number) => { moved.current = true; setStep(n); };

  const check = (n: number): typeof bad => {
    for (const field of (["title", "details", "link", "venue", "address"] as const).filter((f) => STEP_OF[f] === n && !(n === 0 && d.placeId))) {
      const error = notAllowed(d[field]);
      if (error) return { field, error };
    }
    if (n === 0) {
      if (d.title.trim().length < 4) return { field: "title", error: t("Title needs at least 4 characters") };
      if (!d.category) return { field: "category", error: t("Choose a category") };
      if (!d.startsAt || fromLocal(d.startsAt, d.tz) < new Date()) return { field: "startsAt", error: t("Choose a start time in the future") };
      if (!d.endsAt || d.endsAt <= d.startsAt) return { field: "endsAt", error: t("The end must be after the start") };
      if (!d.placeId && d.venue.trim().length < 2) return { field: "venue", error: t("Venue is needed") };
      if (!d.placeId && d.address.trim().length < 4) return { field: "address", error: t("Address needs at least 4 characters") };
    }
    if (n === 1) {
      if (d.details.trim().length < 20) return { field: "details", error: t("Tell people a little more (20 characters or longer)") };
      if (!d.photoId) return { field: "photoId", error: t("Add a photo") };
      if (!/^\d{1,9}$/.test(d.price)) return { field: "price", error: t("Use a whole number, or 0 if it's free") };
      if (d.spots && !/^[1-9]\d{0,4}$/.test(d.spots)) return { field: "spots", error: t("Use a whole number, or leave it empty for no limit") };
      if (d.link && !/^https:\/\/[^\s]+\.[^\s]+$/.test(d.link.trim())) return { field: "link", error: t("Use a full link that starts with https://") };
    }
    return null;
  };
  const next = () => {
    const b = check(step);
    if (!b) {
      setBad(null);
      if (step === 1) return submit();
      if (!byHand && !d.placeId) void locate(d.venue, d.address); // typed a moment ago, so not looked up yet
      return jump(1);
    }
    fail(b);
    const text = d[b.field as "title"];
    if (typeof text === "string" && notAllowed(text)) go(async () => { await attempt(checkWords(text)); }); // signs out and locks for two minutes
  };

  async function upload(file: File | undefined) {
    if (!file) return;
    setSending(true); setBad(null);
    const r = await sendPhoto(file);
    if (r.ok) set({ photoId: r.id, photo: r.url }); else setBad({ field: "photoId", error: t.known(r.error) });
    setSending(false);
  }
  // A poster fills in what it can. Everything stays editable, and nothing is posted until they press the button.
  const [reading, setReading] = useState(false);
  async function fromPoster(file: File | undefined) {
    if (!file) return;
    setReading(true); setBad(null);
    const [r, pic] = await Promise.all([sendPoster(file), sendPhoto(file)]);
    const got = r.ok ? r.draft : {};
    if (got.venue || got.address) { setByHand(false); asked.current = ""; }
    setD((x) => ({ ...x, ...got, ...((got.venue || got.address) && { placeId: null, venue: got.venue ?? "", address: got.address ?? "" }), ...(pic.ok && { photoId: pic.id, photo: pic.url }) }));
    if (got.price || got.link) setMore(true);
    say(r.ok ? t("Filled in from your poster. Check every detail before you post.") : t.known(r.error));
    setReading(false);
  }
  const submit = () => go(async () => {
    const { photo: _, town: _t, tz: _z, currency: _c, price, spots, every, times, ...rest } = d;
    void [_, _t, _z, _c];
    const r = await attempt(saveEvent(id, { ...rest, price: Number(price), spots: spots ? Number(spots) : null, repeat: every && !id ? { every, times: Number(times) } : null }));
    if (r.ok) { say(id ? t("Changes saved") : t("Posted. Everyone can see it now.")); router.replace(`/e/${r.id}`); return; }
    if (r.stale) try { sessionStorage.setItem(kept, JSON.stringify(d)); location.reload(); return; } catch { /* show the message instead */ }
    fail({ field: r.field ?? "", error: t.known(r.error) });
    if (r.field && r.field in STEP_OF) jump(STEP_OF[r.field]!);
  });

  const cat = CATEGORIES.find((c) => c.id === d.category);
  return (
    <div className="post">
      <div className="post-main">
        <ol className="steps" aria-label={t("Steps")}>{STEPS.map((s, i) => <li key={s} data-done={i < step} aria-current={i === step ? "step" : undefined}><span className="sr">{t(s)}</span></li>)}</ol>
        <h1 ref={head} tabIndex={-1}>{step === 0 ? t("What's happening?") : t("Show people the vibe")}</h1>
        <form className="form" onSubmit={(e) => { e.preventDefault(); next(); }} noValidate>
          {step === 0 && !id && <label className="btn light poster-pick" data-busy={reading}><Icon name="camera" size={20} />{reading ? t("Reading your poster…") : t("Fill in from a poster")}
            <input type="file" accept="image/jpeg,image/png,image/webp,image/heic" disabled={reading} onChange={(e) => { void fromPoster(e.target.files?.[0]); e.target.value = ""; }} /></label>}
          {step === 0 && <>
            <Field label={t("Title")} name="title" error={err("title")}>{(p) => <input {...p} value={d.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} placeholder={t("Sunday sketch walk")} />}</Field>
            <fieldset className="plain-set"><legend className="legend">{t("Category")}</legend><div className="wrap">{CATEGORIES.map((c) => <button key={c.id} type="button" className="chip" aria-pressed={d.category === c.id} onClick={() => set({ category: c.id })}><CategoryIcon id={c.id} size={18} />{t(c.name)}</button>)}</div>{err("category") && <p className="error">{err("category")}</p>}</fieldset>
            <Field label={t("Starts")} name="startsAt" error={err("startsAt")} hint={t("Local time where it happens.")}>{(p) => <input {...p} type="datetime-local" value={d.startsAt} min={`${today}T00:00`} max={`${addDays(today, 365)}T23:59`} onChange={(e) => {
              const v = e.target.value;
              const gap = d.startsAt && d.endsAt ? Date.parse(`${d.endsAt}Z`) - Date.parse(`${d.startsAt}Z`) : 0;
              const shifted = v && gap > 0 ? shiftLocal(v, gap) : d.endsAt;
              set({ startsAt: v, endsAt: shifted });
            }} />}</Field>
            <Field label={t("Ends")} name="endsAt" error={err("endsAt")}>{(p) => <input {...p} type="datetime-local" value={d.endsAt} min={d.startsAt} onChange={(e) => set({ endsAt: e.target.value })} />}</Field>
            <Field label={t("Place")} name="placeId">{(p) => <select {...p} value={d.placeId ?? ""} onChange={(e) => { const x = known.find((y) => y.id === e.target.value); if (x) { set({ placeId: x.id, venue: x.name, address: x.area || d.town, lat: x.lat, lng: x.lng }); settle(x); } else { set({ placeId: null, venue: "", address: "" }); setByHand(false); setPin(null); asked.current = ""; } }}><option value="">{t("Somewhere else")}</option>{known.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</Field>
            {!d.placeId && <>
              <StreetPicker onPick={(a) => { placed(a); set({ venue: d.venue || a.name, address: [a.name, a.sub].filter(Boolean).join(", ").slice(0, 160) }); }} />
              <Field label={t("Venue name")} name="venue" error={err("venue")}>{(p) => <input {...p} value={d.venue} maxLength={80} onChange={(e) => set({ venue: e.target.value })} />}</Field>
              <Field label={t("Address")} name="address" error={err("address")} hint={t("Please don't post a private home address. Everyone can see this.")}>{(p) => <input {...p} value={d.address} maxLength={160} onChange={(e) => set({ address: e.target.value })} />}</Field>
              <div>
                <p className="legend">{t("Drag or tap the map to put the pin on the exact spot")}</p>{err("lat") && <p className="error">{err("lat")}</p>}
                <p className="hint pin-says" role="status">{byHand ? t("The pin stays where you put it.") : !pin ? t("Type a venue or address above and the pin moves there.")
                  : pin.state !== "found" ? (pin.state === "looking" ? t("Finding it on the map…") : pin.state === "none" ? t("We couldn't find that address. Drag the map to the spot.") : t("The address search is busy. Drag the map to the spot."))
                  : pin.how === "venue" ? t("Found {0}. Check that the pin is on the right spot.", [pin.name, pin.sub].filter(Boolean).join(", "))
                  : pin.how === "address" ? t("The pin is at {0}. Drag the map if the entrance is somewhere else.", [pin.name, pin.sub].filter(Boolean).join(", "))
                  : d.venue.trim() ? t("We know {0} but not “{1}” itself. Drag the map to the exact spot.", pin.name, d.venue.trim()) : t("The pin is in {0}. Drag the map to the exact spot.", pin.name)}</p>
                {byHand && (d.address.trim().length > 2 || d.venue.trim().length > 3) && <button type="button" className="link" onClick={() => { setByHand(false); asked.current = ""; void locate(d.venue, d.address); }}>{t("Move the pin to the address")}</button>}
                <MiniMap at={d} zoom={pin?.state === "found" ? (pin.how === "area" ? 15 : 17) : start || at ? 16 : 14.5} onPick={placed} label={t("Choose the spot. Drag, or use the arrow keys.")} />
              </div>
            </>}
            <p className="hint" role="status">{t("In {0}. Times and prices are local there.", d.town)}</p>
          </>}
          {step === 1 && <>
            <Field label={t("Description")} name="details" error={err("details")} hint={t("What will happen, who it's for, and what to bring. Swearing or sexual words lock your account for 2 minutes.")}>{(p) => <textarea {...p} value={d.details} maxLength={2000} onChange={(e) => set({ details: e.target.value })} />}</Field>
            <div className="field">
              <label className="photo-drop" data-busy={sending} data-has={!!d.photo}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {d.photo && <img src={d.photo} alt={t("Your event photo")} />}
                <span><Icon name="camera" size={30} />{sending ? t("Uploading…") : d.photo ? t("Change photo") : t("Choose a photo")}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp,image/heic" disabled={sending} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              {err("photoId") && <p className="error" role="alert">{err("photoId")}</p>}
              <p className="hint">{t("Use a photo you took or have permission to share. We remove hidden details such as where it was taken.")}</p>
            </div>
            <details className="more" open={more} onToggle={(e) => setMore(e.currentTarget.open)}>
              <summary>{t("More details")}<Icon name="down" size={18} /></summary>
              <div>
            <Field label={t("Price in {0}", d.currency)} name="price" error={err("price")} hint={t("0 means free.")}>{(p) => <input {...p} inputMode="numeric" value={d.price} maxLength={9} onChange={(e) => set({ price: e.target.value.trim() })} />}</Field>
            {(sells || d.ticketed) && d.currency === "INR" && <label className="row-card"><span className="row-icon"><Icon name="ticket" size={26} /></span><span><b>{t("Sell tickets on hangnear")}</b><small>{t("People pay by UPI or card. You're paid after the event, minus our fee. If you cancel, everyone is refunded.")}</small></span><input type="checkbox" className="tick" checked={d.ticketed} onChange={(e) => set({ ticketed: e.target.checked })} /></label>}
            <Field label={t("Spots (optional)")} name="spots" error={err("spots")} hint={d.ticketed ? t("How many tickets there are. Empty means no limit.") : t("How many people can come. When it's full, others join a waitlist.")}>{(p) => <input {...p} inputMode="numeric" value={d.spots} maxLength={5} placeholder={t("No limit")} onChange={(e) => set({ spots: e.target.value.trim() })} />}</Field>
            <Field label={t("Link (optional)")} name="link" error={err("link")} hint={t("Tickets or more information.")}>{(p) => <input {...p} type="url" value={d.link} maxLength={300} onChange={(e) => set({ link: e.target.value })} placeholder="https://" />}</Field>
            <Field label={t("Who is it for?")} name="audience" error={err("audience")} hint={badges.length ? undefined : t("For women-only or students-only events, get checked in your account first.")}>{(p) => <select {...p} value={d.audience} onChange={(e) => set({ audience: e.target.value as Audience })}><option value="all">{t("Everyone")}</option>{(badges.includes("women") || d.audience === "women") && <option value="women">{t("Women only")}</option>}{(badges.includes("students") || d.audience === "students") && <option value="students">{t("Students only")}</option>}</select>}</Field>
            {!id && <Field label={t("Repeat")} name="repeat" error={err("repeat")}>{(p) => <select {...p} value={d.every} onChange={(e) => set({ every: e.target.value as Draft["every"] })}><option value="">{t("Just once")}</option><option value="week">{t("Every week")}</option><option value="fortnight">{t("Every 2 weeks")}</option><option value="month">{t("Every month")}</option></select>}</Field>}
            {!id && d.every && d.startsAt && d.endsAt && <>
              <Field label={t("How many times")} name="times">{(p) => <select {...p} value={d.times} onChange={(e) => set({ times: e.target.value })}>{Array.from({ length: 11 }, (_, i) => <option key={i} value={i + 2}>{i + 2}</option>)}</select>}</Field>
              <p className="hint" role="status">{repeats(d.startsAt, d.endsAt, { every: d.every, times: Number(d.times) }).map((x) => shortDay(x.startsAt.slice(0, 10), t)).join(", ")}. {t("Each date is its own event, with its own guest list.")}</p>
            </>}
              </div>
            </details>
          </>}
          {step === 1 && !d.placeId && !byHand && pin && !(pin.state === "found" && pin.how !== "area") && <p className="hint" role="status">{t("The pin may not be on the exact spot. Go back to check it on the map.")}</p>}
          {step === 1 && <p>{t("Anyone on the internet can see this as soon as you post it, and search engines can list it. You can change or delete it any time.")} <Link className="link" href="/terms">{t("What's allowed")}</Link></p>}
          {bad && !["title", "category", "details", "price", "spots", "link", "repeat", "audience", "startsAt", "endsAt", "venue", "address", "lat", "photoId"].includes(bad.field) && <p className="error" role="alert">{t.known(bad.error)}</p>}
          <div className="pair">
            {step > 0 && <button type="button" className="btn light" onClick={() => { setBad(null); jump(step - 1); }}>{t("Back")}</button>}
            <button className="btn" disabled={busy || sending || reading}>{step < 1 ? t("Next") : busy ? t("Posting…") : id ? t("Save changes") : t("Post event")}</button>
          </div>
        </form>
      </div>
      <aside className="preview" data-show={step === 1} aria-label={t("Preview")}>
        <div className="card">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <span className="thumb-wrap">{d.photo ? <img className="thumb" src={d.photo} alt="" /> : <span className="thumb no-photo"><Icon name="camera" size={30} /></span>}</span>
          <span className="card-text"><b>{d.title || t("Your event")}</b><span className="meta"><span><Icon name="calendar" size={15} />{d.startsAt && d.endsAt ? whenRange({ startsAt: fromLocal(d.startsAt, d.tz).toISOString(), endsAt: fromLocal(d.endsAt, d.tz).toISOString(), tz: d.tz }, today, t) : t("Pick a time")}</span></span><span className="meta second"><span>{d.venue || t("Venue")}</span><span>{money(Number(d.price) || 0, d.currency)}</span></span></span>
        </div>
        {cat && <p className="hint"><CategoryIcon id={cat.id} size={16} /> {t("{0} in {1}", t(cat.name), d.town)}</p>}
        {step === 1 && <p className="prose">{d.details}</p>}
      </aside>
    </div>
  );
}

/** Fills in the address and moves the pin. */
function StreetPicker({ onPick }: { onPick: (a: import("@/lib/types").Address) => void }) {
  const t = useT();
  const [text, setText] = useState("");
  return (
    <div className="field">
      <label htmlFor="find-address">{t("Find an address (optional)")}</label>
      <input id="find-address" value={text} maxLength={120} autoComplete="off" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} placeholder={t("Street, venue or postcode")} />
      {text.trim().length > 2 && <Streets key={text} text={text} onPick={(a) => { onPick(a); setText(""); }} />}
    </div>
  );
}
