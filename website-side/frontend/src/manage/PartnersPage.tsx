import { useCallback, useMemo, useState, type FormEvent } from "react"
import { Building2, ExternalLink, LoaderCircle, Mail, Pencil, Phone, Plus, RefreshCw, Trash2, X } from "lucide-react"
import { Link } from "@/components/Link"
import { categoryLabel } from "@/lib/categories"
import { PhilippineAddressSelect } from "@/components/PhilippineAddressSelect"
import { PhilippinePhoneInput } from "@/components/PhilippinePhoneInput"
import { internationalMobileNumber, isPhilippineMobileNumber } from "@/lib/phone"
import { contains, date, dateTime, isManagement, peso, pesoShort, text } from "./format"
import { Badge, Button, Confirm, DataTable, Drawer, Facts, LoadState, PageHeader, SearchBox, Section, Select, Tiles, type Column } from "./ui"
import { useStaffAuth } from "./staffContext"
import { useToast } from "./toastContext"
import { useApiData, useOpenRecord } from "./useApiData"
import { t } from "./i18n"
import { callLabels } from "./callLabels"
import { CallButton } from "@/components/CallButton"
import { useBlobUrl } from "./useBlobUrl"
import { photoBody } from "./photoBody"
import { PhotoControls } from "./avatars"

export type Partner = {
  id: number; name: string; partner_type: string | null; status: string
  contact_person: string | null; email: string | null; phone_number: string | null; website: string | null; address: string | null; notes: string | null
  created_at: string; updated_at: string; logo_version?: number | null
  listings: number; available_listings: number; transactions: number; completed_sales: number; sales_value: number
  accreditation_status: string; accreditation_reference: string | null; accreditation_valid_from: string | null
  accreditation_valid_until: string | null; accreditation_notes: string | null
  accreditation_verified_by: string | null; accreditation_verified_at: string | null
  accreditation: { valid: boolean; status: string; reason: string | null; expiring_soon?: boolean }
  accreditation_scope: string; accreditation_region: string | null; accreditation_projects: string[]
}
type PartnerDetail = Partner & { listing_rows: { listing_id: number; title: string | null; category: string | null; status: string; price_total: number | null; village_name: string | null }[] }

const TYPES: Record<string, string> = { DEVELOPER: "Developer", BROKERAGE: "Brokerage", BANK: "Bank / Financing", CONTRACTOR: "Contractor", OTHER: "Other partner" }
const typeLabel = (code: string | null) => t(code ? TYPES[code] ?? code : "Type not set")
const ACCREDITATION: Record<string, string> = { NONE: "Not recorded", PENDING: "Pending", VERIFIED: "Verified", EXPIRED: "Expired", REVOKED: "Revoked" }

/** A developer's accreditation of Abellar Realty: only valid accreditation lets its listings be marketed. */
function AccreditationBadge({ partner }: { partner: Partner }) {
  if (partner.partner_type !== "DEVELOPER") return <span className="text-xs text-ab-faint">—</span>
  const status = partner.accreditation.valid ? "VERIFIED" : partner.accreditation.status
  const tone = partner.accreditation.valid ? "bg-ab-success/15 text-ab-success" : status === "PENDING" ? "bg-ab-warning/15 text-ab-warning" : "bg-ab-danger/10 text-ab-danger"
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone}`}>{t(ACCREDITATION[status] ?? status)}</span>
}

export function PartnersPage() {
  const { api, user } = useStaffAuth()
  const { id, open, close } = useOpenRecord()
  const canManage = isManagement(user?.role)
  const [search, setSearch] = useState("")
  const [type, setType] = useState("")
  const [status, setStatus] = useState("")
  const [editing, setEditing] = useState<Partner | "new" | null>(null)
  const load = useCallback(() => api<Partner[]>("/partners"), [api])
  const { data, error, loading, reload } = useApiData(load, "partners")
  const partners = useMemo(() => data ?? [], [data])
  const shown = partners.filter((p) => (!type || (type === "NONE" ? !p.partner_type : p.partner_type === type)) && (!status || p.status === status) &&
    contains([p.name, p.contact_person, p.email, p.phone_number, p.address, typeLabel(p.partner_type)], search))
  const selected = id ? partners.find((p) => String(p.id) === id) ?? null : null

  const columns: Column<Partner>[] = [
    {
      key: "name", label: "Partner", sort: (p) => p.name.toLowerCase(),
      render: (p) => (
        <span className="flex items-center gap-3">
          <PartnerThumb partner={p} />
          <span className="min-w-0">
            <span className="block truncate font-semibold">{p.name}</span>
            <span className="block truncate text-xs text-ab-faint">{typeLabel(p.partner_type)}{p.contact_person ? ` · ${p.contact_person}` : ""}</span>
          </span>
        </span>
      ),
    },
    { key: "contact", label: "Contact", sort: (p) => p.phone_number ?? p.email ?? "", render: (p) => text(p.phone_number ?? p.email), hideOnPhone: true },
    { key: "listings", label: "Listings", align: "right", sort: (p) => p.listings, render: (p) => (p.listings ? t("{n} ({a} available)", { n: p.listings, a: p.available_listings }) : "0") },
    { key: "sales", label: "Completed sales", align: "right", sort: (p) => p.completed_sales, render: (p) => p.completed_sales, hideOnPhone: true },
    { key: "value", label: "Sales value", align: "right", sort: (p) => p.sales_value, render: (p) => (p.sales_value ? pesoShort(p.sales_value) : "—") },
    { key: "accreditation", label: "Accreditation", sort: (p) => (p.accreditation.valid ? 2 : p.partner_type === "DEVELOPER" ? 1 : 0), render: (p) => <AccreditationBadge partner={p} /> },
    { key: "status", label: "Status", sort: (p) => p.status, render: (p) => <Badge value={p.status} /> },
  ]

  const unset = partners.filter((p) => !p.partner_type).length
  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader
        title="Developers and companies you work with"
        subtitle="Developers and partner companies Abellar Realty works with. Link a listing to its developer from the Properties page."
        actions={canManage && <Button variant="primary" onClick={() => setEditing("new")}><Plus className="h-4 w-4" /> {t("New partner")}</Button>}
      />
      {data && (
        <Tiles items={[
          { label: "Partners", value: partners.length, onClick: () => setStatus(""), active: !status },
          { label: "Active", value: partners.filter((p) => p.status === "ACTIVE").length, onClick: () => setStatus(status === "ACTIVE" ? "" : "ACTIVE"), active: status === "ACTIVE" },
          { label: "Developers", value: partners.filter((p) => p.partner_type === "DEVELOPER").length, onClick: () => setType(type === "DEVELOPER" ? "" : "DEVELOPER"), active: type === "DEVELOPER" },
          { label: "With listings", value: partners.filter((p) => p.listings > 0).length },
          { label: "Details missing", value: unset, detail: unset ? "Type not set yet" : "All typed", onClick: unset ? () => setType(type === "NONE" ? "" : "NONE") : undefined, active: type === "NONE" },
        ]} />
      )}
      <div className="flex flex-wrap gap-2 sm:flex-nowrap">
        <div className="w-full sm:w-auto sm:flex-1"><SearchBox value={search} onChange={setSearch} placeholder="Search name, contact, phone or address" /></div>
        <Select label="Type" value={type} onChange={setType} options={[{ value: "", label: "All types" }, ...Object.entries(TYPES).map(([value, label]) => ({ value, label })), { value: "NONE", label: "Type not set" }]} />
        <Select label="Status" value={status} onChange={setStatus} options={[{ value: "", label: "Any status" }, { value: "ACTIVE", label: "Active" }, { value: "INACTIVE", label: "Inactive" }]} />
      </div>
      <LoadState loading={loading && !data} error={error} onRetry={reload} />
      {data && (
        <>
          <DataTable count={t("{n} of {total} partners", { n: shown.length, total: partners.length })} exportTitle="Partners / Developers" rows={shown} columns={columns} rowKey={(p) => String(p.id)} onOpen={(p) => open(String(p.id))} empty="No partners match these filters." initialSort={{ key: "name", dir: "asc" }} />
        </>
      )}
      {selected && <PartnerDrawer partner={selected} canManage={canManage} onClose={close} onEdit={() => setEditing(selected)} onDeleted={() => { close(); void reload() }} onChanged={() => void reload()} />}
      {editing && (
        <PartnerForm partner={editing === "new" ? null : editing} onClose={() => setEditing(null)}
          onSaved={(p) => { setEditing(null); void reload().then(() => open(String(p.id))) }} />
      )}
    </div>
  )
}

/** A small logo for the list (the building icon when there's none). */
function PartnerThumb({ partner }: { partner: Partner }) {
  const { url } = useBlobUrl(partner.logo_version ? `/partners/${partner.id}/logo?v=${partner.logo_version}` : null)
  return url
    ? <span className="flex h-9 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-ab-border bg-white p-0.5"><img src={url} alt="" className="max-h-full max-w-full object-contain" /></span>
    : <span className="flex h-9 w-14 shrink-0 items-center justify-center rounded-lg bg-ab-accent-soft text-ab-accent"><Building2 className="h-4 w-4" /></span>
}

/** The partner's logo (shown on the public home page), with upload controls for management. */
function PartnerLogo({ partner, canManage, onChanged }: { partner: Partner; canManage: boolean; onChanged: () => void }) {
  const { api } = useStaffAuth()
  const toast = useToast()
  const [version, setVersion] = useState(partner.logo_version ?? null)
  const { url } = useBlobUrl(version ? `/partners/${partner.id}/logo?v=${version}` : null)
  const change = async (request: Promise<Partner>, done: string) => {
    try {
      const saved = await request
      setVersion(saved.logo_version ?? null)
      toast(done)
      onChanged()
    } catch (logoError) {
      toast(t((logoError as Error).message), "error")
    }
  }
  return (
    <section className="rounded-2xl border border-ab-border bg-ab-card p-4">
      <p className="text-xs font-bold uppercase tracking-wide text-ab-faint">{t("Logo on the website")}</p>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <div className="flex h-16 w-40 items-center justify-center rounded-xl bg-ab-card-2 p-2">
          {version && url
            ? <img src={url} alt={t("{name} logo", { name: partner.name })} className="max-h-full max-w-full object-contain" />
            : <span className="text-center text-xs text-ab-faint">{t("No logo: the name is shown instead")}</span>}
        </div>
        {canManage && (
          <PhotoControls kind="logo" hasPhoto={Boolean(version)}
            onUpload={(file) => change(api<Partner>(`/partners/${partner.id}/logo`, { method: "PUT", body: photoBody(file) }), t("Logo updated."))}
            onRemove={() => change(api<Partner>(`/partners/${partner.id}/logo`, { method: "DELETE" }), t("Logo removed."))} />
        )}
      </div>
      <p className="mt-2 text-xs text-ab-faint">{t("Active partners appear on the home page's partners strip. PNG with a transparent background works best.")}</p>
    </section>
  )
}

function PartnerDrawer({ partner, canManage, onClose, onEdit, onDeleted, onChanged }: { partner: Partner; canManage: boolean; onClose: () => void; onEdit: () => void; onDeleted: () => void; onChanged: () => void }) {
  const { api } = useStaffAuth()
  const toast = useToast()
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const loadDetail = useCallback(() => api<PartnerDetail>(`/partners/${partner.id}`), [api, partner.id])
  const detail = useApiData(loadDetail)
  const renew = async () => {
    setBusy(true)
    try {
      const saved = await api<Partner>(`/partners/${partner.id}/accreditation/renew`, { method: "POST" })
      toast(t("Accreditation renewed until {date}.", { date: date(saved.accreditation_valid_until) }))
      onChanged()
    } catch (renewError) {
      toast(t((renewError as Error).message), "error")
    } finally {
      setBusy(false)
    }
  }
  const remove = async () => {
    setBusy(true)
    try {
      await api(`/partners/${partner.id}`, { method: "DELETE" })
      toast(t("Deleted {name}.", { name: partner.name }))
      onDeleted()
    } catch (deleteError) {
      toast((deleteError as Error).message, "error")
      setBusy(false)
      setConfirm(false)
    }
  }
  return (
    <Drawer
      title={partner.name}
      subtitle={<span className="flex items-center gap-2"><Badge value={partner.status} /> {typeLabel(partner.partner_type)}</span>}
      onClose={onClose}
      footer={canManage && (
        <>
          <Button variant="danger" onClick={() => setConfirm(true)}><Trash2 className="h-4 w-4" /> {t("Delete")}</Button>
          <Button variant="primary" onClick={onEdit}><Pencil className="h-4 w-4" /> {t("Edit")}</Button>
        </>
      )}
    >
      <PartnerLogo partner={partner} canManage={canManage} onChanged={onChanged} />
      <div className="mt-4 flex flex-wrap gap-2 text-sm">
        {partner.phone_number && <CallButton phone={partner.phone_number} name={partner.name} labels={callLabels()} className="inline-flex items-center gap-1.5 rounded-full border border-ab-border bg-ab-card px-3 py-1 hover:border-ab-accent"><Phone className="h-3.5 w-3.5 text-ab-accent" />{partner.phone_number}</CallButton>}
        {partner.email && <a href={`mailto:${partner.email}`} className="inline-flex items-center gap-1.5 rounded-full border border-ab-border bg-ab-card px-3 py-1 hover:border-ab-accent"><Mail className="h-3.5 w-3.5 text-ab-accent" />{partner.email}</a>}
        {partner.website && <a href={partner.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full border border-ab-border bg-ab-card px-3 py-1 hover:border-ab-accent"><ExternalLink className="h-3.5 w-3.5 text-ab-accent" />{t("Website")}</a>}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {([["Listings", partner.listings], ["Available", partner.available_listings], ["Completed sales", partner.completed_sales], ["Sales value", partner.sales_value ? peso(partner.sales_value) : "—"]] as const).map(([label, value]) => (
          <div key={label} className="rounded-xl border border-ab-border bg-ab-card p-3"><p className="text-[11px] text-ab-faint">{t(label)}</p><p className="mt-0.5 font-bold tabular-nums">{value}</p></div>
        ))}
      </div>
      {partner.partner_type === "DEVELOPER" && (
        <Section title="Accreditation of Abellar Realty">
          <p className="mb-2 text-xs text-ab-muted">{t("The developer's accreditation lets Abellar Realty market its properties. Listings can only be approved for marketing while it is verified, not expired and covers the listing's project. It usually lasts a year and is renewed yearly.")}</p>
          <Facts items={[
            ["Status", <AccreditationBadge partner={partner} />],
            ["Covers", partner.accreditation_scope === "SPECIFIC_PROJECTS" ? `${t("Only these projects / clusters")}: ${partner.accreditation_projects.join(", ") || "—"}`
              : partner.accreditation_scope === "REGIONAL" ? `${t("Projects in a region")}: ${partner.accreditation_region ?? "—"}` : t("All of the developer's projects (nationwide)")],
            ["Reference", partner.accreditation_reference],
            ["Valid from", partner.accreditation_valid_from ? date(partner.accreditation_valid_from) : null],
            ["Valid until", partner.accreditation_valid_until ? date(partner.accreditation_valid_until) : null],
            ["Verified by", partner.accreditation_verified_by ? `${partner.accreditation_verified_by} · ${dateTime(partner.accreditation_verified_at)}` : null],
            ["Notes", partner.accreditation_notes],
          ]} />
          {!partner.accreditation.valid && partner.accreditation.reason && <p className="mt-2 text-xs text-ab-warning">{partner.accreditation.reason}</p>}
          {partner.accreditation.valid && partner.accreditation.expiring_soon && <p className="mt-2 text-xs text-ab-warning">{t("The accreditation ends within 30 days: renew it once the developer confirms.")}</p>}
          {canManage && (partner.accreditation_status === "VERIFIED" || partner.accreditation_status === "EXPIRED") && (
            <div className="mt-3"><Button disabled={busy} onClick={() => void renew()}><RefreshCw className="h-4 w-4" /> {t("Renew for another year")}</Button></div>
          )}
        </Section>
      )}
      <Section title="Details">
        <Facts items={[
          ["Type", partner.partner_type ? typeLabel(partner.partner_type) : null],
          ["Contact person", partner.contact_person],
          ["Phone", partner.phone_number],
          ["Email", partner.email],
          ["Website", partner.website],
          ["Address", partner.address],
          ["Notes", partner.notes],
          ["Last updated", dateTime(partner.updated_at)],
        ]} />
      </Section>
      <Section title="Listings by this partner">
        <LoadState loading={detail.loading} error={detail.error} onRetry={detail.reload} />
        {detail.data && (detail.data.listing_rows.length === 0 ? (
          <p className="text-sm italic text-ab-faint">{t("No listings linked yet. Open a property and choose this partner as its developer.")}</p>
        ) : (
          <ul className="space-y-2">
            {detail.data.listing_rows.map((l) => (
              <li key={l.listing_id} className="flex items-center justify-between gap-2 rounded-xl border border-ab-border p-3 text-sm">
                <span className="min-w-0">
                  <Link to={`/manage/properties?id=${l.listing_id}`} className="block truncate font-semibold hover:underline">{l.title ?? `#${l.listing_id}`}</Link>
                  <span className="text-xs text-ab-faint">{t(categoryLabel(l.category))} · {text(l.village_name)} · {peso(l.price_total)}</span>
                </span>
                <Badge value={l.status} />
              </li>
            ))}
          </ul>
        ))}
      </Section>
      {confirm && (
        <Confirm typeToConfirm="Delete" title="Delete partner?" confirmLabel="Delete" busy={busy} onConfirm={remove} onCancel={() => setConfirm(false)}
          message={t("Delete {name}? Partners linked to listings can't be deleted — mark them Inactive instead.", { name: partner.name })} />
      )}
    </Drawer>
  )
}

const field = "mt-1 block w-full rounded-xl border border-ab-border bg-ab-input px-3 py-2 text-sm focus:border-ab-accent focus:outline-none"

function PartnerForm({ partner, onClose, onSaved }: { partner: Partner | null; onClose: () => void; onSaved: (p: Partner) => void }) {
  const { api } = useStaffAuth()
  const toast = useToast()
  const [form, setForm] = useState({
    name: partner?.name ?? "", partner_type: partner?.partner_type ?? "", status: partner?.status ?? "ACTIVE",
    contact_person: partner?.contact_person ?? "", phone_number: partner?.phone_number ?? "", email: partner?.email ?? "",
    website: partner?.website ?? "", address: partner?.address ?? "", notes: partner?.notes ?? "",
    accreditation_status: partner?.accreditation_status ?? "NONE", accreditation_reference: partner?.accreditation_reference ?? "",
    accreditation_valid_from: partner?.accreditation_valid_from ?? "", accreditation_valid_until: partner?.accreditation_valid_until ?? "",
    accreditation_notes: partner?.accreditation_notes ?? "",
    accreditation_scope: partner?.accreditation_scope ?? "ALL_PROJECTS", accreditation_region: partner?.accreditation_region ?? "",
    accreditation_projects: (partner?.accreditation_projects ?? []).join("\n"),
  })
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!form.name.trim()) return setError(t("Enter the partner's name."))
    if (form.phone_number.trim() && !isPhilippineMobileNumber(form.phone_number)) return setError(t("Enter a valid Philippine mobile number."))
    setBusy(true)
    setError("")
    try {
      const body = JSON.stringify({ ...form, partner_type: form.partner_type || null,
        phone_number: form.phone_number.trim() ? internationalMobileNumber(form.phone_number) : null,
        accreditation_valid_from: form.accreditation_valid_from || null, accreditation_valid_until: form.accreditation_valid_until || null,
        accreditation_projects: form.accreditation_scope === "SPECIFIC_PROJECTS" ? form.accreditation_projects.split(/[\n,]/).map((x) => x.trim()).filter(Boolean) : [],
        accreditation_region: form.accreditation_scope === "REGIONAL" ? form.accreditation_region.trim() || null : null })
      const saved = partner
        ? await api<Partner>(`/partners/${partner.id}`, { method: "PUT", body })
        : await api<Partner>("/partners", { method: "POST", body })
      toast(t(partner ? "Saved {name}." : "Added {name}.", { name: saved.name }))
      onSaved(saved)
    } catch (saveError) {
      setError((saveError as Error).message)
      setBusy(false)
    }
  }
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={partner ? t("Edit partner") : t("New partner")}>
      <button type="button" aria-label={t("Cancel")} className="absolute inset-0 bg-black/55" onClick={onClose} />
      <form onSubmit={submit} noValidate className="ab-pop relative flex max-h-[94dvh] w-full max-w-2xl flex-col rounded-t-2xl border border-ab-border bg-ab-card shadow-2xl sm:rounded-2xl">
        <header className="flex items-center justify-between border-b border-ab-border px-5 py-4">
          <h2 className="text-lg font-bold">{partner ? t("Edit {name}", { name: partner.name }) : t("New partner")}</h2>
          <button type="button" onClick={onClose} aria-label={t("Close")} className="rounded-lg p-2 text-ab-muted hover:bg-ab-hover"><X className="h-4 w-4" /></button>
        </header>
        <div className="grid gap-3 overflow-y-auto p-5 sm:grid-cols-2">
          <label className="text-sm font-medium sm:col-span-2">{t("Name *")}<input className={field} value={form.name} onChange={set("name")} /></label>
          <label className="text-sm font-medium">{t("Type")}
            <select className={field} value={form.partner_type} onChange={set("partner_type")}>
              <option value="">{t("Not set")}</option>
              {Object.entries(TYPES).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium">{t("Status")}
            <select className={field} value={form.status} onChange={set("status")}><option value="ACTIVE">{t("Active")}</option><option value="INACTIVE">{t("Inactive")}</option></select>
          </label>
          <label className="text-sm font-medium">{t("Contact person")}<input className={field} value={form.contact_person} onChange={set("contact_person")} /></label>
          <label className="text-sm font-medium">{t("Phone")}<PhilippinePhoneInput value={form.phone_number} onChange={(phone_number) => setForm((current) => ({ ...current, phone_number }))} /></label>
          <label className="text-sm font-medium">{t("Email")}<input className={field} type="email" value={form.email} onChange={set("email")} /></label>
          <label className="text-sm font-medium">{t("Website")}<input className={field} value={form.website} onChange={set("website")} placeholder="https://" /></label>
          <div className="text-sm font-medium sm:col-span-2">{t("Address")}<PhilippineAddressSelect value={form.address} onChange={(address) => setForm((current) => ({ ...current, address }))} /></div>
          <label className="text-sm font-medium sm:col-span-2">{t("Notes")}<textarea className={`${field} min-h-20`} value={form.notes} onChange={set("notes")} /></label>
          {form.partner_type === "DEVELOPER" && (
            <fieldset className="grid gap-3 rounded-xl border border-ab-border p-3 sm:col-span-2 sm:grid-cols-2">
              <legend className="px-1 text-sm font-semibold">{t("Accreditation of Abellar Realty")}</legend>
              <label className="text-sm font-medium">{t("Status")}
                <select className={field} value={form.accreditation_status} onChange={set("accreditation_status")}>
                  {Object.entries(ACCREDITATION).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium">{t("Reference")}<input className={field} value={form.accreditation_reference} onChange={set("accreditation_reference")} placeholder={t("e.g. accreditation certificate no.")} /></label>
              <label className="text-sm font-medium">{t("Valid from")}<input type="date" className={field} value={form.accreditation_valid_from} onChange={set("accreditation_valid_from")} /></label>
              <label className="text-sm font-medium">{t("Valid until")}<input type="date" className={field} value={form.accreditation_valid_until} onChange={set("accreditation_valid_until")} />
                <span className="mt-1 block text-xs font-normal text-ab-faint">{t("Leave empty for one year from the start date.")}</span>
              </label>
              <label className="text-sm font-medium sm:col-span-2">{t("What it covers")}
                <select className={field} value={form.accreditation_scope} onChange={set("accreditation_scope")}>
                  <option value="ALL_PROJECTS">{t("All of the developer's projects (nationwide)")}</option>
                  <option value="REGIONAL">{t("Projects in a region")}</option>
                  <option value="SPECIFIC_PROJECTS">{t("Only specific projects / clusters")}</option>
                </select>
              </label>
              {form.accreditation_scope === "REGIONAL" && <label className="text-sm font-medium sm:col-span-2">{t("Region")}<input className={field} value={form.accreditation_region} onChange={set("accreditation_region")} placeholder={t("e.g. CALABARZON")} /></label>}
              {form.accreditation_scope === "SPECIFIC_PROJECTS" && (
                <label className="text-sm font-medium sm:col-span-2">{t("Projects / clusters covered (one per line)")}
                  <textarea className={`${field} min-h-20`} value={form.accreditation_projects} onChange={set("accreditation_projects")} placeholder={"Lumina Imus\nBella Vista"} />
                  <span className="mt-1 block text-xs font-normal text-ab-faint">{t("A listing's project name must match one of these to be approved for marketing.")}</span>
                </label>
              )}
              <label className="text-sm font-medium sm:col-span-2">{t("Accreditation notes")}<textarea className={`${field} min-h-16`} value={form.accreditation_notes} onChange={set("accreditation_notes")} /></label>
            </fieldset>
          )}
        </div>
        {error && <p role="alert" className="mx-5 mb-2 rounded-lg border border-ab-danger/40 bg-ab-danger/10 px-3 py-2 text-sm text-ab-danger">{error}</p>}
        <footer className="flex justify-end gap-2 border-t border-ab-border px-5 py-3">
          <Button onClick={onClose} disabled={busy}>{t("Cancel")}</Button>
          <Button type="submit" variant="primary" disabled={busy}>{busy && <LoaderCircle className="h-4 w-4 animate-spin" />} {partner ? t("Save") : t("Add partner")}</Button>
        </footer>
      </form>
    </div>
  )
}
