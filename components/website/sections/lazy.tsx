"use client";

import { lazyOnView } from "@/components/common/lazy-on-view";

/**
 * Lazy (load-on-scroll) versions of the below-the-fold client sections.
 * Import these from pages instead of the sections themselves.
 */
export const LazyCarShowcase = lazyOnView(() => import("./CarShowcase"), { minHeight: 560 });
export const LazyTestimonials = lazyOnView(() => import("./Testimonials"), { minHeight: 420 });
export const LazyGallery = lazyOnView(() => import("./ServiceGallery"), { minHeight: 260, rootMargin: "100px" });
