/** Single source of truth for public website URLs. */
export const routes = {
  home: "/",
  about: "/about-us",
  carRental: "/car-rental",
  fleet: "/fleet",
  payment: "/payment",
  contact: "/contact",
  privacy: "/privacy-policy",
  terms: "/terms-and-conditions",
  service: (slug: string) => `/services/${slug}`,
} as const;

/** Old *.html URLs -> new routes (used by next.config.ts redirects). */
export const legacyRedirects: Record<string, string> = {
  "/index.html": "/",
  "/about-us.html": routes.about,
  "/car-rental.html": routes.carRental,
  "/fleet.html": routes.fleet,
  "/payment.html": routes.payment,
  "/contact.html": routes.contact,
  "/privacy-policy.html": routes.privacy,
  "/terms&conditions.html": routes.terms,
  "/flight-booking.html": routes.service("flight-booking"),
  "/train-booking.html": routes.service("train-booking"),
  "/hotel-booking.html": routes.service("hotel-booking"),
  "/bus-booking.html": routes.service("bus-booking"),
  "/tour-booking.html": routes.service("tour-booking"),
};
