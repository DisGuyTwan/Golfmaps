"use client";

import { useEffect, useMemo, useState } from "react";
import { UI, formatAcres, type Lang } from "@/lib/i18n";
import { computeIncentives, DEFAULT_INCENTIVE_INPUTS } from "@/lib/incentives";
import { SQ_M_TO_SQ_FT, formatSqft } from "@/lib/lawn";
import { mainFleet } from "@/lib/mowers";
import { useLang } from "@/lib/preferences";
import { DEFAULT_FINANCING, edgesToMap, UNIT_PRICES } from "@/lib/prices";
import { priceOption, proposalOptions, validUntil, VALID_DAYS, type Financing, type ProposalData, type ProposalOption } from "@/lib/proposal";
import { acresForQuote, lawnQuoteSqft } from "@/lib/quote";
import {
  getAcreageLink,
  useCourseName,
  useIncentiveProfile,
  useLawn,
  useMeasurement,
  useMode,
  useQuoteSettings,
  useRoiInputs,
  useSod,
} from "@/lib/quote-store";
import { useRecords } from "@/lib/records-store";
import { fmtMoney, formatPayback } from "@/lib/roi";
import { trimM2 } from "@/lib/ground";
import { steepM2 } from "@/lib/site";
import { Icon } from "./icons";
import { useMowerFit } from "./MowerFit";
import { fromBase64Url, fullShareUrl, registerLinkPart, toBase64Url } from "@/lib/full-link";
import { decodeDraft, deleteSaved, loadSaved, saveProposal, type ProposalDraft, type SavedProposal } from "@/lib/proposal-drafts";
import ProposalView from "./ProposalView";
import { useAssumptions } from "./Sources";
import { SectionTitle, TabHeader, delay, ui } from "./ui";

/** The rep's details, kept on this device (a convenience: the proposal carries what's sent). The team key, if any, is the admin page's and field records'. */
const REP_KEY = "calculator.rep";
type Rep = { name: string; email: string; phone: string; company: string; teamKey: string };
const NO_REP: Rep = { name: "", email: "", phone: "", company: "", teamKey: "" };
function loadRep(): Rep {
  try {
    return { ...NO_REP, ...(JSON.parse(localStorage.getItem(REP_KEY) ?? "{}") as Partial<Rep>) };
  } catch {
    return NO_REP;
  }
}
function saveRep(rep: Rep) {
  try {
    localStorage.setItem(REP_KEY, JSON.stringify(rep));
  } catch {
    // Private mode: typed again next time.
  }
}


function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block space-y-1">
      <span className={ui.label}>{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted">{hint}</span>}
    </label>
  );
}

const numberOr = (v: string, fallback: number | null) => {
  const n = Number(v.replace(",", "."));
  return v.trim() !== "" && Number.isFinite(n) && n >= 0 ? n : fallback;
};

/**
 * The Proposal tab: one document for the client instead of three PDFs. It
 * takes the property measured on the Acreage tab, the robots the mower fit
 * recommends (and the other way of working, and the next best), the
 * Incentives tab's profile and the ROI tab's crew figures; the rep adds
 * prices (the dealer's list, or typed), their installation price (beside
 * our estimate), financing, validity and notes, then shows the document
 * with the client's name and their company, to print or save as a PDF.
 * Nothing goes to a server: each document is kept on this device (the list
 * below), and "Share with the client" is one link to everything (the
 * property, incentives, ROI and this proposal) that the client can adjust.
 */
export default function ProposalTab() {
  const lang = useLang();
  const t = UI[lang];
  const p = t.proposal;
  const money = (n: number) => fmtMoney(n, lang);
  const mode = useMode();
  const q = useQuoteSettings();
  const measurement = useMeasurement();
  const sod = useSod();
  const lawn = useLawn();
  const courseName = useCourseName();
  const fit = useMowerFit();
  const assumptions = useAssumptions();
  const records = useRecords();
  const profile = useIncentiveProfile() ?? DEFAULT_INCENTIVE_INPUTS;
  const roiInputs = useRoiInputs();

  // A shared link's proposal (pp) fills the form; else it starts empty (keeping the last build reopens its link).
  const [linked] = useState(() => decodeDraft(new URLSearchParams(window.location.search).get("pp"), fromBase64Url));
  const [rep, setRep] = useState<Rep>(() => ({ ...loadRep(), ...(linked?.rep ?? {}) }));
  const [clientName, setClientName] = useState(linked?.clientName ?? "");
  const [clientLang, setClientLang] = useState<Lang>(linked?.clientLang === "fr" || linked?.clientLang === "en" ? linked.clientLang : lang);
  const [prices, setPrices] = useState<Record<string, string>>(linked?.prices ?? {});
  const [installs, setInstalls] = useState<Record<string, string>>(linked?.installs ?? {});
  const [left, setLeft] = useState<Record<string, boolean>>(linked?.left ?? {});
  const [chosen, setChosen] = useState<string | null>(linked?.chosen ?? null);
  const [financing, setFinancing] = useState(
    linked?.financing ?? { rate: String(DEFAULT_FINANCING.ratePct), months: String(DEFAULT_FINANCING.months), down: String(DEFAULT_FINANCING.downPct) },
  );
  const [days, setDays] = useState(linked?.days ?? String(VALID_DAYS));
  const [notes, setNotes] = useState(linked?.notes ?? "");
  /** The document shown for printing, built on this device only: never sent to a server. */
  const [preview, setPreview] = useState<ProposalData | null>(null);
  /** The proposals made on this device (localStorage). */
  const [saved, setSaved] = useState<SavedProposal[]>(loadSaved);
  const [shared, setShared] = useState(false);

  // The draft goes in the link to everything (full-link.ts): the client gets this proposal, editable.
  useEffect(() => {
    const draft: ProposalDraft = {
      clientName,
      clientLang,
      prices,
      installs,
      left,
      chosen,
      financing,
      days,
      notes,
      rep: { name: rep.name, company: rep.company, email: rep.email, phone: rep.phone },
    };
    registerLinkPart("pp", () => ({ pp: toBase64Url(JSON.stringify(draft)) }));
  }, [clientName, clientLang, prices, installs, left, chosen, financing, days, notes, rep]);
  useEffect(() => () => registerLinkPart("pp", null), []);

  const share = async () => {
    const url = fullShareUrl("#proposal");
    try {
      if (navigator.share) await navigator.share({ title: p.title, url });
      else {
        await navigator.clipboard.writeText(url);
        setShared(true);
      }
    } catch {
      // Cancelled.
    }
  };

  const changeRep = (patch: Partial<Rep>) =>
    setRep((r) => {
      const next = { ...r, ...patch };
      saveRep(next);
      return next;
    });

  const commercial = q.commercial || mode !== "lawn";
  const acres = acresForQuote(mode, measurement, sod, q, lawn);
  const sqft = mode === "lawn" ? lawnQuoteSqft(lawn, q) : null;
  const rec = fit?.recommendation ?? null;
  const fleet = rec ? mainFleet(rec) : null;
  const other = fit?.approaches && fit.approach ? fit.approaches[fit.approach === "stay" ? "go" : "stay"] : null;
  const edgeM = fit ? edgesToMap(fit.site) : 0;
  const unitPrices = useMemo(() => {
    const out: Record<string, number | null> = {};
    for (const [model, listed] of Object.entries(UNIT_PRICES)) out[model] = numberOr(prices[model] ?? "", listed);
    return out;
  }, [prices]);
  const baseOptions = useMemo(
    () => (rec ? proposalOptions(rec, fit?.approach ?? null, other, edgeM, unitPrices) : []),
    [rec, fit?.approach, other, edgeM, unitPrices],
  );
  const fin: Financing = {
    ratePct: numberOr(financing.rate, 0) ?? 0,
    months: Math.max(1, Math.round(numberOr(financing.months, 48) ?? 48)),
    downPct: numberOr(financing.down, 0) ?? 0,
  };
  const job =
    acres !== null && commercial
      ? {
          acres,
          mowEvery: fit?.every ?? q.mowEvery,
          window: q.window,
          layoutPct: fleet?.work ? Math.max(0, Math.round((fleet.work.factor - 1) * 100)) : 0,
          base: roiInputs ?? undefined,
          calibration: Object.fromEntries(Object.entries(records.calibration).map(([id, c]) => [id, c.factor])),
        }
      : null;
  const options = baseOptions.map((o) => {
    const withInstall: ProposalOption = { ...o, installPrice: numberOr(installs[o.id] ?? "", null) };
    const equipment = withInstall.lines.every((l) => l.unitPrice !== null) ? withInstall.lines.reduce((s, l) => s + l.unitPrice! * l.units, 0) : 0;
    const kept = equipment > 0 ? computeIncentives({ ...profile, buyRobot: true, robotAmt: equipment, buyTools: false, toolAmt: 0 }, clientLang).keptLow : 0;
    return { ...withInstall, priced: priceOption(withInstall, fin, kept, job) };
  });
  const included = options.filter((o) => !left[o.id]);
  const recommended = included.find((o) => o.id === chosen)?.id ?? included[0]?.id ?? null;
  const models = [...new Set(baseOptions.flatMap((o) => o.lines.map((l) => l.model)))];
  const ready = !!fit && included.length > 0 && clientName.trim() && (rep.company.trim() || rep.name.trim());

  const build = () => {
    if (!ready || !fit || !recommended) return;
    const residential = mode === "lawn" && !q.commercial;
    // The property's unit: square feet on a house lot, acres elsewhere.
    const inUnit = (m2: number) => (residential ? m2 * SQ_M_TO_SQ_FT : m2 / 4046.86);
    const ours = mode === "lawn" ? (q.lawnOverride === null ? fit.lawnRange : null) : fit.range;
    const range = ours?.low != null && ours.high != null ? ([ours.low, ours.high].map((a) => (residential ? a * 43_560 : a)) as [number, number]) : null;
    const steep = steepM2(fit.site);
    const ground = fit.site.ground;
    const data: ProposalData = {
      version: 1,
      lang: clientLang,
      createdAt: new Date().toISOString(),
      validUntil: validUntil(new Date(), Math.max(1, Math.round(numberOr(days, VALID_DAYS) ?? VALID_DAYS))),
      client: { name: clientName.trim(), email: "" },
      rep: { name: rep.name.trim(), email: rep.email.trim(), phone: rep.phone.trim(), company: rep.company.trim() },
      property: {
        kind: mode === "lawn" ? (q.commercial ? "site" : "lawn") : mode,
        name: courseName,
        acres: mode === "lawn" ? (q.commercial ? acres : null) : acres,
        sqft: mode === "lawn" && !q.commercial ? sqft : null,
        range,
        client: mode === "lawn" ? q.lawnOverride !== null : q.override !== null,
        mowEvery: fit?.every ?? q.mowEvery,
        window: q.window,
        steep: steep === null ? null : { amount: inUnit(steep), share: fit.site.terrain?.over36 ?? 0 },
        ground: ground ? { robot: inUnit(ground.robotM2), trim: inUnit(trimM2(ground)) } : null,
      },
      options: included,
      recommended,
      financing: fin,
      assumptions,
      record: { installs: records.installs, within10: records.within10 },
      link: getAcreageLink() ?? "",
      notes: notes.trim(),
    };
    saveProposal(data);
    setSaved(loadSaved());
    setPreview(data);
    document.querySelector("[data-proposal-top]")?.scrollIntoView();
  };

  const shownArea = mode === "lawn" && !q.commercial ? (sqft !== null ? formatSqft(sqft, lang) : null) : acres !== null ? `${formatAcres(acres, lang)} ac` : null;

  if (preview)
    return (
      <div data-proposal-top className="h-full overflow-y-auto bg-canvas text-ink print:h-auto print:overflow-visible">
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-line bg-surface px-4 py-2 print:hidden">
          <button type="button" onClick={() => setPreview(null)} className={ui.btnSecondary}>
            <Icon name="pen" />
            {p.edit}
          </button>
          <button type="button" onClick={() => void share()} className={ui.btnSecondary}>
            <Icon name={shared ? "check" : "link"} />
            {shared ? p.copied : p.share}
          </button>
          <p className="text-xs text-muted">{p.previewNote}</p>
        </div>
        <ProposalView id={null} data={preview} accepted={null} today={new Date().toLocaleDateString("en-CA")} />
      </div>
    );

  return (
    <div className="h-full overflow-y-auto bg-canvas text-ink">
      <TabHeader lang={lang} icon="file" eyebrow={p.eyebrow} title={p.title} lede={p.lede} printTitle={`Calculator - ${p.title}`} />
      <div className={`${ui.container} grid gap-6 pb-20 pt-6 min-[900px]:grid-cols-[1fr_1.2fr]`}>
        <section className={`${ui.card} ${ui.enter} min-w-0 space-y-4`} style={delay(1)}>
          <SectionTitle icon="users">{p.client}</SectionTitle>
          <Field label={p.clientName}>
            <input value={clientName} onChange={(e) => setClientName(e.target.value)} className={ui.input} />
          </Field>
          <Field label={p.language}>
            <select value={clientLang} onChange={(e) => setClientLang(e.target.value as Lang)} className={ui.input}>
              <option value="fr">Français</option>
              <option value="en">English</option>
            </select>
          </Field>

          <SectionTitle icon="pen">{p.you}</SectionTitle>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={p.repName}>
              <input value={rep.name} onChange={(e) => changeRep({ name: e.target.value })} autoComplete="name" className={ui.input} />
            </Field>
            <Field label={p.repCompany}>
              <input value={rep.company} onChange={(e) => changeRep({ company: e.target.value })} autoComplete="organization" className={ui.input} />
            </Field>
            <Field label={p.repEmail}>
              <input type="email" value={rep.email} onChange={(e) => changeRep({ email: e.target.value })} autoComplete="email" className={ui.input} />
            </Field>
            <Field label={p.repPhone}>
              <input type="tel" value={rep.phone} onChange={(e) => changeRep({ phone: e.target.value })} autoComplete="tel" className={ui.input} />
            </Field>
          </div>

          <SectionTitle icon="wallet">{p.financing}</SectionTitle>
          <div className="grid grid-cols-3 gap-3">
            <Field label={p.rate}>
              <input inputMode="decimal" value={financing.rate} onChange={(e) => setFinancing((f) => ({ ...f, rate: e.target.value }))} className={ui.input} />
            </Field>
            <Field label={p.months}>
              <input inputMode="numeric" value={financing.months} onChange={(e) => setFinancing((f) => ({ ...f, months: e.target.value }))} className={ui.input} />
            </Field>
            <Field label={p.down}>
              <input inputMode="decimal" value={financing.down} onChange={(e) => setFinancing((f) => ({ ...f, down: e.target.value }))} className={ui.input} />
            </Field>
          </div>
          <p className="text-xs text-muted">{p.financingHint}</p>
          <div className="grid grid-cols-[1fr_2fr] gap-3">
            <Field label={p.validity}>
              <input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} className={ui.input} />
            </Field>
            <Field label={p.notes}>
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={ui.input} />
            </Field>
          </div>
        </section>

        <section className={`${ui.card} ${ui.enter} min-w-0 space-y-4`} style={delay(2)}>
          <SectionTitle icon="calculator">{p.options}</SectionTitle>
          {!fit || !rec ? (
            <p className="text-sm text-muted">{p.empty}</p>
          ) : (
            <>
              <p className="text-sm text-ink-2">
                {courseName ?? t.modes[mode === "lawn" && q.commercial ? "site" : mode]}
                {shownArea && ` · ${shownArea}`}
              </p>
              {models.map((model) => (
                <Field
                  key={model}
                  label={p.unitPrice(model)}
                  hint={UNIT_PRICES[model] != null ? p.unitPriceListed : p.unitPriceMissing}
                >
                  <input
                    inputMode="decimal"
                    placeholder={UNIT_PRICES[model] != null ? String(UNIT_PRICES[model]) : ""}
                    value={prices[model] ?? ""}
                    onChange={(e) => setPrices((x) => ({ ...x, [model]: e.target.value }))}
                    className={ui.input}
                  />
                </Field>
              ))}
              <ul className="space-y-3">
                {options.map((o) => (
                  <li key={o.id} className={`space-y-2 rounded-lg border px-3 py-2 ${o.id === recommended ? "border-brand" : "border-line"}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold">
                        {o.id.toUpperCase()} · {o.lines.map((l) => `${l.units} × ${l.model}`).join(" + ")}
                      </span>
                      <span className="flex items-center gap-3 text-xs">
                        <label className="flex items-center gap-1">
                          <input type="checkbox" checked={!left[o.id]} onChange={(e) => setLeft((x) => ({ ...x, [o.id]: !e.target.checked }))} />
                          {p.include}
                        </label>
                        <label className="flex items-center gap-1">
                          <input type="radio" name="recommended" checked={o.id === recommended} disabled={!!left[o.id]} onChange={() => setChosen(o.id)} />
                          {p.recommended}
                        </label>
                      </span>
                    </div>
                    <Field
                      label={p.installPrice}
                      hint={p.installEstimate(money(o.installEstimate.total), o.installEstimate.hours.toLocaleString(lang === "fr" ? "fr-CA" : "en-CA", { maximumFractionDigits: 1 }))}
                    >
                      <input
                        inputMode="decimal"
                        value={installs[o.id] ?? ""}
                        placeholder={String(Math.round(o.installEstimate.total))}
                        onChange={(e) => setInstalls((x) => ({ ...x, [o.id]: e.target.value }))}
                        className={ui.input}
                      />
                    </Field>
                    {o.priced.net !== null && o.priced.monthly !== null && (
                      <p className="text-sm font-semibold text-accent">
                        {p.priced(money(o.priced.net), money(o.priced.monthly))}
                        {o.priced.roi && Number.isFinite(o.priced.roi.paybackMonths) && ` · ${p.payback(formatPayback(o.priced.roi.paybackMonths, lang))}`}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
              <button type="button" disabled={!ready} onClick={build} className={`${ui.btnPrimary} w-full`}>
                <Icon name="file" />
                {p.create}
              </button>
              {!ready && fit && included.length > 0 && <p className="text-sm text-muted">{p.needNames}</p>}
              <button type="button" onClick={() => void share()} className={`${ui.btnSecondary} w-full`}>
                <Icon name={shared ? "check" : "link"} />
                {shared ? p.copied : p.share}
              </button>
              <p className="text-[11px] text-muted">{p.shareHint}</p>
            </>
          )}

          {saved.length > 0 && (
            <>
              <div className="border-t border-line pt-4">
                <SectionTitle icon="list">{p.saved}</SectionTitle>
              </div>
              <ul className="space-y-2">
                {saved.map((s) => (
                  <li key={s.id} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-xs">
                    <button type="button" onClick={() => setPreview(s.data)} className="min-w-0 grow text-left">
                      <span className="block truncate font-semibold text-ink hover:underline">
                        {s.data.client.name}
                        {s.data.property.name && ` · ${s.data.property.name}`}
                      </span>
                      <span className="text-muted">{new Date(s.savedAt).toLocaleString(lang === "fr" ? "fr-CA" : "en-CA", { dateStyle: "medium", timeStyle: "short" })}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={p.remove}
                      onClick={() => {
                        deleteSaved(s.id);
                        setSaved(loadSaved());
                      }}
                      className="shrink-0 rounded p-1 text-muted hover:text-ink"
                    >
                      <Icon name="close" className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

        </section>
      </div>
    </div>
  );
}
