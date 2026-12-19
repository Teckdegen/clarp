"use client";
// Everything you scan, flag or configure lives in this browser (IndexedDB). Nothing is sent anywhere
// except the scan requests to your own local server.
import { get, set, del } from "idb-keyval";
import type { ChainKey } from "./chains";
import type { LocalLists, TokenReport, WalletReport } from "./types";

export interface HistoryEntry {
  kind: "token" | "wallet";
  chain: ChainKey;
  address: string;
  name?: string;
  symbol?: string;
  image?: string;
  verdict?: string;
  total?: number;
  holdersLabel?: string;
  devLabel?: string;
  techLabel?: string;
  marketCap?: number;
  at: string;
}

export interface FlaggedWallet {
  address: string;
  reason: string;
  source: "manual" | "auto";
  at: string;
}

export interface HubLabel {
  address: string;
  label: string;
}

const HISTORY = "history";
const FLAGGED = "flagged";
const HUBS = "hubs";

const reportKey = (kind: string, chain: string, address: string) => `report:${kind}:${chain}:${address.toLowerCase()}`;

export async function getHistory(): Promise<HistoryEntry[]> {
  return (await get<HistoryEntry[]>(HISTORY)) ?? [];
}

export async function addHistory(e: HistoryEntry) {
  const list = (await getHistory()).filter((x) => !(x.kind === e.kind && x.chain === e.chain && x.address === e.address));
  list.unshift(e);
  await set(HISTORY, list.slice(0, 500));
  notify();
}

export async function clearHistory() {
  const list = await getHistory();
  await Promise.all(list.map((e) => del(reportKey(e.kind, e.chain, e.address))));
  await set(HISTORY, []);
  notify();
}

export async function saveReport(kind: "token", chain: string, address: string, r: TokenReport): Promise<void>;
export async function saveReport(kind: "wallet", chain: string, address: string, r: WalletReport): Promise<void>;
export async function saveReport(kind: string, chain: string, address: string, r: unknown) {
  await set(reportKey(kind, chain, address), r);
}

export async function loadReport<T>(kind: "token" | "wallet", chain: string, address: string): Promise<T | undefined> {
  return get<T>(reportKey(kind, chain, address));
}

export async function getFlagged(): Promise<FlaggedWallet[]> {
  return (await get<FlaggedWallet[]>(FLAGGED)) ?? [];
}

export async function flagWallet(address: string, reason: string, source: "manual" | "auto" = "manual") {
  const a = address.toLowerCase();
  const list = await getFlagged();
  if (list.some((f) => f.address === a)) return false;
  list.unshift({ address: a, reason, source, at: new Date().toISOString() });
  await set(FLAGGED, list);
  notify();
  return true;
}

export async function unflagWallet(address: string) {
  await set(FLAGGED, (await getFlagged()).filter((f) => f.address !== address.toLowerCase()));
  notify();
}

export async function setFlagged(list: FlaggedWallet[]) {
  await set(FLAGGED, list);
  notify();
}

export async function getHubs(): Promise<HubLabel[]> {
  return (await get<HubLabel[]>(HUBS)) ?? [];
}

export async function setHubs(list: HubLabel[]) {
  await set(HUBS, list);
  notify();
}

export async function localLists(): Promise<LocalLists> {
  const [flagged, hubs] = await Promise.all([getFlagged(), getHubs()]);
  return { flagged: flagged.map((f) => f.address), hubs };
}

// Tiny change notifier so pages refresh when lists change.
const listeners = new Set<() => void>();
function notify() {
  listeners.forEach((l) => l());
}
export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Current server stamp (engine version + which keys are set). Cached for this page session. */
let stampPromise: Promise<string | undefined> | undefined;
export function serverStamp(): Promise<string | undefined> {
  stampPromise ??= fetch("/api/status")
    .then((r) => r.json())
    .then((j) => j.stamp as string)
    .catch(() => undefined);
  return stampPromise;
}

/** A saved report needs a fresh scan if it's old, or was made with a different engine / key setup. */
export async function isStale(r: { scannedAt: string; stamp?: string } | undefined, maxAgeMs = 15 * 60_000): Promise<boolean> {
  if (!r) return true;
  if (Date.now() - new Date(r.scannedAt).getTime() > maxAgeMs) return true;
  const now = await serverStamp();
  return Boolean(now && r.stamp !== now);
}
