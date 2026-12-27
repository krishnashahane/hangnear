"use client";

import { useEffect, useId, useRef } from "react";
import { Icon } from "./icons";
import { useT } from "@/i18n/client";

export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby={id} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      {open && (
        <div className="dialog">
          <div className="dialog-head"><h2 id={id}>{title}</h2><button type="button" className="round" onClick={onClose} aria-label={t("Close")}><Icon name="close" /></button></div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function Field({ label, name, error, hint, children }: {
  label: string; name: string; error?: string | false; hint?: string; children: (p: { id: string; name: string; "aria-invalid"?: true; "aria-describedby"?: string }) => React.ReactNode;
}) {
  const id = useId();
  const about = error ? `${id}-e` : hint ? `${id}-h` : undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, name, "aria-describedby": about, ...(error ? { "aria-invalid": true as const } : {}) })}
      {error ? <p className="error" id={`${id}-e`}>{error}</p> : hint ? <p className="hint" id={`${id}-h`}>{hint}</p> : null}
    </div>
  );
}
