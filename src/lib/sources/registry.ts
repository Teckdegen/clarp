// Is the code actually shipped? Package registries + the Wayback Machine. All free, no keys.
import { fetchJson } from "../http";
import type { PublishedPackage } from "../types";


const norm = (u?: string) => (u ?? "").toLowerCase().replace(/^git\+/, "").replace(/\.git$/, "").replace(/^git:\/\//, "https://");

export async function npmPackage(name: string, repoFull: string): Promise<PublishedPackage | undefined> {
  const enc = name.startsWith("@") ? `@${encodeURIComponent(name.slice(1))}` : encodeURIComponent(name);
  try {
    const j = await fetchJson<{ repository?: { url?: string } | string; versions?: Record<string, unknown>; time?: Record<string, string> }>(
      `https://registry.npmjs.org/${enc}`,
      { ttl: 3600, timeoutMs: 10000, retries: 0, maxBytes: 4_000_000 },
    );
    const repoUrl = typeof j.repository === "string" ? j.repository : j.repository?.url;
    const dl = await fetchJson<{ downloads?: number }>(`https://api.npmjs.org/downloads/point/last-week/${enc}`, { ttl: 3600, retries: 0 }).catch(() => undefined);
    return {
      registry: "npm",
      name,
      url: `https://www.npmjs.com/package/${name}`,
      linksBack: norm(repoUrl).includes(repoFull.toLowerCase()),
      downloads: dl?.downloads,
      versions: j.versions ? Object.keys(j.versions).length : undefined,
      firstPublished: j.time?.created,
    };
  } catch {
    return undefined;
  }
}

export async function pypiPackage(name: string, repoFull: string): Promise<PublishedPackage | undefined> {
  try {
    const j = await fetchJson<{ info: { project_urls?: Record<string, string> | null; home_page?: string }; releases: Record<string, { upload_time?: string }[]> }>(
      `https://pypi.org/pypi/${encodeURIComponent(name)}/json`,
      { ttl: 3600, timeoutMs: 10000, retries: 0, maxBytes: 4_000_000 },
    );
    const urls = [j.info.home_page, ...Object.values(j.info.project_urls ?? {})].map(norm);
    const first = Object.values(j.releases).flat().map((r) => r.upload_time).filter(Boolean).sort()[0];
    return {
      registry: "PyPI",
      name,
      url: `https://pypi.org/project/${name}/`,
      linksBack: urls.some((u) => u.includes(repoFull.toLowerCase())),
      versions: Object.keys(j.releases).length,
      firstPublished: first,
    };
  } catch {
    return undefined;
  }
}

export async function cratePackage(name: string, repoFull: string): Promise<PublishedPackage | undefined> {
  try {
    const j = await fetchJson<{ crate: { repository?: string; recent_downloads?: number; created_at: string }; versions: unknown[] }>(
      `https://crates.io/api/v1/crates/${encodeURIComponent(name)}`,
      { ttl: 3600, timeoutMs: 10000, retries: 0 },
    );
    return {
      registry: "crates.io",
      name,
      url: `https://crates.io/crates/${name}`,
      linksBack: norm(j.crate.repository).includes(repoFull.toLowerCase()),
      downloads: j.crate.recent_downloads,
      versions: j.versions?.length,
      firstPublished: j.crate.created_at,
    };
  } catch {
    return undefined;
  }
}

/**
 * First time the Wayback Machine saw this host (ISO), if ever. Pass the domain's registration date so a
 * previous owner's old site (expired domain, bought again) doesn't count as this project's history.
 */
export async function firstArchived(host: string, since?: string): Promise<string | undefined> {
  const from = since ? `&from=${since.slice(0, 10).replace(/-/g, "")}` : "";
  try {
    const rows = await fetchJson<string[][]>(
      `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(host)}&output=json&limit=1&fl=timestamp&filter=statuscode:200${from}`,
      { ttl: 86400, timeoutMs: 12000, retries: 0 },
    );
    const ts = rows?.[1]?.[0];
    if (!ts) return undefined;
    return `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}T${ts.slice(8, 10) || "00"}:${ts.slice(10, 12) || "00"}:00Z`;
  } catch {
    return undefined;
  }
}
