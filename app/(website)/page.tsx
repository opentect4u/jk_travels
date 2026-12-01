import { HeroSlider } from "@/components/website/sections/HeroSlider";
import { QuickBooking } from "@/components/website/sections/QuickBooking";
import { AboutIntro } from "@/components/website/sections/AboutIntro";
import { ServiceCards } from "@/components/website/sections/ServiceCards";
import { WhyChooseUs } from "@/components/website/sections/WhyChooseUs";
import { DestinationGrid } from "@/components/website/sections/DestinationGrid";
import { LazyCarShowcase, LazyTestimonials } from "@/components/website/sections/lazy";
import {
  getDestinations,
  getFeatures,
  getHeroSlides,
  getPopularCars,
  getServices,
  getTestimonials,
} from "@/lib/data/website";

export default async function HomePage() {
  const [slides, services, features, cars, destinations, testimonials] = await Promise.all([
    getHeroSlides(),
    getServices(),
    getFeatures(),
    getPopularCars(),
    getDestinations(),
    getTestimonials(),
  ]);

  return (
    <>
      {/* Above the fold: rendered eagerly */}
      <HeroSlider slides={slides} />
      <QuickBooking services={services} />
      <AboutIntro />
      <ServiceCards services={services} />
      <WhyChooseUs features={features} />
      {/* Below the fold: JS chunk loads when scrolled near */}
      <LazyCarShowcase cars={cars} />
      <DestinationGrid destinations={destinations} />
      <LazyTestimonials items={testimonials} />
    </>
  );
}
