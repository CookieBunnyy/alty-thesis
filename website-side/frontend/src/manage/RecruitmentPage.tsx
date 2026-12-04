import { useCallback, useMemo, useState, type FormEvent } from "react"
import { ArrowRight, BadgeCheck, LoaderCircle, Mail, Pencil, Phone, Plus, Trash2, UserPlus, X } from "lucide-react"
import { Link } from "@/components/Link"
import { contains, date, dateTime, isManagement, statusLabel, text } from "./format"
import { Badge, Button, Confirm, DataTable, Drawer, Facts, LoadState, PageHeader, SearchBox, Section, Select, Tiles, type Column } from "./ui"
import { PeriodFilter, TeamFilter } from "./filters"
import { inPeriod, inTeam, periodLabel, thisYear, type Period } from "./period"
import { useStaffAuth } from "./staffContext"
import { useToast } from "./toastContext"
import { useApiData, useOpenRecord } from "./useApiData"
import { t } from "./i18n"
import { useBranchOptions, useSellerOptions } from "./branches"
import { PasswordInput } from "@/components/PasswordInput"
import { PhilippinePhoneInput } from "@/components/PhilippinePhoneInput"
import { internationalMobileNumber, isPhilippineMobileNumber } from "@/lib/phone"
import { FormFilePicker, RecruitmentForms } from "./recruitmentForms"
import { compressRecruitmentImage, uploadForms, type ApplicantFormFile } from "./recruitmentFormsApi"

type Applicant = {
  id: number; full_name: string; email: string | null; phone_number: string | null; address: string | null
  birthday: string | null; place_of_birth: string | null; civil_status: string | null
  nationality: string | null; religion: string | null; spouse_name: string | null; mother_name: string | null
  father_name: string | null; elementary: string | null; high_school: string | null; college: string | null
  will_work_full_time: boolean | null; has_real_estate_experience: boolean | null
  work_experience: string | null; references_info: string | null; printed_name: string | null; signed_on: string | null
  recruiter_agent_id: string | null; recruiter_name: string | null; unit_name: string | null
  branch_id: number | null; branch_name: string | null
  status: string
  history: { status: string; at: string; by: string; note: string | null }[]
  agent_id: string | null; created_by: string | null; created_at: string; updated_at: string
  forms: ApplicantFormFile[]
}
type Summary = {
  by_status: Record<string, number>; total: number; open: number; acceptance_rate: number | null
  stages: string[]; closed: string[]; sources: string[]; designations: string[]
}

const NEXT: Record<string, string> = { APPLIED: "SCREENING", SCREENING: "INTERVIEW", INTERVIEW: "APPROVED" }
const STEP_HELP: Record<string, string> = {
  APPLIED: "Check the completed application form and supporting documents, then move to screening.",
  SCREENING: "Review the application and supporting documents, then schedule an interview.",
  INTERVIEW: "After the interview, approve or reject the applicant.",
  APPROVED: "Onboard to create the agent record and assign a branch.",
}

/** Agent recruitment: applicants from application to onboarding (management roles). */
export function RecruitmentPage() {
  const { api, user } = useStaffAuth()
  const manage = isManagement(user?.role)
  const { id, open, close } = useOpenRecord()
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState("")
  const [period, setPeriod] = useState<Period>(thisYear)
  const [team, setTeam] = useState("")
  const teams = useBranchOptions()
  const [editing, setEditing] = useState<Applicant | "new" | null>(null)
  const load = useCallback(() => Promise.all([api<Applicant[]>("/recruitment/applicants"), api<Summary>("/recruitment/summary")]), [api])
  const { data, error, loading, reload } = useApiData(load, "recruitment")
  const [applicants, summary] = data ?? [null, null]
  const rows = useMemo(() => applicants ?? [], [applicants])
  const shown = rows.filter((a) => inPeriod(a.created_at, period) && inTeam(a.branch_id, team) && (!status || (status === "OPEN" ? NEXT[a.status] || a.status === "APPROVED" : a.status === status)) &&
    contains([a.full_name, a.email, a.phone_number, a.unit_name, a.branch_name, a.recruiter_name], search))
  const selected = id ? rows.find((a) => String(a.id) === id) ?? null : null

  const columns: Column<Applicant>[] = [
    {
      key: "name", label: "Applicant", sort: (a) => a.full_name.toLowerCase(),
      render: (a) => (
        <span className="min-w-0">
          <span className="block truncate font-semibold">{a.full_name}</span>
          <span className="block truncate text-xs text-ab-faint">{text(a.phone_number ?? a.email)}</span>
        </span>
      ),
    },
    { key: "recruiter", label: "Recruiter", sort: (a) => a.recruiter_name ?? "", render: (a) => text(a.recruiter_name), hideOnPhone: true },
    { key: "form", label: "Recruitment form", sort: (a) => a.forms.length, render: (a) => (a.forms.length ? t("{n} page(s)", { n: a.forms.length }) : <span className="text-ab-warning">{t("Not uploaded")}</span>), hideOnPhone: true },
    { key: "branch", label: "Unit", sort: (a) => a.unit_name ?? a.branch_name ?? "", render: (a) => text(a.unit_name ?? a.branch_name) },
    { key: "birth", label: "Birth date", sort: (a) => a.birthday ?? "", render: (a) => a.birthday ? date(a.birthday) : "—", hideOnPhone: true },
    { key: "civil", label: "Civil status", sort: (a) => a.civil_status ?? "", render: (a) => text(a.civil_status), hideOnPhone: true },
    { key: "applied", label: "Applied", sort: (a) => a.created_at, render: (a) => date(a.created_at), hideOnPhone: true },
    { key: "status", label: "Stage", sort: (a) => a.status, render: (a) => <Badge value={a.status} /> },
  ]

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader
        title="Agent recruitment, from application to onboarding"
        subtitle={manage ? "Record applicants using the Sales Associate application form, move them through screening and interviews, and onboard approved ones."
          : "Record applicants using the Sales Associate application form and upload their completed form. The Administrator moves them through screening, interviews and onboarding."}
        actions={<Button variant="primary" onClick={() => setEditing("new")}><Plus className="h-4 w-4" /> {t("New applicant")}</Button>}
      />
      <LoadState loading={loading && !data} error={error} onRetry={reload} />
      {summary && (
        <>
          <Tiles items={[
            { label: "Open applications", value: summary.open, onClick: () => setStatus(status === "OPEN" ? "" : "OPEN"), active: status === "OPEN" },
            ...summary.stages.map((s) => ({ label: statusLabel(s), value: summary.by_status[s] ?? 0, onClick: () => setStatus(status === s ? "" : s), active: status === s })),
            { label: "Acceptance rate", value: summary.acceptance_rate != null ? `${summary.acceptance_rate}%` : "—", detail: "Approved ÷ decided" },
          ]} />
          <Pipeline summary={summary} />
          <div className="flex flex-wrap gap-2">
            <div className="w-full lg:w-auto lg:flex-1"><SearchBox value={search} onChange={setSearch} placeholder="Search name, contact, team or recruiter" /></div>
            <TeamFilter value={team} onChange={setTeam} teams={teams} />
            <PeriodFilter value={period} onChange={setPeriod} dates={rows.map((a) => a.created_at)} />
            <Select label="Stage" value={status} onChange={setStatus} options={[{ value: "", label: "All stages" }, { value: "OPEN", label: "Open applications" },
              ...[...summary.stages, ...summary.closed].map((s) => ({ value: s, label: statusLabel(s) }))]} />
          </div>
          <DataTable count={t("{n} of {total} applicants · applied {period}", { n: shown.length, total: rows.length, period: periodLabel(period) })} exportTitle="Agent applicants" rows={shown} columns={columns} rowKey={(a) => String(a.id)} onOpen={(a) => open(String(a.id))}
            empty={rows.length ? "No applicants match these filters." : "No applicants yet. Add one with New applicant."} initialSort={{ key: "applied", dir: "desc" }} />
        </>
      )}
      {selected && summary && (
        <ApplicantDrawer applicant={selected} summary={summary} manage={manage} onClose={close} onEdit={() => setEditing(selected)}
          onChanged={() => void reload()} onDeleted={() => { close(); void reload() }} />
      )}
      {editing && (
        <ApplicantForm applicant={editing === "new" ? null : editing} onClose={() => setEditing(null)}
          onSaved={(a) => { setEditing(null); void reload().then(() => open(String(a.id))) }} />
      )}
    </div>
  )
}

/** Applicants at each stage, left to right. */
function Pipeline({ summary }: { summary: Summary }) {
  const most = Math.max(1, ...summary.stages.map((s) => summary.by_status[s] ?? 0))
  return (
    <Section title={t("Recruitment pipeline")}>
      <ol className="grid gap-2 sm:grid-cols-5">
        {summary.stages.map((stage, index) => (
          <li key={stage} className="min-w-0 rounded-xl border border-ab-border bg-ab-card-2 p-3">
            <p className="flex items-center gap-1 text-xs font-semibold text-ab-muted">{index + 1}. {statusLabel(stage)}</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums">{summary.by_status[stage] ?? 0}</p>
            <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-ab-card"><span className="block h-full rounded-full bg-ab-accent" style={{ width: `${((summary.by_status[stage] ?? 0) / most) * 100}%` }} /></span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-xs text-ab-faint">{t("Closed: {r} rejected, {w} withdrawn.", { r: summary.by_status.REJECTED ?? 0, w: summary.by_status.WITHDRAWN ?? 0 })}</p>
    </Section>
  )
}

function ApplicantDrawer({ applicant, summary, manage, onClose, onEdit, onChanged, onDeleted }: {
  applicant: Applicant; summary: Summary; manage: boolean; onClose: () => void; onEdit: () => void; onChanged: () => void; onDeleted: () => void
}) {
  const { api } = useStaffAuth()
  const toast = useToast()
  const [closing, setClosing] = useState<"REJECTED" | "WITHDRAWN" | null>(null)
  const [onboarding, setOnboarding] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  const next = NEXT[applicant.status]
  const isOpen = Boolean(next) || applicant.status === "APPROVED"
  const move = async (status: string, note?: string) => {
    setBusy(true)
    try {
      await api(`/recruitment/applicants/${applicant.id}/stage`, { method: "POST", body: JSON.stringify({ status, note: note || null }) })
      toast(t("{name} moved to {stage}.", { name: applicant.full_name, stage: statusLabel(status) }))
      setClosing(null)
      onChanged()
    } catch (moveError) {
      toast(t((moveError as Error).message), "error")
    } finally {
      setBusy(false)
    }
  }
  const remove = async () => {
    setBusy(true)
    try {
      await api(`/recruitment/applicants/${applicant.id}`, { method: "DELETE" })
      toast(t("Deleted {name}.", { name: applicant.full_name }))
      onDeleted()
    } catch (deleteError) {
      toast(t((deleteError as Error).message), "error")
      setBusy(false)
      setConfirmDelete(false)
    }
  }
  return (
    <Drawer
      title={applicant.full_name}
      subtitle={<span className="flex flex-wrap items-center gap-2"><Badge value={applicant.status} />{applicant.branch_name ? ` ${applicant.branch_name}` : ""}</span>}
      onClose={onClose}
      footer={(
        <>
          {manage && applicant.status !== "ONBOARDED" && <Button variant="danger" onClick={() => setConfirmDelete(true)}><Trash2 className="h-4 w-4" /> {t("Delete")}</Button>}
          <Button onClick={onEdit}><Pencil className="h-4 w-4" /> {t("Edit")}</Button>
          {manage && next && <Button variant="primary" disabled={busy} onClick={() => void move(next)}><ArrowRight className="h-4 w-4" /> {t("Move to {stage}", { stage: statusLabel(next) })}</Button>}
          {manage && applicant.status === "APPROVED" && <Button variant="primary" onClick={() => setOnboarding(true)}><UserPlus className="h-4 w-4" /> {t("Onboard as agent")}</Button>}
        </>
      )}
    >
      <Stepper status={applicant.status} stages={summary.stages} />
      {manage && isOpen && (
        <div className="rounded-xl bg-ab-card-2 p-3 text-sm text-ab-muted">
          <p>{t(STEP_HELP[applicant.status] ?? "")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => setClosing("REJECTED")} className="text-xs font-semibold text-ab-danger hover:underline">{t("Reject applicant")}</button>
            <button type="button" onClick={() => setClosing("WITHDRAWN")} className="text-xs font-semibold text-ab-muted hover:underline">{t("Mark as withdrawn")}</button>
          </div>
        </div>
      )}
      {applicant.agent_id && (
        <p className="flex items-center gap-2 rounded-xl border border-ab-success/40 bg-ab-success/10 p-3 text-sm">
          <BadgeCheck className="h-4 w-4 text-ab-success" aria-hidden />
          {t("Onboarded as agent")} <Link to={`/manage/agents?id=${applicant.agent_id}`} className="font-semibold hover:underline">{applicant.agent_id}</Link>
        </p>
      )}
      <div className="flex flex-wrap gap-2 text-sm">
        {applicant.phone_number && <a href={`tel:${applicant.phone_number.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1.5 rounded-full border border-ab-border bg-ab-card px-3 py-1 hover:border-ab-accent"><Phone className="h-3.5 w-3.5 text-ab-accent" />{applicant.phone_number}</a>}
        {applicant.email && <a href={`mailto:${applicant.email}`} className="inline-flex items-center gap-1.5 rounded-full border border-ab-border bg-ab-card px-3 py-1 hover:border-ab-accent"><Mail className="h-3.5 w-3.5 text-ab-accent" />{applicant.email}</a>}
      </div>
      <RecruitmentForms applicantId={applicant.id} forms={applicant.forms} onChanged={onChanged} />
      <Section title="Sales Associate application form">
        <Facts items={[
          ["Address", applicant.address],
          ["Birth date", applicant.birthday ? date(applicant.birthday) : null],
          ["Place of birth", applicant.place_of_birth],
          ["Civil status", applicant.civil_status],
          ["Nationality", applicant.nationality],
          ["Religion", applicant.religion],
          ["Spouse's name", applicant.spouse_name],
          ["Mother's name", applicant.mother_name],
          ["Father's name", applicant.father_name],
          ["Elementary", applicant.elementary],
          ["High school", applicant.high_school],
          ["College", applicant.college],
          ["Will work full time", applicant.will_work_full_time == null ? null : applicant.will_work_full_time ? t("Yes") : t("No")],
          ["Real estate selling experience", applicant.has_real_estate_experience == null ? null : applicant.has_real_estate_experience ? t("Yes") : t("No")],
          ["Work experience", applicant.work_experience],
          ["References", applicant.references_info],
          ["Recruited by", applicant.recruiter_name],
          ["Unit", applicant.unit_name ?? applicant.branch_name],
          ["Printed name", applicant.printed_name],
          ["Date signed", applicant.signed_on ? date(applicant.signed_on) : null],
        ]} />
        <p className="mt-3 text-xs text-ab-muted">
          {t("Certification: I hereby certify that the facts above are true and correct to the best of my knowledge, and I will be responsible for any misrepresentation. The applicant's signature is retained on the uploaded form.")}
        </p>
      </Section>
      <Section title="History">
        <ol className="space-y-2">
          {[...applicant.history].reverse().map((h, index) => (
            <li key={`${h.at}-${index}`} className="rounded-xl border border-ab-border p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2"><Badge value={h.status} /><span className="text-xs text-ab-faint">{dateTime(h.at)} · {h.by}</span></div>
              {h.note && <p className="mt-1 break-words text-ab-muted">{h.note}</p>}
            </li>
          ))}
        </ol>
      </Section>
      {closing && <CloseDialog kind={closing} busy={busy} onCancel={() => setClosing(null)} onConfirm={(note) => void move(closing, note)} />}
      {onboarding && <OnboardDialog applicant={applicant} summary={summary} onClose={() => setOnboarding(false)} onDone={() => { setOnboarding(false); onChanged() }} />}
      {confirmDelete && (
        <Confirm typeToConfirm="Delete" title="Delete applicant?" confirmLabel="Delete" busy={busy} onConfirm={remove} onCancel={() => setConfirmDelete(false)}
          message={t("Delete {name}'s application? This can't be undone.", { name: applicant.full_name })} />
      )}
    </Drawer>
  )
}

function Stepper({ status, stages }: { status: string; stages: string[] }) {
  const reached = stages.indexOf(status)
  const closed = reached < 0
  return (
    <ol className="flex flex-wrap items-center gap-1.5 text-xs" aria-label={t("Recruitment stage")}>
      {stages.map((stage, index) => (
        <li key={stage} className="flex items-center gap-1.5">
          <span className={`rounded-full px-2.5 py-1 font-semibold ${!closed && index <= reached ? "bg-ab-accent text-ab-ink" : "bg-ab-card-2 text-ab-muted"}`}>{statusLabel(stage)}</span>
          {index < stages.length - 1 && <span className="text-ab-faint" aria-hidden>›</span>}
        </li>
      ))}
      {closed && <li><Badge value={status} /></li>}
    </ol>
  )
}

const field = "mt-1 block w-full rounded-xl border border-ab-border bg-ab-input px-3 py-2 text-sm focus:border-ab-accent focus:outline-none"

function Dialog({ title, onClose, children, footer, onSubmit }: { title: string; onClose: () => void; children: React.ReactNode; footer: React.ReactNode; onSubmit: (e: FormEvent) => void }) {
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label={t("Cancel")} className="absolute inset-0 bg-black/55" onClick={onClose} />
      <form onSubmit={onSubmit} noValidate className="ab-pop relative flex max-h-[94dvh] w-full max-w-2xl flex-col rounded-t-2xl border border-ab-border bg-ab-card shadow-2xl sm:rounded-2xl">
        <header className="flex items-center justify-between border-b border-ab-border px-5 py-4">
          <h2 className="text-lg font-bold">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t("Close")} className="rounded-lg p-2 text-ab-muted hover:bg-ab-hover"><X className="h-4 w-4" /></button>
        </header>
        {children}
        <footer className="flex justify-end gap-2 border-t border-ab-border px-5 py-3">{footer}</footer>
      </form>
    </div>
  )
}

function CloseDialog({ kind, busy, onCancel, onConfirm }: { kind: "REJECTED" | "WITHDRAWN"; busy: boolean; onCancel: () => void; onConfirm: (note: string) => void }) {
  const [note, setNote] = useState("")
  const [error, setError] = useState("")
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (kind === "REJECTED" && !note.trim()) return setError(t("Give a reason for rejecting the applicant."))
    onConfirm(note.trim())
  }
  return (
    <Dialog title={kind === "REJECTED" ? t("Reject applicant") : t("Mark as withdrawn")} onClose={onCancel} onSubmit={submit}
      footer={<><Button onClick={onCancel} disabled={busy}>{t("Cancel")}</Button><Button type="submit" variant={kind === "REJECTED" ? "danger" : "primary"} disabled={busy}>{busy && <LoaderCircle className="h-4 w-4 animate-spin" />} {t("Confirm")}</Button></>}>
      <div className="p-5">
        <label className="text-sm font-medium">{kind === "REJECTED" ? t("Reason *") : t("Note")}
          <textarea className={`${field} min-h-24`} value={note} onChange={(e) => setNote(e.target.value)} placeholder={kind === "REJECTED" ? t("e.g. Didn't meet the license requirement") : ""} />
        </label>
        {error && <p role="alert" className="mt-2 text-sm text-ab-danger">{error}</p>}
      </div>
    </Dialog>
  )
}

function OnboardDialog({ applicant, summary, onClose, onDone }: { applicant: Applicant; summary: Summary; onClose: () => void; onDone: () => void }) {
  const { api } = useStaffAuth()
  const toast = useToast()
  const branches = useBranchOptions()
  const [form, setForm] = useState({ designation: "Trainee Agent", branch_id: applicant.branch_id ? String(applicant.branch_id) : "", work_area: "", hired_on: new Date().toISOString().slice(0, 10) })
  const [account, setAccount] = useState({ create: false, username: (applicant.email ?? "").split("@")[0], password: "", email: applicant.email ?? "" })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (account.create && (account.username.trim().length < 3 || account.password.length < 8)) return setError(t("Give the seller login a username (3+ characters) and a password (8+ characters)."))
    setBusy(true)
    setError("")
    try {
      const saved = await api<{ agent: { agent_id: string } }>(`/recruitment/applicants/${applicant.id}/onboard`, {
        method: "POST", body: JSON.stringify({ ...form, branch_id: form.branch_id ? Number(form.branch_id) : null, work_area: form.work_area || null,
          account: account.create ? { username: account.username.trim(), password: account.password, email: account.email.trim() || null } : null }),
      })
      toast(t("{name} is now agent {id}.", { name: applicant.full_name, id: saved.agent.agent_id }))
      onDone()
    } catch (saveError) {
      setError(t((saveError as Error).message))
      setBusy(false)
    }
  }
  return (
    <Dialog title={t("Onboard {name}", { name: applicant.full_name })} onClose={onClose} onSubmit={submit}
      footer={<><Button onClick={onClose} disabled={busy}>{t("Cancel")}</Button><Button type="submit" variant="primary" disabled={busy}>{busy && <LoaderCircle className="h-4 w-4 animate-spin" />} {t("Create agent record")}</Button></>}>
      <div className="grid gap-3 overflow-y-auto p-5 sm:grid-cols-2">
        <p className="text-sm text-ab-muted sm:col-span-2">{t("This creates the agent record (with the next agent ID) and sends it to the central agent list.")}</p>
        <label className="text-sm font-medium">{t("Designation")}
          <select className={field} value={form.designation} onChange={(e) => setForm((f) => ({ ...f, designation: e.target.value }))}>
            {summary.designations.map((d) => <option key={d} value={d}>{t(d)}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">{t("Team / Cluster")}
          <select className={field} value={form.branch_id} onChange={(e) => setForm((f) => ({ ...f, branch_id: e.target.value }))}>
            <option value="">{t("No team")}</option>
            {branches.filter((b) => b.is_active).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">{t("Work area")}<input className={field} value={form.work_area} onChange={(e) => setForm((f) => ({ ...f, work_area: e.target.value }))} placeholder={t("e.g. Imus, Bacoor")} /></label>
        <label className="text-sm font-medium">{t("Start date")}<input type="date" className={field} value={form.hired_on} onChange={(e) => setForm((f) => ({ ...f, hired_on: e.target.value }))} /></label>
        <label className="flex items-center gap-2 text-sm font-medium sm:col-span-2">
          <input type="checkbox" checked={account.create} onChange={(e) => setAccount((a) => ({ ...a, create: e.target.checked }))} className="h-4 w-4 accent-[var(--color-ab-accent)]" />
          {t("Also create the seller's login (Seller role, linked to this record)")}
        </label>
        {account.create && (
          <>
            <label className="text-sm font-medium">{t("Username")}<input className={field} value={account.username} onChange={(e) => setAccount((a) => ({ ...a, username: e.target.value }))} autoComplete="off" /></label>
            <label className="text-sm font-medium">{t("Initial password")}<PasswordInput showLabel={t("Show password")} hideLabel={t("Hide password")} className={field} value={account.password} onChange={(e) => setAccount((a) => ({ ...a, password: e.target.value }))} autoComplete="new-password" /></label>
            <label className="text-sm font-medium sm:col-span-2">{t("Email (for password recovery)")}<input type="email" className={field} value={account.email} onChange={(e) => setAccount((a) => ({ ...a, email: e.target.value }))} /></label>
          </>
        )}
        {error && <p role="alert" className="text-sm text-ab-danger sm:col-span-2">{error}</p>}
      </div>
    </Dialog>
  )
}

function ApplicantForm({ applicant, onClose, onSaved }: { applicant: Applicant | null; onClose: () => void; onSaved: (a: Applicant) => void }) {
  const { api } = useStaffAuth()
  const toast = useToast()
  const branches = useBranchOptions()
  const sellers = useSellerOptions()
  const [form, setForm] = useState({
    full_name: applicant?.full_name ?? "", email: applicant?.email ?? "", phone_number: applicant?.phone_number ?? "", address: applicant?.address ?? "",
    birthday: applicant?.birthday ?? "", place_of_birth: applicant?.place_of_birth ?? "", civil_status: applicant?.civil_status ?? "",
    nationality: applicant?.nationality ?? "", religion: applicant?.religion ?? "", spouse_name: applicant?.spouse_name ?? "",
    mother_name: applicant?.mother_name ?? "", father_name: applicant?.father_name ?? "",
    elementary: applicant?.elementary ?? "", high_school: applicant?.high_school ?? "", college: applicant?.college ?? "",
    will_work_full_time: applicant?.will_work_full_time ?? null,
    has_real_estate_experience: applicant?.has_real_estate_experience ?? null,
    work_experience: applicant?.work_experience ?? "", references_info: applicant?.references_info ?? "",
    recruiter_agent_id: applicant?.recruiter_agent_id ?? "", recruiter_name: applicant?.recruiter_name ?? "",
    unit_name: applicant?.unit_name ?? applicant?.branch_name ?? "",
    printed_name: applicant?.printed_name ?? applicant?.full_name ?? "",
    signed_on: applicant?.signed_on ?? "",
    branch_id: applicant?.branch_id ? String(applicant.branch_id) : "",
  })
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [pages, setPages] = useState<File[]>([])
  const [reading, setReading] = useState<{ state: "reading" | "done" | "failed"; found?: number; notes?: string[]; error?: string } | null>(null)
  // The details on the form fill the empty fields; the Filing Manager checks them.
  const readForm = async (file: File) => {
    setReading({ state: "reading" })
    try {
      const data = new FormData()
      data.append("file", await compressRecruitmentImage(file))
      const read = await api<{ fields: Record<string, string | number | boolean>; found: string[]; notes: string[] }>("/recruitment/forms/read", { method: "POST", body: data })
      const f = read.fields
      setForm((current) => {
        const next = { ...current }
        const textFields = ["full_name", "birthday", "address", "phone_number", "email", "place_of_birth",
          "civil_status", "nationality", "religion", "spouse_name", "mother_name", "father_name", "elementary",
          "high_school", "college", "work_experience", "references_info", "printed_name", "signed_on",
          "recruiter_name", "unit_name"] as const
        for (const key of textFields) {
          const value = f[key]
          if (typeof value === "string" && value.trim() && !next[key]) next[key] = value
        }
        if (typeof f.will_work_full_time === "boolean" && next.will_work_full_time === null) {
          next.will_work_full_time = f.will_work_full_time
        }
        if (typeof f.has_real_estate_experience === "boolean" && next.has_real_estate_experience === null) {
          next.has_real_estate_experience = f.has_real_estate_experience
        }
        if (typeof f.branch_id === "number" && !next.branch_id) {
          const branch = branches.find((option) => option.id === f.branch_id)
          next.branch_id = String(f.branch_id)
          if (branch && !next.unit_name) next.unit_name = branch.name
        }
        if (typeof f.recruiter_agent_id === "string" && !next.recruiter_agent_id) {
          next.recruiter_agent_id = f.recruiter_agent_id
          const recruiter = sellers.find((seller) => seller.agent_id === f.recruiter_agent_id)
          if (recruiter && !next.recruiter_name) next.recruiter_name = recruiter.full_name
        }
        return next
      })
      setReading({ state: "done", found: read.found.length, notes: read.notes })
    } catch (readError) {
      setReading({ state: "failed", error: t((readError as Error).message) })
    }
  }
  const choosePages = (files: File[]) => {
    if (!pages.length && files.length) void readForm(files[0])
    setPages(files)
  }
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))
  const setRecruiter = (value: string) => {
    const matched = sellers.find((seller) => seller.full_name.trim().toLowerCase() === value.trim().toLowerCase())
    setForm((current) => ({ ...current, recruiter_name: value, recruiter_agent_id: matched?.agent_id ?? "" }))
  }
  const setAnswer = (key: "will_work_full_time" | "has_real_estate_experience") => (value: string) =>
    setForm((current) => ({ ...current, [key]: value === "" ? null : value === "yes" }))
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!form.full_name.trim()) return setError(t("Enter the applicant's name."))
    if (form.phone_number.trim() && !isPhilippineMobileNumber(form.phone_number)) return setError(t("Enter a valid Philippine mobile number."))
    setBusy(true)
    setError("")
    try {
      const body = JSON.stringify({
        ...form,
        phone_number: form.phone_number.trim() ? internationalMobileNumber(form.phone_number) : null,
        branch_id: form.branch_id ? Number(form.branch_id) : null,
        unit_name: form.unit_name.trim() || null,
        birthday: form.birthday || null,
        signed_on: form.signed_on || null,
        printed_name: form.printed_name.trim() || form.full_name.trim(),
        recruiter_agent_id: sellers.find((seller) => seller.full_name.trim().toLowerCase() === form.recruiter_name.trim().toLowerCase())?.agent_id
          ?? (form.recruiter_agent_id || null),
        recruiter_name: sellers.some((seller) => seller.full_name.trim().toLowerCase() === form.recruiter_name.trim().toLowerCase())
          ? null : form.recruiter_name.trim() || null,
      })
      const saved = applicant
        ? await api<Applicant>(`/recruitment/applicants/${applicant.id}`, { method: "PUT", body })
        : await api<Applicant>("/recruitment/applicants", { method: "POST", body })
      const failed = pages.length ? await uploadForms(api, saved.id, pages) : []
      if (failed.length) toast(t("Saved, but these pages didn't upload: {files}", { files: failed.join(", ") }), "error")
      else toast(t(applicant ? "Saved {name}." : "Added {name}.", { name: saved.full_name }))
      onSaved(saved)
    } catch (saveError) {
      setError(t((saveError as Error).message))
      setBusy(false)
    }
  }
  return (
    <Dialog title={applicant ? t("Edit {name}", { name: applicant.full_name }) : t("New applicant")} onClose={onClose} onSubmit={submit}
      footer={<><Button onClick={onClose} disabled={busy}>{t("Cancel")}</Button><Button type="submit" variant="primary" disabled={busy}>{busy && <LoaderCircle className="h-4 w-4 animate-spin" />} {applicant ? t("Save") : t("Add applicant")}</Button></>}>
      <div className="grid gap-3 overflow-y-auto p-5 sm:grid-cols-2">
        {!applicant && <FormFilePicker files={pages} onChange={choosePages} />}
        {!applicant && reading && (
          <div role="status" className={`rounded-xl px-3 py-2 text-sm sm:col-span-2 ${reading.state === "failed" ? "bg-ab-danger/10 text-ab-danger" : reading.state === "done" && !reading.found ? "bg-ab-warning/10" : "bg-ab-accent-soft/60"}`}>
            {reading.state === "reading" && <span className="inline-flex items-center gap-2"><LoaderCircle className="h-4 w-4 animate-spin" /> {t("Reading the form…")}</span>}
            {reading.state === "done" && (reading.found
              ? <><p className="font-semibold">{t("Filled {n} detail(s) from the form. Check them against the form before saving.", { n: reading.found })}</p>
                {reading.notes?.map((note) => <p key={note} className="text-xs text-ab-muted">{t(note)}</p>)}</>
              : <p>{t("No details could be read from this file. Type them in, or try a clearer photo.")}</p>)}
            {reading.state === "failed" && <p>{t("The form couldn't be read: {error}", { error: reading.error ?? "" })}</p>}
          </div>
        )}
        <label className="text-sm font-medium sm:col-span-2">{t("Name *")}<input className={field} value={form.full_name} onChange={set("full_name")} /></label>
        <label className="text-sm font-medium">{t("Address")}<input className={field} value={form.address} onChange={set("address")} /></label>
        <label className="text-sm font-medium">{t("Telephone")}<PhilippinePhoneInput value={form.phone_number} onChange={(phone_number) => setForm((current) => ({ ...current, phone_number }))} /></label>
        <label className="text-sm font-medium">{t("Email")}<input type="email" className={field} value={form.email} onChange={set("email")} /></label>
        <label className="text-sm font-medium">{t("Birth date")}<input type="date" className={field} value={form.birthday} onChange={set("birthday")} /></label>
        <label className="text-sm font-medium">{t("Place of birth")}<input className={field} value={form.place_of_birth} onChange={set("place_of_birth")} /></label>
        <label className="text-sm font-medium">{t("Civil status")}<input className={field} value={form.civil_status} onChange={set("civil_status")} /></label>
        <label className="text-sm font-medium">{t("Nationality")}<input className={field} value={form.nationality} onChange={set("nationality")} /></label>
        <label className="text-sm font-medium">{t("Religion")}<input className={field} value={form.religion} onChange={set("religion")} /></label>
        <label className="text-sm font-medium">{t("Spouse's name")}<input className={field} value={form.spouse_name} onChange={set("spouse_name")} /></label>
        <label className="text-sm font-medium">{t("Mother's name")}<input className={field} value={form.mother_name} onChange={set("mother_name")} /></label>
        <label className="text-sm font-medium">{t("Father's name")}<input className={field} value={form.father_name} onChange={set("father_name")} /></label>
        <label className="text-sm font-medium">{t("Elementary")}<input className={field} value={form.elementary} onChange={set("elementary")} /></label>
        <label className="text-sm font-medium">{t("High school")}<input className={field} value={form.high_school} onChange={set("high_school")} /></label>
        <label className="text-sm font-medium">{t("College")}<input className={field} value={form.college} onChange={set("college")} /></label>
        <YesNoField label="Will you be working as a full-time agent?" value={form.will_work_full_time} onChange={setAnswer("will_work_full_time")} />
        <YesNoField label="Have you had any experience in real estate selling?" value={form.has_real_estate_experience} onChange={setAnswer("has_real_estate_experience")} />
        <label className="text-sm font-medium sm:col-span-2">{t("Work experience")}<textarea className={`${field} min-h-20`} value={form.work_experience} onChange={set("work_experience")} /></label>
        <label className="text-sm font-medium sm:col-span-2">{t("References")}<textarea className={`${field} min-h-20`} value={form.references_info} onChange={set("references_info")} /></label>
        <label className="text-sm font-medium">{t("Recruited by")}<input className={field} value={form.recruiter_name} onChange={(event) => setRecruiter(event.target.value)} /></label>
        <label className="text-sm font-medium">{t("Unit")}
          <input className={field} value={form.unit_name} onChange={(event) => {
            const unit = event.target.value
            const normalized = unit.toLowerCase().replace(/[^a-z0-9]/g, "")
            const branch = normalized ? branches.find((option) => {
              const name = option.name.toLowerCase().replace(/[^a-z0-9]/g, "")
              return name === normalized || name.endsWith(normalized) || normalized.endsWith(name)
            }) : undefined
            setForm((current) => ({ ...current, unit_name: unit, branch_id: branch ? String(branch.id) : "" }))
          }} /></label>
        <fieldset className="grid gap-3 rounded-xl border border-ab-border p-3 sm:col-span-2 sm:grid-cols-2">
          <legend className="px-1 text-sm font-semibold">{t("Applicant certification")}</legend>
          <p className="text-sm text-ab-muted sm:col-span-2">
            {t("I hereby certify that the facts above are true and correct to the best of my knowledge, and I will be responsible for any misrepresentation.")}
          </p>
          <label className="text-sm font-medium">{t("Printed name and signature")}<input className={field} value={form.printed_name} onChange={set("printed_name")} /></label>
          <label className="text-sm font-medium">{t("Date signed")}<input type="date" className={field} value={form.signed_on} onChange={set("signed_on")} /></label>
          <p className="text-xs text-ab-muted sm:col-span-2">{t("The applicant's handwritten signature is kept in the uploaded form image.")}</p>
        </fieldset>
        {error && <p role="alert" className="rounded-lg border border-ab-danger/40 bg-ab-danger/10 px-3 py-2 text-sm text-ab-danger sm:col-span-2">{error}</p>}
      </div>
    </Dialog>
  )
}

function YesNoField({ label, value, onChange }: { label: string; value: boolean | null; onChange: (value: string) => void }) {
  return (
    <label className="text-sm font-medium">{t(label)}
      <select className={field} value={value === null ? "" : value ? "yes" : "no"} onChange={(event) => onChange(event.target.value)}>
        <option value="">{t("Choose an answer")}</option>
        <option value="yes">{t("Yes")}</option>
        <option value="no">{t("No")}</option>
      </select>
    </label>
  )
}
