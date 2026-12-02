import { useState } from "react"
import { isPhilippineMobileNumber, nationalMobileNumber } from "@/lib/phone"

export function PhilippinePhoneInput({ value, onChange, required = false, className = "" }: {
  value: string
  onChange: (value: string) => void
  required?: boolean
  className?: string
}) {
  const [focused, setFocused] = useState(false)
  const national = nationalMobileNumber(value)
  const field = `mt-1 block w-full rounded-r-xl border border-ab-border bg-ab-input px-3 py-2.5 text-sm text-ab-text placeholder:text-ab-faint focus:border-ab-accent focus:outline-none ${className}`
  return (
    <div>
      <div className="mt-1 flex">
        <span className="inline-flex items-center rounded-l-xl border border-r-0 border-ab-border bg-ab-card-2 px-3 text-sm font-semibold text-ab-muted">+63</span>
        <input type="tel" inputMode="numeric" autoComplete="tel-national" required={required}
          value={national} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          onChange={(event) => onChange(nationalMobileNumber(event.target.value))}
          className={field} placeholder="917 123 4567" />
      </div>
      <p className="mt-1 text-xs text-ab-faint">Enter 10 digits after +63 (11 digits in local format).</p>
      {focused && national && !isPhilippineMobileNumber(national) && <p className="text-xs text-ab-danger">Enter a valid Philippine mobile number.</p>}
    </div>
  )
}
