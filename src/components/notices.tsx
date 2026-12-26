"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { readNotices, subscribe, unsubscribe } from "@/lib/after-actions";
import { attempt } from "@/lib/online";
import { dayOf, relativeDay } from "@/lib/time";
import type { Notice } from "@/lib/types";
import { Empty } from "./cards";
import { Icon } from "./icons";
import { useStore } from "./store";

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
      if (await Notification.requestPermission() !== "granted") { say("Notifications are off for hangnear in your browser settings."); return; }
      await navigator.serviceWorker.register("/sw.js");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) });
      const r = await attempt(subscribe(sub.toJSON()));
      if (r.ok) { setState("on"); say("Reminders are on for this device"); } else { await sub.unsubscribe(); say(r.error); }
    } catch { say("This browser couldn't turn on notifications."); }
  });
  const off = () => start(async () => { await forgetDevice(); setState("off"); say("Reminders are off for this device"); });
  if (state === "unknown" || state === "no") return null;
  return (
    <div className="row-card"><span className="row-icon"><Icon name="bell" size={28} /></span><span><b>{state === "on" ? "Reminders are on" : "Get reminders on this device"}</b><small>{state === "home" ? "On iPhone, tap Share, then Add to Home Screen, and open hangnear from there" : "A day and an hour before, and when something changes"}</small></span>
      {state !== "home" && <button type="button" className={`btn small ${state === "on" ? "light" : ""}`} disabled={busy} onClick={state === "on" ? off : on}>{state === "on" ? "Turn off" : "Turn on"}</button>}</div>
  );
}

export function NoticesView({ list, publicKey }: { list: Notice[]; publicKey: string }) {
  const { today, area } = useStore();
  const fresh = list.some((n) => n.unread);
  useEffect(() => { if (fresh) void readNotices().catch(() => {}); }, [fresh]);
  const [shown] = useState(list); // stays marked as new while they are being read
  const known = new Set(shown.map((n) => n.id));
  return (
    <div className="narrow">
      <h1 className="page-title">Notifications</h1>
      {publicKey && <PushSwitch publicKey={publicKey} />}
      {!list.length && <Empty title="Nothing yet"><p>Say you&apos;re going to something and we&apos;ll remind you before it starts.</p></Empty>}
      <ul className="plain-list">{[...list.filter((n) => !known.has(n.id)), ...shown].map((n) => <li key={n.id}><Link href={n.href} className={`row-card ${n.unread ? "fresh" : ""}`}><span className="row-icon"><Icon name="bell" size={26} /></span><span><b>{n.unread && <span className="sr">New: </span>}{n.title}</b><small>{n.body} {relativeDay(dayOf(n.at, area.tz), today)}</small></span><Icon name="right" /></Link></li>)}</ul>
    </div>
  );
}
