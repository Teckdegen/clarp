import type { ScanEvent } from "./types";

/** Turn an async job that emits ScanEvents into an NDJSON streaming Response. */
export function ndjson(job: (emit: (ev: ScanEvent) => void) => Promise<void>): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (ev: ScanEvent) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(ev) + "\n"));
        } catch {
          /* client went away */
        }
      };
      // an empty line now and then keeps phones and proxies from dropping a quiet connection
      const beat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode("\n"));
        } catch {
          /* client went away */
        }
      }, 10_000);
      try {
        await job(emit);
      } catch (e) {
        emit({ t: "error", message: e instanceof Error ? e.message : String(e) });
      } finally {
        clearInterval(beat);
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });
  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
}

export function parseLists(body: any) {
  const addr = (a: unknown) => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a);
  return {
    flagged: Array.isArray(body?.flagged) ? body.flagged.filter(addr).slice(0, 5000) : [],
    hubs: Array.isArray(body?.hubs)
      ? body.hubs.filter((h: any) => addr(h?.address)).map((h: any) => ({ address: h.address, label: String(h.label ?? "hub").slice(0, 60) })).slice(0, 2000)
      : [],
  };
}
