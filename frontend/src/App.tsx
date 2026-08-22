import { lazy, Suspense, useEffect, useState } from "react";
import { BrowserRouter, Link, Navigate, NavLink, Outlet, Route, Routes } from "react-router-dom";
import { AuthProvider, RequireAuth, useAuth } from "./auth";
import { BookIcon, GearIcon, HomeIcon, LogOutIcon, PlusIcon, ZapIcon } from "./components/icons";
import { QuickAddProvider, useQuickAdd } from "./components/QuickAdd";
import Skeleton from "./components/Skeleton";
import { ToastProvider } from "./components/Toast";
import Wordmark from "./components/Wordmark";

// Route-level code splitting: each page loads only when visited.
const LandingPage = lazy(() => import("./pages/LandingPage"));
const LoginPage = lazy(() => import("./pages/LoginPage"));
const RegisterPage = lazy(() => import("./pages/RegisterPage"));
const ForgotPasswordPage = lazy(() => import("./pages/ForgotPasswordPage"));
const ResetPasswordPage = lazy(() => import("./pages/ResetPasswordPage"));
const StatusPage = lazy(() => import("./pages/StatusPage"));
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const SubjectsPage = lazy(() => import("./pages/SubjectsPage"));
const SubjectPage = lazy(() => import("./pages/SubjectPage"));
const TopicPage = lazy(() => import("./pages/TopicPage"));
const QuizPage = lazy(() => import("./pages/QuizPage"));
const ReviewPage = lazy(() => import("./pages/ReviewPage"));
const DocumentPage = lazy(() => import("./pages/DocumentPage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));

function NotFoundPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-transparent px-4">
      <h1 className="font-display text-6xl font-bold text-[#C3CCD8]">404</h1>
      <p className="mt-2 text-dust">This page doesn't exist.</p>
      <Link to="/" className="mt-4 font-medium text-blue hover:underline">
        Take me home
      </Link>
    </main>
  );
}

/** Visitors see the landing page; signed-in users go straight to the dashboard. */
function HomeGate() {
  const { user, initializing } = useAuth();
  if (initializing) {
    return (
      <div className="mx-auto max-w-7xl space-y-4 px-4 py-8 sm:px-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  return user ? <Navigate to="/dashboard" replace /> : <LandingPage />;
}

const NAV_ITEMS = [
  { to: "/dashboard", label: "Home", Icon: HomeIcon },
  { to: "/subjects", label: "Subjects", Icon: BookIcon },
  { to: "/review", label: "Review", Icon: ZapIcon },
];

function Layout() {
  const { signOut } = useAuth();
  const quickAdd = useQuickAdd();

  // The header is glass over content, not a hard bar — its edge only
  // sharpens once something is actually passing underneath it.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="min-h-screen bg-transparent">
      <header
        className={`sticky top-0 z-40 border-b bg-lamp/70 backdrop-blur-xl backdrop-saturate-150 transition-[border-color,box-shadow] duration-200 ${
          scrolled ? "border-edge shadow-[0_10px_24px_-18px_rgba(23,39,59,0.35)]" : "border-transparent"
        }`}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <Link to="/dashboard">
            <Wordmark />
          </Link>
          {/* desktop: navigation and account actions read as two distinct
              groups (a divider between them), not one flat row of seven
              things — each item now appears exactly once. */}
          <div className="hidden items-center text-sm sm:flex">
            <nav className="flex items-center gap-5">
              {NAV_ITEMS.map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  className={({ isActive }) =>
                    `font-medium transition ${isActive ? "text-blue" : "text-dust hover:text-ink"}`
                  }
                >
                  {n.label}
                </NavLink>
              ))}
            </nav>
            <div className="mx-4 h-5 w-px bg-edge" />
            <div className="flex items-center gap-1">
              <button
                onClick={() => quickAdd.open()}
                className="btn-marker mr-2 flex items-center gap-1.5 !py-1.5 !text-[13px]"
              >
                <PlusIcon className="h-3.5 w-3.5" />
                Add
              </button>
              <NavLink
                to="/settings"
                className={({ isActive }) => `btn-icon ${isActive ? "text-blue" : ""}`}
                title="Settings"
              >
                <GearIcon className="h-4 w-4" />
              </NavLink>
              <button onClick={signOut} className="btn-icon" title="Sign out">
                <LogOutIcon className="h-4 w-4" />
              </button>
            </div>
          </div>
          {/* mobile: settings + sign-out up top (Add lives in the FAB) */}
          <div className="flex items-center gap-1 sm:hidden">
            <NavLink
              to="/settings"
              className={({ isActive }) => `btn-icon ${isActive ? "text-blue" : ""}`}
              title="Settings"
            >
              <GearIcon className="h-5 w-5" />
            </NavLink>
            <button onClick={signOut} className="btn-icon" title="Sign out">
              <LogOutIcon className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      {/* extra bottom padding on mobile so the tab bar never covers content */}
      <main className="mx-auto max-w-7xl px-4 pt-6 pb-28 sm:px-6 sm:py-8">
        <Outlet />
      </main>

      {/* mobile: floating "add" action, independent of the tab bar's own
          3-column layout — sits just above it */}
      <button
        onClick={() => quickAdd.open()}
        aria-label="Add material"
        className="btn-marker fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 !rounded-full !p-3.5 sm:hidden"
      >
        <PlusIcon className="h-5 w-5" />
      </button>

      {/* mobile bottom tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-edge bg-lamp backdrop-blur-xl sm:hidden">
        <div className="mx-auto flex max-w-md items-stretch justify-around px-2 py-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))]">
          {NAV_ITEMS.map(({ to, label, Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex flex-1 flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] font-medium transition ${
                  isActive ? "text-blue" : "text-dust"
                }`
              }
            >
              <Icon className="h-5 w-5" />
              {label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<div className="p-8 text-sm text-dust/80">Loading…</div>}>
            <Routes>
              <Route path="/" element={<HomeGate />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/status" element={<StatusPage />} />
              <Route
                element={
                  <RequireAuth>
                    <QuickAddProvider>
                      <Layout />
                    </QuickAddProvider>
                  </RequireAuth>
                }
              >
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/subjects" element={<SubjectsPage />} />
                <Route path="/subjects/:subjectId" element={<SubjectPage />} />
                <Route path="/topics/:topicId" element={<TopicPage />} />
                <Route path="/quizzes/:quizId" element={<QuizPage />} />
                <Route path="/review" element={<ReviewPage />} />
                <Route path="/documents/:documentId" element={<DocumentPage />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Route>
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
