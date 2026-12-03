// Listing details: RFO or pre-selling, financing, reservation fee and terms.

export type SalesTerms = { property_status: string; financing_options: string[]; reservation_fee: string; equity_terms_months: string }
type Source = { property_status?: string | null; financing_options?: string[] | null; reservation_fee?: number | string | null; equity_terms_months?: number | null }

export const PROPERTY_STATUS: Record<string, string> = { RFO: "RFO (ready for occupancy)", PRE_SELLING: "Pre-selling" }
export const FINANCING: Record<string, string> = { BANK: "Bank", PAGIBIG: "Pag-IBIG", IN_HOUSE: "In-house", SSS: "SSS", CASH: "Cash" }

export const termsFrom = (listing?: Source | null): SalesTerms => ({
  property_status: listing?.property_status ?? "",
  financing_options: listing?.financing_options ?? [],
  reservation_fee: listing?.reservation_fee == null ? "" : String(Number(listing.reservation_fee)),
  equity_terms_months: listing?.equity_terms_months == null ? "" : String(listing.equity_terms_months),
})

/** Request fields; null when empty. Returns an error message instead when invalid. */
export function termsBody(terms: SalesTerms): Record<string, unknown> | string {
  const fee = terms.reservation_fee.trim() === "" ? null : Number(terms.reservation_fee.replace(/,/g, ""))
  const months = terms.equity_terms_months.trim() === "" ? null : Number(terms.equity_terms_months)
  if (fee !== null && (!Number.isFinite(fee) || fee < 0)) return "The reservation fee must be zero or more."
  if (months !== null && (!Number.isInteger(months) || months < 1 || months > 120)) return "Equity terms must be 1 to 120 months."
  return { property_status: terms.property_status || null, financing_options: terms.financing_options, reservation_fee: fee, equity_terms_months: months }
}

