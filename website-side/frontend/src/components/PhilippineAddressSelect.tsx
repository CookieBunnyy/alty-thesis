import { useEffect, useState } from "react"

type Place = { code: string; name: string }

const API = "https://psgc.gitlab.io/api"

export function PhilippineAddressSelect({ value, onChange, className = "" }: {
  value: string
  onChange: (address: string) => void
  className?: string
}) {
  const [provinces, setProvinces] = useState<Place[]>([])
  const [municipalities, setMunicipalities] = useState<Place[]>([])
  const [barangays, setBarangays] = useState<Place[]>([])
  const [province, setProvince] = useState("")
  const [municipality, setMunicipality] = useState("")
  const [barangay, setBarangay] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError("")
    fetch(`${API}/provinces/`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Address service returned ${response.status}.`)
        return response.json() as Promise<Place[]>
      })
      .then((items) => setProvinces(items.sort((a, b) => a.name.localeCompare(b.name))))
      .catch((loadError: unknown) => {
        if (!controller.signal.aborted) setError(loadError instanceof Error ? loadError.message : "Unable to load provinces.")
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [retry])

  useEffect(() => {
    if (!province) {
      setMunicipalities([])
      setMunicipality("")
      setBarangays([])
      setBarangay("")
      return
    }
    const controller = new AbortController()
    setLoading(true)
    setError("")
    fetch(`${API}/provinces/${encodeURIComponent(province)}/cities-municipalities/`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Address service returned ${response.status}.`)
        return response.json() as Promise<Place[]>
      })
      .then((items) => setMunicipalities(items.sort((a, b) => a.name.localeCompare(b.name))))
      .catch((loadError: unknown) => {
        if (!controller.signal.aborted) setError(loadError instanceof Error ? loadError.message : "Unable to load municipalities.")
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [province])

  useEffect(() => {
    if (!municipality) {
      setBarangays([])
      setBarangay("")
      return
    }
    const controller = new AbortController()
    setLoading(true)
    setError("")
    fetch(`${API}/cities-municipalities/${encodeURIComponent(municipality)}/barangays/`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Address service returned ${response.status}.`)
        return response.json() as Promise<Place[]>
      })
      .then((items) => setBarangays(items.sort((a, b) => a.name.localeCompare(b.name))))
      .catch((loadError: unknown) => {
        if (!controller.signal.aborted) setError(loadError instanceof Error ? loadError.message : "Unable to load barangays.")
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [municipality])

  const field = `mt-1 block w-full rounded-xl border border-ab-border bg-ab-input px-3 py-2 text-sm focus:border-ab-accent focus:outline-none ${className}`
  const select = (label: string, selected: string, options: Place[], change: (code: string) => void, disabled: boolean) => (
    <label className="block text-sm font-medium">
      {label}
      <select className={field} value={selected} disabled={disabled} onChange={(event) => change(event.target.value)}>
        <option value="">{loading ? "Loading…" : `Select ${label.toLowerCase()}`}</option>
        {options.map((place) => <option key={place.code} value={place.code}>{place.name}</option>)}
      </select>
    </label>
  )

  return (
    <div className="space-y-2">
      {select("Province", province, provinces, (code) => {
        setProvince(code); setMunicipality(""); setBarangay(""); onChange("")
      }, loading && provinces.length === 0)}
      {select("City / municipality", municipality, municipalities, (code) => {
        setMunicipality(code); setBarangay("")
        const selectedProvince = provinces.find((item) => item.code === province)?.name
        const selectedMunicipality = municipalities.find((item) => item.code === code)?.name
        onChange([selectedMunicipality, selectedProvince, "Philippines"].filter(Boolean).join(", "))
      }, !province || loading)}
      {select("Barangay", barangay, barangays, (code) => {
        setBarangay(code)
        const selectedBarangay = barangays.find((item) => item.code === code)?.name
        const selectedMunicipality = municipalities.find((item) => item.code === municipality)?.name
        const selectedProvince = provinces.find((item) => item.code === province)?.name
        onChange([selectedBarangay, selectedMunicipality, selectedProvince, "Philippines"].filter(Boolean).join(", "))
      }, !municipality || loading)}
      {value && !province && <p className="text-xs text-ab-faint">Current address: {value}. Select a new address above to replace it.</p>}
      {error && (
        <p role="alert" className="text-xs text-ab-danger">
          {error}{" "}
          <button type="button" className="font-semibold underline" onClick={() => setRetry((count) => count + 1)}>Retry</button>
        </p>
      )}
    </div>
  )
}
