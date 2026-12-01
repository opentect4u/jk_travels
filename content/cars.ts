import type { Car, FleetVehicle } from "@/types/website";

export const carTypes = [
  "SWIFT DZIRE",
  "TOYOTA ETIOS",
  "TOYOTA INNOVA",
  "TOYOTA INNOVA CRYSTA",
  "HONDA CITY",
  "TOYOTA FORTUNER",
  "TOYOTA CAMRY",
  "AUDI A4",
  "BMW 5",
  "AUDI A6",
  "MERCEDES E-CLASS",
  "JAGUAR XE",
  "AUDI Q7",
  "JAGUAR XF",
  "BMW 7",
  "MERCEDES S CLASS",
  "MERCEDES E CABRIOLET",
];

const desc = "Book your car hassle free this time, Lorem ipsum dolor sit amet.";

/** Placeholder data copied from the legacy home page - replaced by the API later. */
export const popularCars: Car[] = [
  { id: "audi-a4-1", name: "Audi A4", level: "advanced", image: "/images/car1.jpg", description: desc },
  { id: "bmw-5-1", name: "BMW 5", level: "beginner", image: "/images/car2.jpg", description: desc },
  { id: "corolla-1", name: "Toyota Corolla Altis", level: "Professional", image: "/images/car3.jpg", description: desc },
  { id: "audi-a4-2", name: "Audi A4", level: "advanced", image: "/images/car1.jpg", description: desc },
  { id: "bmw-5-2", name: "BMW 5", level: "advanced", image: "/images/car2.jpg", description: desc },
  { id: "corolla-2", name: "Toyota Corolla Altis", level: "Professional", image: "/images/car3.jpg", description: desc },
];

/** Placeholder data copied from the legacy fleet page - replaced by the API later. */
export const fleet: FleetVehicle[] = Array.from({ length: 6 }, (_, i) => ({
  id: `honda-city-${i + 1}`,
  model: "Honda City",
  image: "/images/White-Orchid-Pearl.jpg",
  seating: "4 + Driver",
  perHour: "Rs. 25",
  perKm: "Rs. 250",
  minimum: "Rs. 2500 for 10",
}));
