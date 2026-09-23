/** The directory's categories (owner, 23 Sep 2026). Mirrors
 *  apps/agent/src/listing-draft.ts's LISTING_CATEGORIES, which is what the
 *  save is checked against - the two Workers share no module. */
export const LISTING_CATEGORIES = [
  "Customer support",
  "Sales",
  "Marketing",
  "Engineering",
  "Data and analytics",
  "Finance",
  "Legal",
  "HR and recruiting",
  "Operations",
  "Research",
  "Writing",
  "Productivity",
  "Education",
  "Health",
  "Real estate",
  "E-commerce",
  "Other",
] as const;

/** The list's spelling of a stored category, or "" when it is not on it. */
export function listedCategory(value: string | null | undefined): string {
  const v = (value ?? "").trim().toLowerCase();
  return LISTING_CATEGORIES.find((c) => c.toLowerCase() === v) ?? "";
}
