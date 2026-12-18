"use client";

import { useMemo } from "react";
import { UI, formatAcres, type Lang } from "@/lib/i18n";
import { mowerName, roiModel, MOWERS } from "@/lib/mowers";
import { fleetLine, planPortfolio, type PortfolioPlan } from "@/lib/portfolio";
import { approachFor, everyChoices, everyFor, STAY_MAX_EVERY } from "@/lib/quote";
import { sendAcresToRoi, setQuoteSettings, useQuoteSettings, type RoiFleet, type RoiImport } from "@/lib/quote-store";
import { UNIT_PRICES, installEstimate } from "@/lib/prices";
import { useSyncRoi } from "./QuoteSection";
import { useRecords } from "@/lib/records-store";
import { stopSiteOf, useRun, type RunStop } from "@/lib/run-store";
import { goToTab } from "@/lib/tabs";
import { Icon } from "./icons";
import { stopName } from "./RunPanel";
import { Notice, Pop, Segmented, ui } from "./ui";
import WindowPicker from "./WindowPicker";

/** The portfolio's fleet for the ROI tab when it's one model (several: the ROI tab sizes its own). */
function portfolioFleet(fleet: [string, number][], approach: "stay" | "go", acres: number): RoiFleet | null {
  if (fleet.length !== 1) return null;
  const [id, units] = fleet[0];
  const m = MOWERS.find((x) => x.id === id);
  if (!m || units <= 0) return null;
  const other = m.line !== "voyager" && m.id !== "KR238";
  // Installation per unit: each robot's zone taken as a square with ragged sides (the sites' own edges aren't kept).
  const zoneM2 = (acres * 4046.86) / units;
  return {
    model: id,
    units,
    approach,
    price: other ? (UNIT_PRICES[id] ?? null) : null,
    installPerUnit: other ? Math.round(installEstimate(m, 1, 4 * Math.sqrt(zoneM2) * 1.3).total) : null,
    acresPerUnit: other ? Math.round((m.areaM2 / 4046.86) * 100) / 100 : null,
  };
}

/** The portfolio on screen: each site measured, its robots, and the fleet (for the panel and the PDF). */
export function usePortfolioPlan(): PortfolioPlan {
  const run = useRun();
  const q = useQuoteSettings();
  const { calibration } = useRecords();
  return useMemo(() => {
    const sites = run.stops.map((stop) => stopSiteOf(stop)?.site ?? null);
    const factors = Object.fromEntries(Object.entries(calibration).map(([id, c]) => [id, c.factor]));
    return planPortfolio(sites, everyFor(q.mowEvery), approachFor(q.approach ?? "stay", q.mowEvery), { window: q.window, calibration: factors });
  }, [run.stops, q.mowEvery, q.approach, q.window, calibration]);
}

/** A site still loading, or why it has no lawn. */
function SiteState({ stop, lang }: { stop: RunStop; lang: Lang }) {
  const r = UI[lang].run;
  const active = stop.live.find((s) => s.state === "active");
  if (stop.state === "waiting") return <div className="text-[11px] text-muted">{r.waiting}</div>;
  if (stop.state === "measuring") return <div className="truncate text-[11px] text-muted">{active ? UI[lang].live.reading[active.source] : r.waiting}</div>;
  return <div className="text-[11px] text-muted">{stop.state === "noLot" ? r.noLot : stop.state === "failed" ? r.failed : r.noLawn}</div>;
}

/**
 * A portfolio of commercial or municipal sites in the run panel's place:
 * how often and when the robots may mow, whether they stay or come and go,
 * each site with its acres and robots, and the fleet for all of them, sent
 * to the ROI tab in one go.
 */
export default function PortfolioSection({ lang }: { lang: Lang }) {
  const t = UI[lang];
  const r = t.run;
  const run = useRun();
  const q = useQuoteSettings();
  const plan = usePortfolioPlan();
  const approach = approachFor(q.approach ?? "stay", q.mowEvery);
  const line = new Map(plan.lines.map((l) => [l.index, l]));
  const ac = (n: number) => `${formatAcres(n, lang)} ac`;
  const voyager = approach === "go" ? MOWERS.find((m) => m.id === plan.fleet[0]?.[0]) : undefined;
  // What goes to the ROI tab, kept in step as sites are measured: the fleet as is when it's one model.
  const mowed = plan.lines.filter((l) => !plan.unfit.includes(l.index)).reduce((sum, l) => sum + l.acres, 0);
  const roiSend: Omit<RoiImport, "version" | "auto"> | null =
    plan.lines.length > 0
      ? {
          acres: mowed,
          approach,
          every: everyFor(q.mowEvery),
          model: roiModel(voyager),
          layoutPct: Math.max(0, Math.round((plan.layoutFactor - 1) * 100)),
          window: q.window,
          range: null,
          fleet: portfolioFleet(plan.fleet, approach, mowed),
        }
      : null;
  useSyncRoi(roiSend);

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <div className="text-xs font-semibold text-ink-2">{t.fitEvery.question}</div>
        <Segmented
          label={t.fitEvery.question}
          value={everyFor(q.mowEvery)}
          options={everyChoices().map((days) => ({ value: days, label: t.fitEvery.short[days] }))}
          onChange={(mowEvery) => setQuoteSettings({ mowEvery })}
        />
      </div>
      <WindowPicker lang={lang} value={q.window} onChange={(window) => setQuoteSettings({ window })} />
      <div className="space-y-1">
        <div className="text-xs font-semibold text-ink-2">{t.fitHow.question}</div>
        <Segmented
          label={t.fitHow.question}
          value={approach}
          options={(q.mowEvery > STAY_MAX_EVERY ? (["go"] as const) : (["stay", "go"] as const)).map((a) => ({ value: a, label: t.fitHow.options[a] }))}
          onChange={(a) => setQuoteSettings({ approach: a })}
        />
        <p className="text-[11px] text-muted">
          {approach === "stay" ? r.portfolioStay : r.portfolioGo}
          {q.mowEvery > STAY_MAX_EVERY && ` ${t.fitHow.goOnly}`}
        </p>
      </div>

      {run.stops.length > 0 ? (
        <ol className="space-y-1.5">
          {run.stops.map((stop, i) => {
            const l = line.get(i);
            const fit = l?.fit ?? null;
            return (
              <li key={stop.id} className="animate-fade-in rounded-lg border border-line px-2.5 py-2">
                <div className="flex items-start gap-2">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand text-xs font-bold text-white">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-ink">{stopName(stop, lang)}</span>
                      {l && <span className="shrink-0 text-[11px] tabular-nums text-muted">{ac(l.acres)}</span>}
                    </div>
                    {!l ? (
                      <SiteState stop={stop} lang={lang} />
                    ) : (
                      <div className={`text-[11px] ${fit ? "text-ink-2" : "text-amber-700 dark:text-amber-300"}`}>
                        {!fit ? r.portfolioNoFit : approach === "go" ? r.portfolioVoyagerOk : `${fit.units} × ${mowerName(fit.mower)}`}
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-xs text-muted">{r.portfolioEmpty}</p>
      )}
      {plan.unfit.length > 0 && <Notice tone="warn">{r.portfolioUnfit(plan.unfit.length)}</Notice>}

      {plan.lines.length > 0 && (
        <div className="space-y-1 rounded-lg bg-accent-soft px-3 py-2 text-accent-ink">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-semibold">{r.portfolioTotal}</span>
            <Pop value={ac(plan.acres)} className="text-lg font-bold tabular-nums" />
          </div>
          <div className="text-xs">
            <span className="font-semibold">{r.portfolioFleet}: </span>
            {plan.fleet.length ? fleetLine(plan.fleet) : t.fitHow.none}
          </div>
        </div>
      )}
      {plan.lines.length > 0 && (
        <button
          type="button"
          onClick={() => {
            if (!roiSend) return;
            sendAcresToRoi(roiSend);
            goToTab("#roi");
          }}
          className={`${ui.btnPrimary} group w-full`}
        >
          {t.sendToRoi}
          <Icon name="arrowRight" className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
        </button>
      )}
    </div>
  );
}
