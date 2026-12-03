import { API_URL } from "@/config"
import type { Property } from "@/types"

// Public discovery only includes listings that can still be purchased.
export const PUBLIC_PROPERTIES_URL = `${API_URL}/api/v1/public/properties?status=AVAILABLE`

export const isAvailable = (property: Property) => String(property.status ?? "AVAILABLE").toUpperCase() === "AVAILABLE"

const ORDER: Record<string, number> = { AVAILABLE: 0, RESERVED: 1, SOLD: 2 }

/** 0 available, 1 reserved, 2 sold. */
export const availabilityRank = (property: Property) => ORDER[String(property.status ?? "AVAILABLE").toUpperCase()] ?? 3

/** Available listings first, then reserved, then sold (stable within each). */
export function sortByAvailability(properties: Property[]): Property[] {
  return [...properties].sort((a, b) => availabilityRank(a) - availabilityRank(b))
}
