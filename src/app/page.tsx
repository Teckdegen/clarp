"use client";
import { OfficialHome } from "@/components/Official";
import { GlassSearch } from "@/components/SearchBar";

export default function Home() {
  return (
    <section className="relative -mt-[68px] flex min-h-[100svh] flex-col items-center justify-center px-4 pb-16 pt-28 text-center">
      <div className="rise w-full max-w-[660px]">
        <h1 className="font-sans text-[44px] font-semibold leading-[1.02] tracking-[-0.035em] sm:text-[68px]">Is it a larp?</h1>
        <p className="mx-auto mt-4 max-w-[420px] font-sans text-[17px] text-white/70">Check any Clanker v5 token before you buy.</p>
        <div className="mt-9 text-left">
          <GlassSearch />
        </div>
        <OfficialHome />
      </div>
    </section>
  );
}
