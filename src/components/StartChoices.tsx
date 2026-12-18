"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { UI, type Lang } from "@/lib/i18n";
import { Icon, type IconName } from "./icons";

/** How long one preview plays before it starts over (ms). */
const CYCLE_MS = 4200;

type Choice = "one" | "many" | "run" | "trace";

const at = (seconds: number): CSSProperties => ({ animationDelay: `${seconds}s` });
// SVG parts animate around their own box, not the drawing's origin.
const box: CSSProperties = { transformBox: "fill-box", transformOrigin: "center bottom" };

/** A map pin whose tip is at (x, y). */
function Pin({ x, y, delay }: { x: number; y: number; delay: number }) {
  return (
    <g className="animate-preview-drop" style={{ ...box, ...at(delay) }}>
      <path d={`M${x} ${y}c-3.2-3.6-5-6-5-8.4a5 5 0 0 1 10 0c0 2.4-1.8 4.8-5 8.4Z`} className="fill-brand stroke-surface" strokeWidth="1" />
      <circle cx={x} cy={y - 8.5} r="1.8" className="fill-surface" />
    </g>
  );
}

/** A small pill with the result ("0.42 ac"). */
function Label({ x, y, w, text, delay }: { x: number; y: number; w: number; text: string; delay: number }) {
  return (
    <g className="animate-preview-show" style={{ ...box, transformOrigin: "center", ...at(delay) }}>
      <rect x={x - w / 2} y={y - 6} width={w} height={12} rx="6" className="fill-brand" />
      <text x={x} y={y + 2.6} textAnchor="middle" className="fill-white text-[7.5px] font-bold">
        {text}
      </text>
    </g>
  );
}

/** An outline drawn, then filled: the measured grass. */
function Lot({ d, delay }: { d: string; delay: number }) {
  return (
    <>
      <path d={d} pathLength={100} strokeDasharray="100" className="animate-preview-draw fill-none stroke-accent" strokeWidth="1.6" strokeLinejoin="round" style={at(delay)} />
      <path d={d} className="animate-preview-show fill-accent/25" style={{ ...box, transformOrigin: "center", ...at(delay + 1.1) }} />
    </>
  );
}

/** The streets and blocks every preview sits on. */
function Streets() {
  return (
    <g className="stroke-line" strokeWidth="3" strokeLinecap="round">
      <path d="M0 50H120M42 0V72M90 0V72" />
    </g>
  );
}

function Scene({ choice, lang }: { choice: Choice; lang: Lang }) {
  const s = UI[lang].start;
  switch (choice) {
    case "one":
      return (
        <>
          <Streets />
          <Lot d="M52 10H82V42H52Z" delay={0.5} />
          <Pin x={67} y={28} delay={0} />
          <Label x={67} y={60} w={38} text={s.oneResult} delay={2} />
        </>
      );
    case "many":
      return (
        <>
          <Streets />
          <Lot d="M6 8H34V42H6Z" delay={0.5} />
          <Lot d="M50 12H82V40H50Z" delay={0.9} />
          <Lot d="M96 10H116V40H96Z" delay={1.3} />
          <Pin x={20} y={26} delay={0} />
          <Pin x={66} y={27} delay={0.3} />
          <Pin x={106} y={27} delay={0.6} />
          <Label x={66} y={61} w={42} text={s.manyResult} delay={2.6} />
        </>
      );
    case "run": {
      const stops: [number, number][] = [
        [26, 50],
        [66, 18],
        [104, 32],
        [66, 62],
      ];
      return (
        <>
          <Streets />
          <rect x="4" y="55" width="10" height="10" rx="2" className="animate-preview-show fill-ink-2" style={{ ...box, transformOrigin: "center" }} />
          <path
            d="M9 55V50H42V18H90V32H104V50H90V62H42V50H9V55"
            pathLength={100}
            strokeDasharray="100"
            className="animate-preview-draw fill-none stroke-accent"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            style={{ ...at(0.9), animationDuration: "1.8s" }}
          />
          {stops.map(([x, y], i) => (
            <g key={i} className="animate-preview-show" style={{ ...box, transformOrigin: "center", ...at(0.1 + i * 0.2) }}>
              <circle cx={x} cy={y} r="5.5" className="fill-brand stroke-surface" strokeWidth="1.2" />
              <text x={x} y={y + 2.4} textAnchor="middle" className="fill-white text-[7px] font-bold">
                {i + 1}
              </text>
            </g>
          ))}
          <Label x={100} y={8} w={36} text={s.runResult} delay={2.9} />
        </>
      );
    }
    case "trace": {
      const corners: [number, number][] = [
        [52, 10],
        [86, 14],
        [80, 42],
        [56, 38],
      ];
      const d = `M${corners.map(([x, y]) => `${x} ${y}`).join("L")}Z`;
      return (
        <>
          <Streets />
          {corners.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="2.4" className="animate-preview-show fill-surface stroke-brand" strokeWidth="1.4" style={{ ...box, transformOrigin: "center", ...at(i * 0.3) }} />
          ))}
          <Lot d={d} delay={1.2} />
          <Label x={69} y={60} w={38} text={s.traceResult} delay={3} />
        </>
      );
    }
  }
}

/**
 * The ways to start measuring, each a card with a short preview of what the
 * rep does and what comes out: tap one property, measure several (a
 * portfolio), plan a grass run, or trace the outline by hand. The previews
 * replay together every few seconds (none with reduced motion: they show
 * their last frame, the result).
 */
export default function StartChoices({
  lang,
  disabled,
  runStops,
  onOne,
  onMany,
  onRun,
  onTrace,
}: {
  lang: Lang;
  disabled: boolean;
  runStops: number;
  onOne: () => void;
  onMany: () => void;
  onRun: () => void;
  onTrace: () => void;
}) {
  const s = UI[lang].start;
  const [cycle, setCycle] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => setCycle((c) => c + 1), CYCLE_MS);
    return () => clearInterval(id);
  }, []);

  const cards: { id: Choice; icon: IconName; title: string; sub: ReactNode; onClick: () => void; primary?: boolean }[] = [
    { id: "one", icon: "pin", title: s.one, sub: s.oneSub, onClick: onOne, primary: true },
    { id: "many", icon: "building", title: s.many, sub: s.manySub, onClick: onMany },
    { id: "run", icon: "route", title: runStops ? UI[lang].run.reopen(runStops) : s.run, sub: s.runSub, onClick: onRun },
    { id: "trace", icon: "pen", title: s.trace, sub: s.traceSub, onClick: onTrace },
  ];

  return (
    <div className="grid grid-cols-2 gap-2">
      {cards.map((c) => (
        <button
          key={c.id}
          type="button"
          onClick={c.onClick}
          disabled={disabled}
          className={`group flex min-w-0 flex-col overflow-hidden rounded-xl border text-left transition hover:-translate-y-px hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50 ${
            c.primary ? "border-brand" : "border-line"
          } bg-surface`}
        >
          <svg key={cycle} viewBox="0 0 120 72" className="block aspect-[5/3] w-full bg-accent-soft/60" aria-hidden="true">
            <Scene choice={c.id} lang={lang} />
          </svg>
          <span className="flex items-center gap-1.5 px-2.5 pt-2 text-sm font-semibold text-ink">
            <Icon name={c.icon} className="h-4 w-4 shrink-0 text-accent" />
            <span className="truncate">{c.title}</span>
          </span>
          <span className="px-2.5 pb-2.5 pt-0.5 text-[11px] leading-snug text-muted">{c.sub}</span>
        </button>
      ))}
    </div>
  );
}
