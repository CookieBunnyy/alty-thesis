import { lazy, Suspense, useEffect } from "react"
import { LoaderCircle } from "lucide-react"
import App from "./App.tsx"
import { Link } from "@/components/Link"
import { matchPath, useLocation } from "@/lib/router"
import { HomePage } from "./pages/HomePage"
import { PropertiesPage } from "./pages/PropertiesPage"
import { AuthPage } from "./pages/AuthPage"
import { AccountPage } from "./pages/AccountPage"
import { AgentPage } from "./pages/AgentPage"
import { SiteHeader } from "./components/SiteHeader"
import { applyManifest, areaOf } from "@/lib/pwa"
import { crossHostUrl } from "@/lib/hosts"

// Management System: its own bundle, downloaded only by staff who open /manage.
const ManageApp = lazy(() => import("./manage/ManageApp"))
const ForgotPasswordForm = lazy(() =>
  import("./manage/AccountRecovery").then(({ ForgotPasswordForm: Component }) => ({ default: Component })),
)
const ResetPasswordForm = lazy(() =>
  import("./manage/AccountRecovery").then(({ ResetPasswordForm: Component }) => ({ default: Component })),
)

const TITLES: Record<string, string> = {
  "/": "Abellar Realty — Real Estate Property Discovery and Services",
  "/properties": "Properties · Abellar Realty",
  "/map": "Property Map · Abellar Realty",
  "/signin": "Sign In · Abellar Realty",
  "/signup": "Create Account · Abellar Realty",
  "/forgot-password": "Forgot Password · Abellar Realty",
  "/reset-password": "Reset Password · Abellar Realty",
  "/account": "My Account · Abellar Realty",
}

function NotFound() {
  return (
    <div className="min-h-dvh bg-ab-bg text-ab-text">
      <SiteHeader />
      <main className="mx-auto max-w-xl px-4 py-24 text-center">
        <h1 className="text-3xl font-extrabold">Page not found</h1>
        <p className="mt-2 text-ab-muted">That page doesn't exist.</p>
        <Link to="/" className="mt-6 inline-block rounded-xl bg-ab-accent px-5 py-2.5 font-semibold text-ab-ink">Go home</Link>
      </main>
    </div>
  )
}

export function AppRoutes() {
  const { pathname } = useLocation()
  const area = areaOf(pathname)
  // Install as "Alty MSA" inside /manage, as "Abellar Realty" elsewhere.
  useEffect(() => applyManifest(area), [area])
  // A link into the other part of the site (e.g. "Client sign in" on the MSA
  // domain) continues on that part's own domain.
  const away = crossHostUrl(pathname, window.location.search + window.location.hash)
  useEffect(() => {
    if (away) window.location.replace(away)
  }, [away])
  if (away) return null
  if (area === "manage") {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-dvh items-center justify-center bg-ab-bg text-ab-muted" role="status">
            <LoaderCircle className="mr-2 h-5 w-5 animate-spin text-ab-accent" /> Loading…
          </div>
        }
      >
        <ManageApp />
      </Suspense>
    )
  }
  // Keyed wrapper: each page fades in when you switch pages.
  return (
    <div key={pathname} className="ab-page-in">
      <CurrentPage />
    </div>
  )
}

function CurrentPage() {
  const { pathname } = useLocation()
  useEffect(() => {
    document.title = TITLES[pathname] ?? (pathname.startsWith("/agents/") ? "Agent · Abellar Realty" : "Abellar Realty")
  }, [pathname])

  if (pathname === "/") return <HomePage />
  if (pathname === "/properties") return <PropertiesPage />
  if (pathname === "/map") return <App />
  if (pathname === "/signin") return <AuthPage key="signin" mode="signin" />
  if (pathname === "/signup") return <AuthPage key="signup" mode="signup" />
  if (pathname === "/forgot-password") {
    return (
      <div className="min-h-dvh bg-ab-bg px-4 py-16 text-ab-text">
        <main className="mx-auto w-full max-w-md rounded-3xl border border-ab-border bg-ab-card p-6 shadow-xl sm:p-8">
          <h1 className="text-center text-2xl font-extrabold">Forgot your password?</h1>
          <p className="mt-2 text-center text-sm text-ab-muted">Enter your email so the Administrator can review your request.</p>
          <Suspense fallback={<p className="mt-7 text-center text-sm text-ab-muted">Loading…</p>}>
            <div className="mt-7"><ForgotPasswordForm audience="buyer" /></div>
          </Suspense>
        </main>
      </div>
    )
  }
  if (pathname === "/reset-password") {
    return (
      <div className="min-h-dvh bg-ab-bg px-4 py-16 text-ab-text">
        <main className="mx-auto w-full max-w-md rounded-3xl border border-ab-border bg-ab-card p-6 shadow-xl sm:p-8">
          <h1 className="text-center text-2xl font-extrabold">Choose a new password</h1>
          <p className="mt-2 text-center text-sm text-ab-muted">Set a new password for your buyer account.</p>
          <Suspense fallback={<p className="mt-7 text-center text-sm text-ab-muted">Loading…</p>}>
            <div className="mt-7"><ResetPasswordForm audience="buyer" /></div>
          </Suspense>
        </main>
      </div>
    )
  }
  if (pathname === "/account") return <AccountPage />
  const agent = matchPath("/agents/:id", pathname)
  if (agent) return <AgentPage agentId={agent.id} />
  return <NotFound />
}
