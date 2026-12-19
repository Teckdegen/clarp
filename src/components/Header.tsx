"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { GlassSearch } from "./SearchBar";
import { ClarpMark } from "./Shapes";

export function Header() {
  const path = usePathname();
  const home = path === "/";
  // token and wallet pages draw their own dashboard top bar
  const [open, setOpen] = useState(false);

  // close on navigation
  useEffect(() => setOpen(false), [path]);

  // ⌘K / Ctrl+K opens, Esc closes
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && !home) {
        e.preventDefault();
        setOpen(true);
      }
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [home]);

  return (
    <>
      <header className="relative z-30">
        <div className="mx-auto flex h-[68px] max-w-[1200px] items-center gap-4 px-4 sm:px-6">
          <Link href="/" className="flex shrink-0 items-center" aria-label="Clarp home">
            <ClarpMark size={34} id="hdr" />
          </Link>
          {!home && (
            <button
              onClick={() => setOpen(true)}
              aria-label="Search tokens and dev wallets"
              title="Search  ⌘K"
              className="ml-auto flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-white backdrop-blur-xl transition hover:bg-white/15"
            >
              <Search size={17} />
            </button>
          )}
        </div>
      </header>

      <SearchModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function SearchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);
  return (
    <>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-[18vh] backdrop-blur-md" onMouseDown={() => onClose()}>
          <div className="rise w-full max-w-[640px]" onMouseDown={(e) => e.stopPropagation()}>
            <div className="mb-3 flex justify-end">
              <button onClick={() => onClose()} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-white/80 transition hover:bg-white/15 hover:text-white">
                <X size={17} />
              </button>
            </div>
            <GlassSearch />
          </div>
        </div>
      )}
    </>
  );
}
