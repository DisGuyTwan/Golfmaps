"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { UI } from "@/lib/i18n";
import { fullShareUrl, openedFromLink } from "@/lib/full-link";
import { alreadyAsked, clearLastBuild, loadLastBuild, markAsked, saveLastBuild } from "@/lib/proposal-drafts";
import { useLang } from "@/lib/preferences";
import { Icon } from "./icons";
import { ui } from "./ui";

const noop = () => () => {};
/** A last build worth asking about: one that carries something (a property, a proposal, inputs). */
const pending = () => {
  if (openedFromLink() || alreadyAsked()) return false;
  const last = loadLastBuild();
  return !!last && last.includes("?");
};

/**
 * On each visit without a link: "Keep what you built, or start over?" Keep
 * reopens the last build's link (the property, incentives, ROI and the
 * proposal draft); Reset forgets it. Proposals already made stay in the
 * Proposal tab's list either way. As the page is left, what's built is
 * saved as the last build (on this device only).
 */
export default function ResumePrompt() {
  const lang = useLang();
  const r = UI[lang].resume;
  const ask = useSyncExternalStore(noop, pending, () => false);
  const [answered, setAnswered] = useState(false);
  const open = ask && !answered;

  useEffect(() => {
    if (open) return;
    const save = () => saveLastBuild(fullShareUrl());
    const onHide = () => document.visibilityState === "hidden" && save();
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[5000] grid place-items-center bg-black/40 p-4 print:hidden" role="dialog" aria-modal="true" aria-labelledby="resume-title">
      <div className={`${ui.card} w-full max-w-sm animate-scale-in space-y-3`}>
        <h2 id="resume-title" className={ui.h2}>
          {r.title}
        </h2>
        <p className="text-sm text-ink-2">{r.body}</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              markAsked();
              const last = loadLastBuild();
              if (last) window.location.replace(last);
              else setAnswered(true);
            }}
            className={`${ui.btnPrimary} grow`}
          >
            <Icon name="check" />
            {r.keep}
          </button>
          <button
            type="button"
            onClick={() => {
              markAsked();
              clearLastBuild();
              setAnswered(true);
            }}
            className={`${ui.btnSecondary} grow`}
          >
            <Icon name="close" />
            {r.reset}
          </button>
        </div>
        <p className="text-[11px] text-muted">{r.note}</p>
      </div>
    </div>
  );
}
