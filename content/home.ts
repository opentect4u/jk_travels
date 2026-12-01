import type { Destination, Feature, HeroSlide, Testimonial } from "@/types/website";

export const heroSlides: HeroSlide[] = [
  { id: "1", image: "/images/banner-1.jpg", title: "WELCOME TO JK TRAVELS", subtitle: "Let Your Next Stop Be Anywhere", align: "center" },
  { id: "2", image: "/images/banner-2.jpg", title: "CAB BOOKING", subtitle: "Cab Booking Is Much Easy Now", align: "left" },
  { id: "3", image: "/images/banner-3.jpg", title: "FLIGHT TICKET", subtitle: "Bring Convenience To Air Ticketing", align: "right" },
  { id: "4", image: "/images/banner-4.jpg", title: "HOTEL BOOKING", subtitle: "Extravagant Stay Options To Fuel Your Soul", align: "left" },
  { id: "5", image: "/images/banner-5.jpg", title: "BUS BOOKING", subtitle: "Book A Bus To Anywhere", align: "right" },
  { id: "6", image: "/images/banner-6.jpg", title: "TRAIN TICKET", subtitle: "Let Us Take The Hassle Away From Ticket Booking", align: "left" },
  { id: "7", image: "/images/banner-7.jpg", title: "TOUR PACKAGES", subtitle: "Get Best Tour Packages From Us", align: "right" },
];

export const features: Feature[] = [
  {
    id: "support",
    icon: "/images/24-7.png",
    title: "24/7 Service",
    description:
      "Dedicated tour manager's just a call away - 24/7. Be it emergency, booking changes or request issues, we solve it for you over a phone call.",
  },
  {
    id: "pan-india",
    icon: "/images/global.png",
    title: "Pan India Service",
    description: "Best-in-class operating processes of globally acclaimed standards.",
  },
  {
    id: "rates",
    icon: "/images/low-rate.png",
    title: "Lowest Rates Guarantee",
    description: "Find a lower rate than ours & we will refund you the difference.",
  },
  {
    id: "flexible",
    icon: "/images/flexible.png",
    title: "Flexibility & Customization",
    description:
      "Plan as you want to. Book your desired hotels & tour packages. Book only what you want & skip what you don't. No rigid itineraries.",
  },
  {
    id: "transparent",
    icon: "/images/booking.png",
    title: "Transparent Booking Procedure (No Hidden cost)",
    description:
      "Honest cancellation policies. Partial payments. Instant package confirmation within 45 minutes. No hidden costs.",
  },
  {
    id: "reliable",
    icon: "/images/reliable.png",
    title: "Reliable Service",
    description: "Assured coverage of all the mentioned services.",
  },
];

const placeText = "Known for the beautiful and the sacred monastery of guru Rinpoche";

export const destinations: Destination[] = [
  { id: "bhutan", name: "Bhutan", image: "/images/bh.jpg", description: placeText },
  { id: "sikkim", name: "Sikkim", image: "/images/si.jpg", description: placeText },
  { id: "darjeeling", name: "Darjeeling", image: "/images/dar.jpg", description: placeText },
  { id: "kalimpong", name: "Kalimpong", image: "/images/kal.jpg", description: placeText },
  { id: "delhi", name: "Delhi", image: "/images/d1.jpg", description: placeText },
  { id: "kashmir", name: "Kashmir", image: "/images/kas.jpg", description: placeText },
  { id: "nepal", name: "Nepal", image: "/images/nep.jpg", description: placeText },
  { id: "mumbai", name: "Mumbai", image: "/images/mum.jpg", description: placeText },
];

export const testimonials: Testimonial[] = [
  {
    id: "nila",
    name: "Nila Saha",
    avatar: "/images/testimonial_girl.jpg",
    quote:
      "I've been taking my service from Jk Travels for a number of years and have always had a good experience. Customer service is excellent and they are always recommendable.",
  },
  {
    id: "saroj",
    name: "Saroj Saha",
    avatar: "/images/testimonial_boy.png",
    quote:
      "Prompt, honest and good person to work with. Always reasonable prices with the great service provided by them.",
  },
  {
    id: "tulsi",
    name: "Tulsi Das",
    avatar: "/images/testimonial_girl.jpg",
    quote:
      "I've been taking my service from Jk Travels for a number of years and have always had a good experience. Customer service is excellent and they are always recommendable.",
  },
];
