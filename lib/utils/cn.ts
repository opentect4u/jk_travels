type ClassValue = string | false | null | undefined;

/** Tiny className joiner (keeps us free of a clsx dependency). */
export function cn(...values: ClassValue[]): string {
  return values.filter(Boolean).join(" ");
}
