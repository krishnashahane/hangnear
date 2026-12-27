"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { readNotices, subscribe, unsubscribe } from "@/lib/after-actions";
import { attempt } from "@/lib/online";
import { dayOf, relativeDay } from "@/lib/time";
import type { Notice } from "@/lib/types";
import { Empty } from "./cards";
import { Answer } from "./down";
import { Icon } from "./icons";
import { useStore } from "./store";
import { useT } from "@/i18n/client";

const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const able = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** Before signing out, so the next person on this device doesn't get this account's notifications. */
export async function forgetDevice() {
  if (!able()) return;
  try {
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (sub) { await unsubscribe(sub.endpoint); await sub.unsubscribe(); }
  } catch { /* signing out matters more */ }
}

function PushSwitch({ publicKey }: { publicKey: string }) {
  const t = useT();
  const { say } = useStore();
  const [state, setState] = useState<"unknown" | "no" | "home" | "off" | "on">("unknown");
  const [busy, start] = useTransition();
  useEffect(() => {
    const look = async () => {
      if (able()) return (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) && Notification.permission === "granted" ? "on" as const : "off" as const;
      return /iPhone|iPad/.test(navigator.userAgent) ? "home" as const : "no" as const;
    };
    void look().then(setState, () => setState("no"));
  }, []);
  const on = () => start(async () => {
    try {
      if (await Notification.requestPermission() !== "granted") { say(t("Notifications are off for hangnear in your browser settings.")); return; }
      await navigator.serviceWorker.register("/sw.js");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) });
      const r = await attempt(subscribe(sub.toJSON()));
      if (r.ok) { setState("on"); say(t("Reminders are on for this device")); } else { await sub.unsubscribe(); say(t.known(r.error)); }
    } catch { say(t("This browser couldn't turn on notifications.")); }
  });
  const off = () => start(async () => { await forgetDevice(); setState("off"); say(t("Reminders are off for this device")); });
  if (state === "unknown" || state === "no") return null;
  return (
    <div className="row-card"><span className="row-icon"><Icon name="bell" size={28} /></span><span><b>{state === "on" ? t("Reminders are on") : t("Get reminders on this device")}</b><small>{state === "home" ? t("On iPhone, tap Share, then Add to Home Screen, and open hangnear from there") : t("A day and an hour before, and when something changes")}</small></span>
      {state !== "home" && <button type="button" className={`btn small ${state === "on" ? "light" : ""}`} disabled={busy} onClick={state === "on" ? off : on}>{state === "on" ? t("Turn off") : t("Turn on")}</button>}</div>
  );
}

export function NoticesView({ list, publicKey }: { list: Notice[]; publicKey: string }) {
  const t = useT();
  const { today, area } = useStore();
  const fresh = list.some((n) => n.unread);
  useEffect(() => { if (fresh) void readNotices().catch(() => {}); }, [fresh]);
  const [shown] = useState(list); // stays marked as new while they are being read
  const known = new Set(shown.map((n) => n.id));
  return (
    <div className="narrow">
      <h1 className="page-title">{t("Notifications")}</h1>
      {publicKey && <PushSwitch publicKey={publicKey} />}
      {!list.length && <Empty title={t("Nothing yet")}><p>{t("Say you're going to something and we'll remind you before it starts.")}</p></Empty>}
      <ul className="plain-list">{[...list.filter((n) => !known.has(n.id)), ...shown.map((n) => list.find((x) => x.id === n.id && x.ask) ? { ...n, ask: list.find((x) => x.id === n.id)!.ask } : n)].map((n) => n.ask ? (
        <li key={n.id} className={`row-card stacked ${n.unread ? "fresh" : ""}`}><span className="row-icon"><Icon name="community" size={26} /></span><span><Link href={n.href}><b>{n.unread && <span className="sr">{t("New:")}</span>}{t.known(n.title)}</b></Link><small>{n.body} {relativeDay(dayOf(n.at, area.tz), today, t)}</small></span><Answer ask={n.ask} /></li>
      ) : <li key={n.id}><Link href={n.href} className={`row-card ${n.unread ? "fresh" : ""}`}><span className="row-icon"><Icon name="bell" size={26} /></span><span><b>{n.unread && <span className="sr">{t("New:")}</span>}{n.title}</b><small>{n.body} {relativeDay(dayOf(n.at, area.tz), today, t)}</small></span><Icon name="right" /></Link></li>)}</ul>
    </div>
  );
}
