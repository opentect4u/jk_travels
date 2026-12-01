import type { FormFieldConfig, ServiceContent } from "@/types/website";
import { carTypes } from "./cars";

const person: FormFieldConfig[] = [
  { name: "name", placeholder: "Name", type: "text", required: true },
  { name: "mobile", placeholder: "Mobile Number", type: "tel", required: true },
  { name: "email", placeholder: "Email Id", type: "email" },
];

const message: FormFieldConfig = {
  name: "message",
  placeholder: "Message / Requirement",
  type: "textarea",
};

const journey: FormFieldConfig[] = [
  { name: "from", placeholder: "Journey From", type: "text", required: true },
  { name: "to", placeholder: "Journey To", type: "text", required: true },
  { name: "date", placeholder: "Journey Date", type: "date", required: true },
];

const img = (n: number) => `/images/ser${n}.jpg`;

export const services: ServiceContent[] = [
  {
    slug: "car-rental",
    href: "/car-rental",
    icon: "car",
    title: "RENT A CAR",
    cardTitle: "RENT A CAR",
    tabLabel: "Car",
    navLabel: "Car Rental",
    cardDescription:
      "Rent a car bookings can be very inconvenient so book a bus ticket from us that is assured.",
    cardImage: "/images/ho-ser1.jpg",
    bannerImage: "/images/car-rent-detailbg.jpg",
    galleryImages: [17, 18, 19, 20, 21, 22].map(img),
    lead: "We bring you convenient car rental services at the best price that you can possibly get in the market or at any of the online bookings.",
    body: [
      "We not only remove the hassle behind car booking but also ensure that your journey is as convenient as you have always wanted it to be. Contact us for any destination and we will do the rest for you.",
      "Take a car on rent from JK Travel to discover the old world charm of the city by going for a tour drive to its vintage streets. It's worthwhile to know that the Tour Drive still has awe-inspiring fantastic destinations to visit during the holiday trip.",
    ],
    formTitle: "Book Your Car To Rent",
    formFields: [
      { name: "city", placeholder: "City", type: "text", required: true },
      { name: "date", placeholder: "Travel Date", type: "date", required: true },
      { name: "carType", placeholder: "Car Type", type: "select", options: carTypes },
      ...person,
      message,
    ],
  },
  {
    slug: "flight-booking",
    icon: "plane",
    title: "AIR TICKET BOOKING",
    cardTitle: "AIR TICKET",
    tabLabel: "Flight",
    navLabel: "Flight Booking",
    cardDescription:
      "Air ticket bookings can be very inconvenient so book a ticket from us that is assured.",
    cardImage: "/images/ho-ser2.jpg",
    bannerImage: "/images/flight-book-bg.jpg",
    galleryImages: [1, 2, 3].map(img),
    lead: "We bring you convenient air ticket services which are at the best price that you can possibly get in the market or at any of the online bookings.",
    body: [
      "We not only remove the hassle behind air ticketing but also ensure that your journey is as convenient as you have always wanted it to be. Contact us for any destination air tickets and we will do the rest for you.",
      "JK Travel is a reliable travel agent of India, which offers great deals on air tickets. Book flights for all destinations across India at the lowest airfares with us. As one of the leading travel agencies of Kolkata, we constantly endeavour to make your vacation memorable.",
    ],
    formTitle: "Fill Up Form To Book..",
    formFields: [...journey, ...person, message],
  },
  {
    slug: "train-booking",
    icon: "train",
    title: "TRAIN TICKET BOOKING",
    cardTitle: "TRAIN TICKET",
    tabLabel: "Train",
    navLabel: "Train Booking",
    cardDescription:
      "Train ticket bookings can be very inconvenient so book a ticket from us that is assured.",
    cardImage: "/images/ho-ser3.jpg",
    bannerImage: "/images/train-book-bg.jpg",
    galleryImages: [4, 5, 6, 7].map(img),
    lead: "We bring you convenient train ticket services which are at the best price that you can possibly get in the market or at any of the online bookings.",
    body: [
      "We not only remove the hassle behind train ticketing but also ensure that your journey is as convenient as you have always wanted it to be.",
      "Traveling by train is a popular choice for both short commutes and longer journeys, and for a good reason. With over a thousand routes connecting cities in India, traveling by train is the most convenient mode of travel with JK Travel.",
    ],
    formTitle: "Fill Up Form To Book..",
    formFields: [...journey, ...person, message],
  },
  {
    slug: "hotel-booking",
    icon: "hotel",
    title: "HOTEL BOOKING",
    cardTitle: "HOTEL BOOKING",
    tabLabel: "Hotel",
    navLabel: "Hotel Booking",
    cardDescription:
      "Hotel bookings can be very inconvenient so book a stay from us that is assured.",
    cardImage: "/images/ho-ser6.jpg",
    bannerImage: "/images/hotel-book-bg.jpg",
    galleryImages: [8, 9, 10].map(img),
    lead: "We bring you convenient hotel booking services which are at the best price that you can possibly get in the market or at any of the online bookings.",
    body: [
      "We take the hassle out of finding a place to stay so that your trip is as comfortable as you have always wanted it to be.",
      "Online hotel reservations are a popular method for booking hotel rooms. Travellers can book rooms on a computer by using online security to protect their privacy and financial information and by using several online travel agents.",
    ],
    formTitle: "Fill Up Form To Book..",
    formFields: [
      { name: "city", placeholder: "City", type: "text", required: true },
      { name: "checkIn", placeholder: "Check-in Date", type: "date", required: true },
      { name: "checkOut", placeholder: "Check-out Date", type: "date", required: true },
      ...person,
      message,
    ],
  },
  {
    slug: "bus-booking",
    icon: "bus",
    title: "BUS BOOKING",
    cardTitle: "BUS BOOKING",
    tabLabel: "Bus",
    navLabel: "Bus Booking",
    cardDescription:
      "Bus bookings can be very inconvenient so book a bus ticket from us that is assured.",
    cardImage: "/images/ho-ser4.jpg",
    bannerImage: "/images/bus-book-bg.jpg",
    galleryImages: [11, 12, 13].map(img),
    lead: "We bring you convenient bus ticket services which are at the best price that you can possibly get in the market or at any of the online bookings.",
    body: [
      "We not only remove the hassle behind bus ticketing but also ensure that your journey is as convenient as you have always wanted it to be.",
      "There are many advantages of online bus ticket booking. You can choose your preferred seats. Online bus ticket booking keeps you away from the long queues of the offline ticket counters.",
    ],
    formTitle: "Fill Up Form To Book..",
    formFields: [...journey, ...person, message],
  },
  {
    slug: "tour-booking",
    icon: "map-pin",
    title: "TOUR PACKAGES",
    cardTitle: "TOUR PACKAGES",
    tabLabel: "Tour",
    navLabel: "Tour Booking",
    cardDescription:
      "Tour packages can be very inconvenient to plan so book one from us that is assured.",
    cardImage: "/images/ho-ser5.jpg",
    bannerImage: "/images/tour-detailbg.jpg",
    galleryImages: [14, 15, 16].map(img),
    lead: "We bring you convenient tour package services which are at the best price that you can possibly get in the market or at any of the online bookings.",
    body: [
      "We take care of the planning so that your holiday is as relaxing as you have always wanted it to be. Contact us for any destination and we will do the rest for you.",
      "A package tour, package vacation, or package holiday comprises transport and accommodation advertised and sold together by a vendor.",
    ],
    formTitle: "Fill Up Form To Book..",
    formFields: [
      { name: "destination", placeholder: "Destination", type: "text", required: true },
      { name: "date", placeholder: "Travel Date", type: "date", required: true },
      {
        name: "people",
        placeholder: "No. Of People",
        type: "select",
        options: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10+"],
      },
      ...person,
      message,
    ],
  },
];
