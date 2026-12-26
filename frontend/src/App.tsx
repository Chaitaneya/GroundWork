import { lazy, Suspense, useEffect, type CSSProperties } from "react";
import { BrowserRouter, Link, NavLink, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider, RequireAuth, useAuth } from "./auth";
import { Logo, Reading } from "./brand";
import { BookIcon, FileIcon, GearIcon, HomeIcon, LogOutIcon, PlusIcon, ZapIcon } from "./components/icons";
import { QuickAddProvider, useQuickAdd } from "./components/QuickAdd";
import { ToastProvider } from "./components/Toast";

// Route-level code splitting: each page loads only when visited.
const LoginPage = lazy(() => import("./pages/LoginPage"));
const RegisterPage = lazy(() => import("./pages/RegisterPage"));
const ForgotPasswordPage = lazy(() => import("./pages/ForgotPasswordPage"));
const ResetPasswordPage = lazy(() => import("./pages/ResetPasswordPage"));
const StatusPage = lazy(() => import("./pages/StatusPage"));
const inside = {
  Dashboard: () => import("./pages/DashboardPage"),
  Subjects: () => import("./pages/SubjectsPage"),
  Subject: () => import("./pages/SubjectPage"),
  Topic: () => import("./pages/TopicPage"),
  Quiz: () => import("./pages/QuizPage"),
  Review: () => import("./pages/ReviewPage"),
  Document: () => import("./pages/DocumentPage"),
  Settings: () => import("./pages/SettingsPage"),
};
const DashboardPage = lazy(inside.Dashboard);
const SubjectsPage = lazy(inside.Subjects);
const SubjectPage = lazy(inside.Subject);
const TopicPage = lazy(inside.Topic);
const QuizPage = lazy(inside.Quiz);
const ReviewPage = lazy(inside.Review);
const DocumentPage = lazy(inside.Document);
const SettingsPage = lazy(inside.Settings);

function NotFoundPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center p-6 text-center">
      <Logo />
      <h1 className="mt-10 text-title font-bold">
        This page is <span className="chip-missing !text-[1em]">not in our PDF</span>
      </h1>
      <p className="mt-3 text-body">The address may have changed, or the link has a typo.</p>
      <a href="/" className="btn btn-primary mt-7">
        Go to the first page
      </a>
    </main>
  );
}

/** The PDF tool at "/" is a separate, prerendered page, so a link to it from
 *  in here has to be a full page load. */
function ToTool() {
  useEffect(() => window.location.assign("/"), []);
  return null;
}

const Waiting = () => (
  <div className="flex min-h-[60dvh] items-center justify-center" role="status" aria-label="Loading">
    <Reading />
  </div>
);

const TABS = [
  { to: "/dashboard", label: "Home", Icon: HomeIcon },
  { to: "/subjects", label: "Subjects", Icon: BookIcon },
  { to: "/review", label: "Review", Icon: ZapIcon },
];

function Layout() {
  const { signOut } = useAuth();
  const quickAdd = useQuickAdd();
  const { pathname } = useLocation();
  // Once the first screen is up, fetch the rest, so the next click is instant.
  useEffect(() => {
    const timer = setTimeout(() => Object.values(inside).forEach((load) => load().catch(() => {})), 1200);
    return () => clearTimeout(timer);
  }, []);
  const at = pathname.startsWith("/dashboard") ? 0 : pathname.startsWith("/review") ? 2 : pathname.startsWith("/settings") ? -1 : 1;

  return (
    <div className="min-h-dvh">
      <header className="topbar mx-auto max-w-[80rem] gap-6">
        <Link to="/dashboard" aria-label="GroundWork library" className="flex transition-transform duration-300 ease-quick active:scale-95">
          <Logo />
        </Link>
        <nav aria-label="Library" className="segments w-[17.5rem] max-md:hidden" data-none={at < 0 ? "" : undefined} style={{ "--n": 3, "--i": Math.max(at, 0) } as CSSProperties}>
          {TABS.map((t, i) => (
            <Link key={t.to} to={t.to} aria-current={i === at ? "page" : undefined} className="segment">
              {t.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <a href="/" className="btn btn-sm btn-quiet mr-1 max-sm:!w-9 max-sm:!px-0" aria-label="Open a PDF without saving it">
            <FileIcon className="h-4 w-4 sm:-ml-0.5" />
            <span className="max-sm:hidden">Open a PDF</span>
          </a>
          <button type="button" onClick={() => quickAdd.open()} className="btn btn-sm btn-primary mr-1 max-md:hidden">
            <PlusIcon className="-ml-1 h-4 w-4" />
            Add
          </button>
          <NavLink to="/settings" className={({ isActive }) => `btn-icon ${isActive ? "bg-well text-ink" : ""}`} aria-label="Settings" title="Settings">
            <GearIcon className="h-5 w-5" />
          </NavLink>
          <button type="button" onClick={signOut} className="btn-icon max-md:hidden" aria-label="Sign out" title="Sign out">
            <LogOutIcon className="h-5 w-5" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[80rem] px-3 pt-2 pb-32 sm:px-5 md:pb-16">
        <Suspense fallback={<Waiting />}>
          <Outlet />
        </Suspense>
      </main>

      <nav aria-label="Library" className="material fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] z-30 mx-auto flex max-w-md items-center gap-1 rounded-full p-1.5 md:hidden">
        {TABS.map(({ to, label, Icon }, i) => (
          <Link
            key={to}
            to={to}
            aria-current={i === at ? "page" : undefined}
            className="flex h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[0.6875rem] font-semibold text-quiet transition-[background-color,color,transform] duration-200 active:scale-95 aria-[current]:bg-well aria-[current]:text-ink"
          >
            <Icon className="h-5 w-5" />
            {label}
          </Link>
        ))}
        <button type="button" onClick={() => quickAdd.open()} aria-label="Add material" className="btn btn-primary !h-12 !w-12 !px-0">
          <PlusIcon className="h-5 w-5" />
        </button>
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<Waiting />}>
            <Routes>
              <Route path="/" element={<ToTool />} />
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
                <Route path="/settings" element={<SettingsPage />} />
              </Route>
              {/* A document fills the screen, like a PDF in the open tool. */}
              <Route
                path="/documents/:documentId"
                element={
                  <RequireAuth>
                    <DocumentPage />
                  </RequireAuth>
                }
              />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
