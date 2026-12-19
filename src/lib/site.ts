/**
 * The public address of this deployment, never hard-coded.
 * SITE_URL wins; on Vercel it falls back to the project's production domain, then the deployment URL;
 * locally it's the dev server.
 */
export function siteUrl(): string {
  const raw =
    process.env.SITE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`) ||
    (process.env.VERCEL_URL && `https://${process.env.VERCEL_URL}`) ||
    `http://localhost:${process.env.PORT || 3000}`;
  const withScheme = /^https?:\/\//.test(raw) ? raw : `https://${raw}`;
  return withScheme.replace(/\/+$/, "");
}

/** Just the host, for display ("clarp.fun", "localhost:3000"). */
export function siteHost(): string {
  try {
    return new URL(siteUrl()).host;
  } catch {
    return "";
  }
}
