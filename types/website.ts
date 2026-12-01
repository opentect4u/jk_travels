export type FieldType =
  | "text"
  | "email"
  | "tel"
  | "password"
  | "date"
  | "number"
  | "select"
  | "textarea";

export interface FormFieldConfig {
  name: string;
  placeholder: string;
  type: FieldType;
  required?: boolean;
  options?: string[]; // for type "select"
}

export type FormIntent = "enquiry" | "contact" | "payment";

export interface ServiceContent {
  slug: string;
  /** Overrides the default /services/[slug] URL (car rental lives at /car-rental). */
  href?: string;
  /** Lucide icon key, resolved by <ServiceIcon /> */
  icon: "car" | "plane" | "train" | "hotel" | "bus" | "map-pin";
  title: string; // page heading, e.g. "AIR TICKET BOOKING"
  cardTitle: string; // short card heading, e.g. "AIR TICKET"
  tabLabel: string; // quick-booking tab, e.g. "Flight"
  navLabel: string; // menu label, e.g. "Flight Booking"
  cardDescription: string;
  cardImage: string;
  bannerImage: string;
  galleryImages: string[];
  lead: string;
  body: string[];
  formTitle: string;
  formFields: FormFieldConfig[];
}

export interface HeroSlide {
  id: string;
  image: string;
  title: string;
  subtitle: string;
  align: "center" | "left" | "right";
}

export interface Feature {
  id: string;
  icon: string;
  title: string;
  description: string;
}

export interface Car {
  id: string;
  name: string;
  level: string;
  image: string;
  description: string;
}

export interface FleetVehicle {
  id: string;
  model: string;
  image: string;
  seating: string;
  perHour: string;
  perKm: string;
  minimum: string;
}

export interface Destination {
  id: string;
  name: string;
  image: string;
  description: string;
}

export interface Testimonial {
  id: string;
  name: string;
  avatar: string;
  quote: string;
}

export interface LegalBlock {
  type: "heading" | "paragraph";
  text: string;
}

export interface LegalDocument {
  title: string;
  blocks: LegalBlock[];
}
