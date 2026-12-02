// Phone numbers for tel: / sms: links.

/** "0917-321-8844" -> "+639173218844" (Philippine numbers); others keep their digits. */
export function telNumber(phone: string): string {
  const plus = phone.trim().startsWith("+")
  const digits = phone.replace(/\D/g, "")
  if (plus) return `+${digits}`
  if (digits.length === 11 && digits.startsWith("09")) return `+63${digits.slice(1)}`
  if (digits.length === 12 && digits.startsWith("639")) return `+${digits}`
  if (digits.length === 10 && digits.startsWith("9")) return `+63${digits}`
  return digits
}

/** Strip a Philippine country code or local leading zero for the editable national number. */
export function nationalMobileNumber(value: string) {
  const digits = value.replace(/\D/g, "")
  if (digits.startsWith("63")) return digits.slice(2).replace(/^0/, "").slice(0, 10)
  return digits.replace(/^0/, "").slice(0, 10)
}

export function isPhilippineMobileNumber(value: string) {
  return /^9\d{9}$/.test(nationalMobileNumber(value))
}

export function internationalMobileNumber(value: string) {
  const national = nationalMobileNumber(value)
  return isPhilippineMobileNumber(national) ? `+63${national}` : ""
}
