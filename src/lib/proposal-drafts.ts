/**
 * What's built lives on this device only (localStorage, never sent to a
 * server): the last build (`calculator.lastBuild`, the link to everything,
 * full-link.ts, updated as the page is left) and every proposal made
 * (`calculator.savedProposals`, each the document as shown). On each visit
 * without a link, the app asks whether to keep the last build or start over
 * (`ResumePrompt`), once per browser session. The proposal being built
 * travels in links as `pp` (its draft, base64url JSON).
 */
import type { Lang } from "./i18n";
import type { ProposalData } from "./proposal";

const BUILD_KEY = "calculator.lastBuild";
const SAVED_KEY = "calculator.savedProposals";
const ASKED_KEY = "calculator.resumeAsked";
/** Proposals kept on the device, newest first. */
export const MAX_SAVED = 50;

export interface ProposalDraft {
  clientName: string;
  clientLang: Lang;
  prices: Record<string, string>;
  installs: Record<string, string>;
  left: Record<string, boolean>;
  chosen: string | null;
  financing: { rate: string; months: string; down: string };
  days: string;
  notes: string;
  /** Who makes it: shown on the document. */
  rep: { name: string; company: string; email: string; phone: string };
}

export interface SavedProposal {
  id: string;
  savedAt: string;
  data: ProposalData;
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or full: the draft lasts as long as the page.
  }
}

export const loadLastBuild = () => read<string>(BUILD_KEY);
export const saveLastBuild = (url: string) => write(BUILD_KEY, url);
export const clearLastBuild = () => write(BUILD_KEY, null);

/** The draft in a link's `pp` value, or null. */
export function decodeDraft(value: string | null, decode: (v: string) => string | null): Partial<ProposalDraft> | null {
  if (!value) return null;
  try {
    const d = JSON.parse(decode(value) ?? "null") as Partial<ProposalDraft> | null;
    return d && typeof d === "object" ? d : null;
  } catch {
    return null;
  }
}

export function loadSaved(): SavedProposal[] {
  const list = read<SavedProposal[]>(SAVED_KEY);
  return Array.isArray(list) ? list.filter((s) => s && typeof s.id === "string" && s.data) : [];
}

/** Keeps a proposal as shown; returns its id on this device. */
export function saveProposal(data: ProposalData): string {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  write(SAVED_KEY, [{ id, savedAt: new Date().toISOString(), data }, ...loadSaved()].slice(0, MAX_SAVED));
  return id;
}

export function deleteSaved(id: string) {
  write(SAVED_KEY, loadSaved().filter((s) => s.id !== id));
}

/** Asked once per browser session (sessionStorage), so a reload after "Keep" doesn't ask again. */
export function alreadyAsked(): boolean {
  try {
    return sessionStorage.getItem(ASKED_KEY) === "1";
  } catch {
    return true;
  }
}

export function markAsked() {
  try {
    sessionStorage.setItem(ASKED_KEY, "1");
  } catch {
    // Nothing to remember it in: asked again on reload.
  }
}
