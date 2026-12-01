"use client";

import Image from "next/image";
import { Carousel } from "@/components/ui/Carousel";

export default function ServiceGallery({ images, title }: { images: string[]; title: string }) {
  return (
    <Carousel label={`${title} gallery`} itemClassName="basis-full sm:basis-[calc(50%-12px)] lg:basis-[calc(33.333%-16px)]">
      {images.map((src) => (
        <div key={src} className="relative aspect-[4/3] overflow-hidden rounded-lg">
          <Image src={src} alt={title} fill sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" className="object-cover" />
        </div>
      ))}
    </Carousel>
  );
}
