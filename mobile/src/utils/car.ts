import { Car, CarType } from "../types";

// HP-matched racing: two cars are a fair match when their horsepower is
// within this much of each other (relative to the stronger car).
export const HP_MATCH_TOLERANCE = 0.2;

export function isHpMatch(mine: Car | null | undefined, theirs: Car | null | undefined): boolean {
  if (!mine || !theirs) return false;
  const hi = Math.max(mine.hp, theirs.hp);
  return hi > 0 && Math.abs(mine.hp - theirs.hp) / hi <= HP_MATCH_TOLERANCE;
}

export const CAR_TYPES: { key: CarType; label: string }[] = [
  { key: "car", label: "CAR" },
  { key: "sports", label: "SPORTS" },
  { key: "suv", label: "SUV" },
  { key: "truck", label: "TRUCK" },
  { key: "van", label: "VAN" },
  { key: "motorcycle", label: "BIKE" },
  { key: "electric", label: "EV" },
];

export function carTypeLabel(type: CarType | undefined) {
  return CAR_TYPES.find((t) => t.key === type)?.label ?? "";
}

// "2020 Ford Mustang GT -- 450 HP", or just "450 HP".
export function carLabel(car: Car | null | undefined): string {
  if (!car) return "";
  const name = [car.year ? String(car.year) : "", car.make, car.model].filter(Boolean).join(" ").trim();
  return name ? `${name} -- ${car.hp} HP` : `${car.hp} HP`;
}

export function hpLabel(car: Car | null | undefined): string {
  return car ? `${car.hp} HP` : "";
}
