/**
 * One link for everything built: the Acreage tab's property and settings,
 * the Incentives profile (i_), the ROI inputs (r_) and the proposal being
 * built (pp, its draft as base64url JSON). Nothing is stored on a server:
 * the link is the whole state. Each tab registers what it would put in its
 * own link; a tab never opened keeps whatever the current URL holds for it.
 */
import type { ParamValue } from "./share";
import { getAcreageLink } from "./quote-store";

type Params = () => Record<string, ParamValue>;
const parts = new Map<string, Params>();

/** A tab's parameters, prefix included ("i_", "r_", "pp"), or null when it unmounts. */
export function registerLinkPart(prefix: string, fn: Params | null) {
  if (fn) parts.set(prefix, fn);
  else parts.delete(prefix);
}

const PREFIXES = ["i_", "r_", "pp"];
const ownedBy = (key: string) => PREFIXES.find((p) => key === p || key.startsWith(p));

/** The link to everything built, opening on `hash` (default: the tab shown now). */
export function fullShareUrl(hash = window.location.hash): string {
  const base = new URL(getAcreageLink() ?? window.location.href, window.location.href);
  const query = new URLSearchParams();
  base.searchParams.forEach((v, k) => {
    if (!ownedBy(k)) query.set(k, v);
  });
  const current = new URLSearchParams(window.location.search);
  for (const prefix of PREFIXES) {
    const fn = parts.get(prefix);
    if (fn) {
      for (const [k, v] of Object.entries(fn())) {
        if (v === null || v === undefined || v === "") continue;
        query.set(k, typeof v === "boolean" ? (v ? "1" : "0") : String(v));
      }
    } else current.forEach((v, k) => ownedBy(k) === prefix && query.set(k, v));
  }
  const qs = query.toString();
  return `${window.location.origin}${window.location.pathname}${qs ? `?${qs}` : ""}${hash}`;
}

/** Text as base64url (UTF-8 safe), and back (null when it isn't). */
export function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(value: string): string | null {
  try {
    const bin = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
}

/** Whether the page was opened from a link that carries anything (then it's not asked to keep or reset). */
export const openedFromLink = () => window.location.search.length > 1;
