"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Link2, Send, Share2 } from "lucide-react";
import type { TokenReport } from "@/lib/types";
import { shareUrl, telegramText, xText } from "@/lib/share";
import { XLogo } from "./Uni";

/** Share a scan: post on X, copy a ready message for Telegram, or copy the link. */
export function ShareMenu({ r }: { r: TokenReport }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<string>();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const url = () => shareUrl(r, window.location.origin);

  async function copy(what: "tg" | "link") {
    const text = what === "tg" ? telegramText(r, url()) : url();
    try {
      await navigator.clipboard.writeText(text);
      setDone(what);
      setTimeout(() => {
        setDone(undefined);
        setOpen(false);
      }, 1100);
    } catch {
      window.prompt("Copy this:", text);
    }
  }

  function postX() {
    window.open(`https://x.com/intent/post?text=${encodeURIComponent(xText(r, url()))}`, "_blank", "noopener,noreferrer");
    setOpen(false);
  }

  const item = "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left font-sans text-[14px] transition hover:bg-white/[0.08]";

  return (
    <div ref={box} className="relative inline-block">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="inline-flex h-9 items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3.5 font-sans text-[13px] font-medium backdrop-blur-xl transition hover:bg-white/15"
      >
        <Share2 size={14} /> Share
      </button>
      {open && (
        <div className="absolute left-0 top-11 z-40 w-[240px] rounded-2xl border border-white/12 bg-[#0b0d12]/95 p-1.5 shadow-[0_24px_60px_-20px_rgba(0,0,0,.9)] backdrop-blur-2xl">
          <button onClick={postX} className={item}>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-black">
              <XLogo size={13} />
            </span>
            Post on X
          </button>
          <button onClick={() => copy("tg")} className={item}>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#2aabee]">{done === "tg" ? <Check size={14} /> : <Send size={13} />}</span>
            {done === "tg" ? "Copied, paste it in TG" : "Copy for Telegram"}
          </button>
          <button onClick={() => copy("link")} className={item}>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10">{done === "link" ? <Check size={14} /> : <Link2 size={14} />}</span>
            {done === "link" ? "Link copied" : "Copy link"}
          </button>
        </div>
      )}
    </div>
  );
}
