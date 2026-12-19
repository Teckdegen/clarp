"use client";
import { usePathname } from "next/navigation";

// Ribbed "fluted glass" backdrop used on every page: soft blue/grey blobs under fine vertical ribs.
const ribs = [
  "repeating-linear-gradient(90deg, rgba(255,255,255,.10) 0 1px, transparent 1px 7px, rgba(0,0,0,.35) 7px 9px, transparent 9px 13px)",
  "repeating-linear-gradient(90deg, transparent 0 23px, rgba(0,0,0,.45) 23px 29px, rgba(255,255,255,.07) 29px 31px, transparent 31px 47px)",
  "repeating-linear-gradient(90deg, rgba(255,255,255,.05) 0 3px, transparent 3px 61px, rgba(0,0,0,.3) 61px 70px, transparent 70px 97px)",
].join(",");

export function Backdrop() {
  const home = usePathname() === "/";
  return (
    <div
      aria-hidden
      className={home ? "pointer-events-none absolute inset-x-0 top-0 -z-0 h-[100svh]" : "pointer-events-none fixed inset-0 -z-0"}
      style={home ? { maskImage: "linear-gradient(180deg, #000 72%, transparent)", WebkitMaskImage: "linear-gradient(180deg, #000 72%, transparent)" } : undefined}
    >
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(60% 45% at 18% 48%, #1d4fae 0%, transparent 70%), radial-gradient(45% 40% at 70% 22%, #3f6fc2 0%, transparent 70%), radial-gradient(55% 35% at 82% 50%, #050505 0%, transparent 75%), radial-gradient(70% 40% at 50% 92%, #6f7f96 0%, transparent 75%), linear-gradient(180deg, #5b6f8f 0%, #1a2233 45%, #0b0d12 52%, #59647a 100%)",
        }}
      />
      <div className="absolute inset-0 opacity-90" style={{ backgroundImage: ribs }} />
      {home ? (
        <div className="absolute inset-x-0 top-1/2 h-[34%] -translate-y-1/2" style={{ background: "linear-gradient(180deg, transparent, rgba(0,0,0,.55) 35%, rgba(0,0,0,.55) 65%, transparent)" }} />
      ) : (
        // inner pages: same ribs, dimmed so numbers and tables stay easy to read
        <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(5,7,12,.58), rgba(5,7,12,.7) 40%, rgba(5,7,12,.76))" }} />
      )}
    </div>
  );
}
