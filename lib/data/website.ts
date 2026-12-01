import { cacheLife, cacheTag } from "next/cache";
import { services } from "@/content/services";
import { fleet, popularCars } from "@/content/cars";
import { destinations, features, heroSlides, testimonials } from "@/content/home";
import { privacyPolicy, termsAndConditions } from "@/content/legal";

/**
 * Website data access layer.
 *
 * Every getter is an async, individually cached function (`use cache` + a
 * cacheLife profile + a tag for on-demand `revalidateTag`). Today they return
 * the static content/ files; when the backend is ready, replace the body with
 * `await apiRequest<T>("/website/...")` - callers and caching stay unchanged.
 */

export async function getHeroSlides() {
  "use cache";
  cacheLife("days");
  cacheTag("hero-slides");
  return heroSlides;
}

export async function getServices() {
  "use cache";
  cacheLife("days");
  cacheTag("services");
  return services;
}

export async function getServiceBySlug(slug: string) {
  "use cache";
  cacheLife("days");
  cacheTag("services", `service:${slug}`);
  return services.find((s) => s.slug === slug) ?? null;
}

export async function getFeatures() {
  "use cache";
  cacheLife("days");
  cacheTag("features");
  return features;
}

export async function getPopularCars() {
  "use cache";
  cacheLife("hours");
  cacheTag("cars");
  return popularCars;
}

export async function getFleet() {
  "use cache";
  cacheLife("hours");
  cacheTag("fleet");
  return fleet;
}

export async function getDestinations() {
  "use cache";
  cacheLife("days");
  cacheTag("destinations");
  return destinations;
}

export async function getTestimonials() {
  "use cache";
  cacheLife("days");
  cacheTag("testimonials");
  return testimonials;
}

export async function getLegalDocument(kind: "privacy" | "terms") {
  "use cache";
  cacheLife("max");
  cacheTag(`legal:${kind}`);
  return kind === "privacy" ? privacyPolicy : termsAndConditions;
}
