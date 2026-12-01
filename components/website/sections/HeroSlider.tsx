"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import type { HeroSlide } from "@/types/website";

const alignClass = {
  center: "items-center text-center",
  left: "items-start text-left",
  right: "items-end text-right",
} as const;

export function HeroSlider({ slides, intervalMs = 5000 }: { slides: HeroSlide[]; intervalMs?: number }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % slides.length), intervalMs);
    return () => clearInterval(id);
  }, [paused, slides.length, intervalMs]);

  const go = (dir: 1 | -1) => setIndex((i) => (i + dir + slides.length) % slides.length);

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Highlights"
      className="relative h-[55vh] min-h-[320px] w-full overflow-hidden md:h-[75vh]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {slides.map((s, i) => (
        <div
          key={s.id}
          aria-hidden={i !== index}
          className={cn("absolute inset-0 transition-opacity duration-1000", i === index ? "opacity-100" : "opacity-0")}
        >
          {/* Only the first slide is eager (LCP); the rest lazy-load. */}
          <Image
            src={s.image}
            alt={s.title}
            fill
            sizes="100vw"
            priority={i === 0}
            loading={i === 0 ? "eager" : "lazy"}
            className="object-cover"
          />
          <div className="absolute inset-0 bg-black/35" />
          <div className={cn("absolute inset-0 mx-auto flex max-w-7xl flex-col justify-center px-12 text-white", alignClass[s.align])}>
            <h2 className="text-3xl font-extrabold tracking-wide drop-shadow md:text-6xl">{s.title}</h2>
            <p className="mt-3 text-lg drop-shadow md:text-2xl">{s.subtitle}</p>
          </div>
        </div>
      ))}

      <button type="button" aria-label="Previous slide" onClick={() => go(-1)} className="absolute left-3 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-black/40 text-white hover:bg-black/60">
        <ChevronLeft />
      </button>
      <button type="button" aria-label="Next slide" onClick={() => go(1)} className="absolute right-3 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-black/40 text-white hover:bg-black/60">
        <ChevronRight />
      </button>

      <div className="absolute inset-x-0 bottom-14 flex justify-center gap-2 md:bottom-20">
        {slides.map((s, i) => (
          <button
            key={s.id}
            type="button"
            aria-label={`Go to slide ${i + 1}`}
            aria-current={i === index}
            onClick={() => setIndex(i)}
            className={cn("h-2.5 rounded-full transition-all", i === index ? "w-8 bg-white" : "w-2.5 bg-white/50")}
          />
        ))}
      </div>
    </section>
  );
}
