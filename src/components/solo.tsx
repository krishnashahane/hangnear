"use client";

import { setSolo } from "@/lib/solo-actions";
import type { Person } from "@/lib/types";
import { Icon } from "./icons";
import { PersonRow, useDo } from "./people";
import { useT } from "@/i18n/client";

/** For someone who is going alone and would like not to be. */
export function SoloCard({ eventId, group }: { eventId: string; group: Person[] | null }) {
  const t = useT();
  const { busy, act } = useDo();
  return (
    <>
      <div className="row-card stacked"><span className="row-icon"><Icon name="community" size={28} /></span>
        <span><b>{group ? t("You're meeting others going alone") : t("Going on your own?")}</b><small>{!group ? t("Join a small group of up to 5 who are too. You see each other's names; nobody else does.") : group.length ? t("Say hello in the group chat and find each other at the start.") : t("You're the first. We'll tell you when someone joins.")}</small></span>
        <span className="row-end"><button type="button" className={`btn small ${group ? "light" : ""}`} aria-pressed={!!group} disabled={busy} onClick={() => act(() => setSolo(eventId, !group), group ? t("You left the small group") : t("You're in a small group"))}>{group ? t("Leave group") : t("Meet others")}</button></span></div>
      {!!group?.length && <ul className="plain-list">{group.map((p) => <PersonRow key={p.id} person={p} note={t("Going alone too")} />)}</ul>}
    </>
  );
}
