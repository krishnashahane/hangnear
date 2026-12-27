"use client";

import { useEffect, useRef, useState } from "react";
import { price } from "@/lib/money";
import { longDay, startClock, startDay } from "@/lib/time";
import type { EventItem } from "@/lib/types";
import { Icon } from "./icons";
import { useStore } from "./store";
import { Dialog } from "./ui";
import { useT } from "@/i18n/client";

const W = 1080, H = 1350, EDGE = 76;

/** Breaks text into lines that fit. Letters that belong together, as in Hindi, are never split. */
function lines(c: CanvasRenderingContext2D, text: string, width: number, max: number) {
  const out: string[] = [];
  let now = "";
  const units = text.trim().split(/\s+/).flatMap((w) => (c.measureText(w).width <= width ? [` ${w}`] : [...new Intl.Segmenter().segment(` ${w}`)].map((x) => x.segment)));
  for (const u of units) {
    if (c.measureText((now + u).trim()).width <= width) { now += u; continue; }
    out.push(now.trim()); now = u;
  }
  out.push(now.trim());
  if (out.length <= max) return out;
  let last = out[max - 1]!;
  while (last && c.measureText(`${last}…`).width > width) last = [...new Intl.Segmenter().segment(last)].slice(0, -1).map((x) => x.segment).join("");
  return [...out.slice(0, max - 1), `${last.trim()}…`];
}

/** Drawn on this device with the page's own fonts, so every language looks right and nothing is sent anywhere. */
async function draw(e: EventItem, words: { day: string; cost: string }) {
  const canvas = document.createElement("canvas"), c = canvas.getContext("2d");
  if (!c) throw new Error("no canvas");
  canvas.width = W; canvas.height = H;
  const body = getComputedStyle(document.body).fontFamily, heading = document.querySelector("h1"), head = heading ? getComputedStyle(heading).fontFamily : body;
  await Promise.all([document.fonts.load(`700 80px ${head}`), document.fonts.load(`600 40px ${body}`)]).catch(() => {});
  const img = new Image();
  img.crossOrigin = "anonymous"; img.src = e.photo;
  await img.decode();
  c.fillStyle = "#141311"; c.fillRect(0, 0, W, H);
  const tall = 760, scale = Math.max(W / img.naturalWidth, tall / img.naturalHeight), w = img.naturalWidth * scale, h = img.naturalHeight * scale;
  c.save(); c.beginPath(); c.roundRect(0, -80, W, tall + 80, 80); c.clip(); c.drawImage(img, (W - w) / 2, (tall - h) / 2, w, h); c.restore();
  c.textBaseline = "alphabetic"; c.fillStyle = "#f5eee7"; c.font = `700 80px ${head}`;
  let y = tall + 116;
  for (const l of lines(c, e.title, W - EDGE * 2, 2)) { c.fillText(l, EDGE, y); y += 90; }
  c.font = `650 42px ${body}`; c.fillStyle = "#ffb020"; c.fillText(lines(c, words.day, W - EDGE * 2, 1)[0]!, EDGE, y + 4);
  c.fillStyle = "#c5bcb3"; c.fillText(lines(c, `${e.venue}, ${e.city}`, W - EDGE * 2, 1)[0]!, EDGE, y + 66);
  c.font = `700 46px ${head}`; c.fillStyle = "#f5eee7"; c.fillText("hangnear", EDGE, H - 64);
  c.font = `650 40px ${body}`; c.textAlign = "right"; c.fillText(words.cost, W - EDGE, H - 64);
  return new Promise<Blob>((yes, no) => canvas.toBlob((b) => (b ? yes(b) : no(new Error("no picture"))), "image/jpeg", 0.9));
}

export function ShareDialog({ event: e, open, onClose }: { event: EventItem; open: boolean; onClose: () => void }) {
  const t = useT();
  return <Dialog open={open} onClose={onClose} title={t("Share this event")}><Card event={e} /></Dialog>;
}

function Card({ event: e }: { event: EventItem }) {
  const t = useT();
  const { say } = useStore();
  const [made, setMade] = useState<{ url: string; file: File } | "failed" | null>(null);
  const day = `${longDay(startDay(e), t)}, ${startClock(e)}`, cost = price(e.price, e.currency, t), link = `${location.origin}/e/${e.id}`;
  const text = `${e.title}\n${day}\n${e.venue}, ${e.city}\n${link}`;
  const latest = useRef({ e, day, cost });
  useEffect(() => {
    let url = "", gone = false;
    draw(latest.current.e, latest.current).then((b) => {
      if (gone) return;
      url = URL.createObjectURL(b);
      setMade({ url, file: new File([b], "hangnear-event.jpg", { type: "image/jpeg" }) });
    }).catch(() => { if (!gone) setMade("failed"); });
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, []);
  const ready = made && made !== "failed" ? made : null;
  const canSend = !!ready && !!navigator.canShare?.({ files: [ready.file] });
  const send = async () => { try { await navigator.share({ files: [ready!.file], text }); } catch (x) { if (!(x instanceof DOMException && x.name === "AbortError")) say(t("That didn't go through. Save the picture and send it yourself.")); } };
  const copy = async () => { try { await navigator.clipboard.writeText(link); say(t("Link copied")); } catch { say(t("Your link: {0}", link)); } };
  return (
    <div className="share-card">
      {/* eslint-disable-next-line @next/next/no-img-element -- made on this device */}
      {ready ? <img src={ready.url} alt={t("Picture of {0} with its date and place", e.title)} width={W} height={H} /> : <p className="hint" role="status">{made ? t("We couldn't make the picture. The link still works.") : t("Making your picture…")}</p>}
      <div className="menu">
        {canSend && <button type="button" onClick={send}><Icon name="share" />{t("Send the picture")}</button>}
        <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer"><Icon name="chat" />{t("Send the link on WhatsApp")}</a>
        {ready && <a href={ready.url} download="hangnear-event.jpg"><Icon name="star" />{t("Save the picture")}</a>}
        <button type="button" onClick={copy}><Icon name="globe" />{t("Copy the link")}</button>
      </div>
    </div>
  );
}
