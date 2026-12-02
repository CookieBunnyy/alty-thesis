// Web Management System (/manage/*). Loaded only when a /manage page is opened,
// so the public site never downloads it. Uses the same FastAPI backend, roles
// and permissions as the desktop app.
import { useEffect } from "react"
import { LoaderCircle } from "lucide-react"
import { navigate, useLocation } from "@/lib/router"
import { AgentsPage } from "./AgentsPage"
import { AuditPage } from "./AuditPage"
import { MyWorkPage } from "./MyWorkPage"
import { PartnersPage } from "./PartnersPage"
import { SettingsPage } from "./SettingsPage"
import { UsersPage } from "./UsersPage"
import { WorkforcePage } from "./WorkforcePage"
import { BranchesPage } from "./BranchesPage"
import { RecruitmentPage } from "./RecruitmentPage"
import { SellerListingsPage } from "./SellerListingsPage"
import { SellerDealsPage } from "./DealsPipeline"
import { CommissionsPage, SellerCommissionsPage } from "./CommissionsPage"
import { ReportsPage } from "./ReportsPage"
import { AnalyticsPage } from "./AnalyticsPage"
import { ForecastingPage } from "./ForecastingPage"
import { InsightsPage } from "./InsightsPage"
import { ClientsPage } from "./ClientsPage"
import { DashboardPage } from "./DashboardPage"
import { DocumentsPage } from "./DocumentsPage"
import { BulletinPage } from "./BulletinPage"
import { TripsPage } from "./TripsPage"
import { PropertiesPage } from "./PropertiesPage"
import { ToastProvider } from "./Toasts"
import { t } from "./i18n"
import { LanguageProvider } from "./LanguageProvider"
import { TransactionsPage } from "./TransactionsPage"
import { ManageLayout } from "./ManageLayout"
import { ManageSignIn } from "./ManageSignIn"
import { StaffAuthProvider } from "./staffAuth"
import { useStaffAuth } from "./staffContext"
import { ProfilePage } from "./ProfilePage"
import { GuideProvider } from "./guide"

// path -> [permission key, title, page]
const PAGES: Record<string, [string, string, () => React.ReactNode]> = {
  "/manage": ["dashboard", "Dashboard", () => <DashboardPage />],
  "/manage/properties": ["properties", "Properties", () => <PropertiesPage />],
  "/manage/agents": ["agents", "Sellers", () => <AgentsPage />],
  "/manage/clients": ["clients", "Buyers & Owners", () => <ClientsPage />],
  "/manage/transactions": ["transactions", "Transactions", () => <TransactionsPage />],
  "/manage/partners": ["partners", "Partners / Developers", () => <PartnersPage />],
  "/manage/documents": ["documents", "Document Repository", () => <DocumentsPage />],
  "/manage/bulletin": ["bulletin", "Announcements & memos", () => <BulletinPage />],
  "/manage/trips": ["trips", "Property Viewing Schedule", () => <TripsPage />],
  "/manage/analytics": ["analytics", "Analytics", () => <AnalyticsPage />],
  "/manage/forecasting": ["forecasting", "Business Outlook", () => <ForecastingPage />],
  "/manage/insights": ["dss", "Recommendations", () => <InsightsPage />],
  "/manage/workforce": ["workforce", "Workforce", () => <WorkforcePage />],
  "/manage/branches": ["branches", "Teams / Clusters", () => <BranchesPage />],
  "/manage/recruitment": ["recruitment", "Recruitment", () => <RecruitmentPage />],
  "/manage/users": ["users", "Users & Access", () => <UsersPage />],
  "/manage/audit": ["audit", "Audit Logs", () => <AuditPage />],
  "/manage/settings": ["settings", "Settings", () => <SettingsPage />],
  "/manage/my-listings": ["my-listings", "My listings", () => <SellerListingsPage />],
  "/manage/my-deals": ["my-deals", "My deals", () => <SellerDealsPage />],
  "/manage/my-commissions": ["my-commissions", "My commissions", () => <SellerCommissionsPage />],
  "/manage/commissions": ["commissions", "Commissions", () => <CommissionsPage />],
  "/manage/reports": ["reports", "Reports", () => <ReportsPage />],
}

export default function ManageApp() {
  return (
    <StaffAuthProvider>
      <LanguageProvider>
        <ToastProvider>
          <GuideProvider>
            <ManageRoutes />
          </GuideProvider>
        </ToastProvider>
      </LanguageProvider>
    </StaffAuthProvider>
  )
}

function ManageRoutes() {
  const { pathname, href } = useLocation()
  const { user, isReady, can } = useStaffAuth()
  const path = pathname.replace(/\/+$/, "") || "/manage"

  useEffect(() => {
    const titles: Record<string, string> = { "/manage/signin": "Management sign in", "/manage/forgot-password": "Forgot password", "/manage/reset-password": "Reset password" }
    document.title = `${t(titles[path] ?? PAGES[path]?.[1] ?? "Management")} · ALTY`
  }, [path])

  // Every page except sign-in and password recovery needs a staff session.
  const open = path === "/manage/signin" || path === "/manage/forgot-password" || path === "/manage/reset-password"
  const needsSignIn = !open && isReady && !user
  useEffect(() => {
    if (needsSignIn) navigate(`/signin?next=${encodeURIComponent(href)}`, { replace: true })
  }, [needsSignIn, href])
  // One Sign In page for buyers and staff: the old staff address forwards to it.
  useEffect(() => {
    if (path === "/manage/signin") {
      const next = new URLSearchParams(window.location.search).get("next")
      navigate(`/signin?next=${encodeURIComponent(next?.startsWith("/manage") ? next : "/manage")}`, { replace: true })
    }
  }, [path])

  // A page this account can't open (e.g. the previous account's last page,
  // remembered at sign-in, or an old bookmark): go to this account's home.
  const special = path === "/manage" || path === "/manage/profile" || (path === "/manage/my-work" && Boolean(user?.agent_id))
  const notForThisAccount = Boolean(user) && !open && !special && !(PAGES[path] && can(PAGES[path][0]))
  useEffect(() => {
    if (notForThisAccount) navigate("/manage", { replace: true })
  }, [notForThisAccount])

  if (path === "/manage/signin") return null
  if (path === "/manage/forgot-password") return <ManageSignIn view="forgot" />
  if (path === "/manage/reset-password") return <ManageSignIn view="reset" />
  if (!isReady || !user) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-ab-bg text-ab-muted" role="status">
        <LoaderCircle className="mr-2 h-5 w-5 animate-spin text-ab-accent" /> {t("Checking your session…")}
      </div>
    )
  }

  // Sellers have no company dashboard: their home is their own work.
  if (path === "/manage" && !can("dashboard") && user.agent_id) {
    return <ManageLayout title={t("My Work")}><MyWorkPage /></ManageLayout>
  }
  // "My profile": every signed-in staff member.
  if (path === "/manage/profile") {
    return <ManageLayout title={t("My profile")}><ProfilePage /></ManageLayout>
  }
  // "My Work": any account linked to an agent record.
  if (path === "/manage/my-work" && user.agent_id) {
    return <ManageLayout title={t("My Work")}><MyWorkPage /></ManageLayout>
  }
  const page = PAGES[path]
  if (page && can(page[0])) {
    return <ManageLayout title={t(page[1])}>{page[2]()}</ManageLayout>
  }
  return (
    <ManageLayout title={t("Not available")}>
      <div className="mx-auto max-w-lg rounded-2xl border border-ab-border bg-ab-card p-8 text-center">
        <p className="text-lg font-bold">{t("This page isn't available")}</p>
        <p className="mt-1 text-sm text-ab-muted">
          {t("It either doesn't exist yet on the web, or your role ({role}) can't open it.", { role: t(user.role) })}
        </p>
      </div>
    </ManageLayout>
  )
}
