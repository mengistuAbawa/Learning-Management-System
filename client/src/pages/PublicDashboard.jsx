import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Award,
  BookOpen,
  CalendarCheck,
  ChartNoAxesCombined,
  Check,
  ClipboardCheck,
  GraduationCap,
  LockKeyhole,
  Menu,
  Play,
  ShieldCheck,
  Sparkles,
  Users,
  Video,
  X,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { LanguageSwitcher, useLanguage } from "../context/LanguageContext";

const platformFeatures = [
  {
    icon: BookOpen,
    title: "Courses and lessons",
    description:
      "Explore course content, work through lessons, and access learning materials in one place.",
    color: "text-indigo-300 bg-indigo-400/10 ring-indigo-300/10",
  },
  {
    icon: ClipboardCheck,
    title: "Quizzes and assignments",
    description:
      "Practice with assessments, submit assignments, and review grades and instructor feedback.",
    color: "text-cyan-300 bg-cyan-400/10 ring-cyan-300/10",
  },
  {
    icon: Video,
    title: "Live and recorded learning",
    description:
      "Join live classes, revisit course recordings, and stay connected with your class.",
    color: "text-violet-300 bg-violet-400/10 ring-violet-300/10",
  },
  {
    icon: ChartNoAxesCombined,
    title: "Progress and performance",
    description:
      "Follow course progress, assessment results, and attendance from your role-specific dashboard.",
    color: "text-emerald-300 bg-emerald-400/10 ring-emerald-300/10",
  },
  {
    icon: CalendarCheck,
    title: "Attendance and schedule",
    description:
      "Keep track of attendance, upcoming live classes, and learning activities.",
    color: "text-amber-300 bg-amber-400/10 ring-amber-300/10",
  },
  {
    icon: Award,
    title: "Certificates and milestones",
    description:
      "View earned certificates and celebrate completed learning milestones.",
    color: "text-rose-300 bg-rose-400/10 ring-rose-300/10",
  },
];

const roleWorkspaces = [
  {
    icon: GraduationCap,
    title: "For students",
    description:
      "Browse courses, continue lessons, take assessments, view feedback, and track your learning.",
    color: "text-indigo-300",
  },
  {
    icon: Users,
    title: "For instructors",
    description:
      "Manage course learning, teach live classes, review assessments, and follow student progress.",
    color: "text-cyan-300",
  },
  {
    icon: ShieldCheck,
    title: "For administrators",
    description:
      "Manage accounts and courses, review registrations, and monitor platform activity.",
    color: "text-emerald-300",
  },
];

const gettingStartedSteps = [
  {
    number: "01",
    title: "Create a student account",
    description:
      "Register with your name, email, and password. Public registration creates a student account.",
  },
  {
    number: "02",
    title: "Wait for approval",
    description:
      "New student registrations require administrator approval before you can sign in.",
  },
  {
    number: "03",
    title: "Sign in and start learning",
    description:
      "Use your registered email and password. LearnSphere opens the workspace for your account role.",
  },
];

function Brand() {
  return (
    <Link to="/" className="flex w-fit items-center gap-3" aria-label="LearnSphere home">
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-500 text-white shadow-lg shadow-indigo-950/40">
        <BookOpen className="h-5 w-5" aria-hidden="true" />
      </span>
      <span className="text-lg font-bold tracking-tight text-white">
        LearnSphere<span className="text-indigo-300">.</span>
      </span>
    </Link>
  );
}

export default function PublicDashboard() {
  const { t } = useLanguage();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <main className="min-h-screen overflow-hidden bg-slate-950 text-white">
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -left-48 top-24 h-[32rem] w-[32rem] rounded-full bg-indigo-600/10 blur-3xl" />
        <div className="absolute -right-48 top-[36rem] h-[32rem] w-[32rem] rounded-full bg-cyan-500/10 blur-3xl" />
      </div>

      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-slate-950/80 backdrop-blur-xl">
        <div className="mx-auto flex min-h-[72px] max-w-7xl flex-wrap items-center justify-between gap-x-5 gap-y-3 px-4 py-3 sm:px-8 lg:h-[72px] lg:flex-nowrap lg:py-0">
          <Brand />
          <nav aria-label="Main navigation" className="hidden items-center gap-7 lg:flex">
            <a href="#overview" className="text-sm text-slate-300 transition hover:text-white">{t("Overview")}</a>
            <a href="#features" className="text-sm text-slate-300 transition hover:text-white">{t("Platform")}</a>
            <a href="#getting-started" className="text-sm text-slate-300 transition hover:text-white">{t("How to use")}</a>
          </nav>
          <div className="hidden items-center gap-2 sm:gap-3 lg:flex">
            <LanguageSwitcher />
            <Link
              to="/login"
              className="rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/5 hover:text-white sm:px-4"
            >
              {t("Sign in")}
            </Link>
            <Link
              to="/register"
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-3.5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-950/40 transition hover:bg-indigo-400 sm:px-4"
            >
              {t("Get started")}
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          <button
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 text-slate-200 transition hover:bg-white/5 lg:hidden"
            aria-label={t(menuOpen ? "Close menu" : "Open menu")}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
          {menuOpen && (
            <div id="mobile-menu" className="basis-full pb-1 lg:hidden">
              <nav aria-label="Mobile navigation" className="grid gap-1">
                <a href="#overview" onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-2.5 text-sm text-slate-300 transition hover:bg-white/5 hover:text-white">{t("Overview")}</a>
                <a href="#features" onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-2.5 text-sm text-slate-300 transition hover:bg-white/5 hover:text-white">{t("Platform")}</a>
                <a href="#getting-started" onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-2.5 text-sm text-slate-300 transition hover:bg-white/5 hover:text-white">{t("How to use")}</a>
              </nav>
              <div className="mt-2 grid grid-cols-2 items-center gap-2 border-t border-white/[0.08] pt-3">
                <div className="col-span-2">
                  <LanguageSwitcher />
                </div>
                <Link
                  to="/login"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-xl border border-white/10 px-3 py-2.5 text-center text-sm font-semibold text-slate-200 transition hover:bg-white/5 hover:text-white"
                >
                  {t("Sign in")}
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMenuOpen(false)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-500 px-3 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-950/40 transition hover:bg-indigo-400"
                >
                  {t("Get started")}
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          )}
        </div>
      </header>

      <div className="relative">
        <section id="overview" className="mx-auto grid max-w-7xl items-center gap-12 px-5 pb-20 pt-16 sm:px-8 sm:pb-24 sm:pt-24 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16 lg:pt-28">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-300/15 bg-indigo-300/[0.07] px-3.5 py-2 text-xs font-semibold tracking-wide text-indigo-200">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {t("A clearer way to learn and teach")}
            </div>
            <h1 className="mt-7 text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
              {t("Learning has a place to")}
              <span className="block bg-gradient-to-r from-indigo-300 via-sky-300 to-cyan-200 bg-clip-text pb-2 text-transparent">
                {t("move forward.")}
              </span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-slate-300 sm:text-lg sm:leading-8">
              {t("LearnSphere brings courses, classes, assessments, and progress together—so students, instructors, and administrators can focus on what matters.")}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                to="/register"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3.5 text-sm font-bold text-slate-950 transition hover:bg-indigo-100"
              >
                {t("Create a student account")}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-5 py-3.5 text-sm font-semibold text-white transition hover:border-white/20 hover:bg-white/[0.08]"
              >
                <LockKeyhole className="h-4 w-4 text-slate-300" aria-hidden="true" />
                {t("Sign in to LearnSphere")}
              </Link>
            </div>
            <p className="mt-4 text-xs leading-5 text-slate-500">
              {t("New student accounts need administrator approval before sign-in.")}
            </p>
          </div>

          <div className="relative mx-auto w-full max-w-xl">
            <div className="absolute -inset-5 rounded-[2rem] bg-gradient-to-br from-indigo-500/15 via-transparent to-cyan-400/10 blur-2xl" aria-hidden="true" />
            <div className="relative rounded-[1.75rem] border border-white/10 bg-slate-900/80 p-4 shadow-2xl shadow-black/30 backdrop-blur sm:p-5">
              <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-1 pb-4">
                <div>
                  <p className="text-xs font-medium text-slate-400">{t("LEARNER WORKSPACE")}</p>
                  <h2 className="mt-1 text-lg font-semibold">{t("Your learning, in view")}</h2>
                </div>
                <span className="inline-flex items-center gap-2 rounded-full border border-emerald-300/15 bg-emerald-300/[0.07] px-3 py-1.5 text-xs font-medium text-emerald-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
                  {t("Role-based access")}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-white/[0.08] bg-slate-950/60 p-4">
                  <div className="flex items-center justify-between">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-400/10 text-indigo-300">
                      <BookOpen className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <ArrowUpRight className="h-4 w-4 text-slate-600" aria-hidden="true" />
                  </div>
                  <p className="mt-5 text-sm font-semibold">{t("Courses")}</p>
                  <p className="mt-1 text-xs leading-5 text-slate-400">{t("Lessons and materials together")}</p>
                </div>
                <div className="rounded-2xl border border-white/[0.08] bg-slate-950/60 p-4">
                  <div className="flex items-center justify-between">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-cyan-400/10 text-cyan-300">
                      <Activity className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <ArrowUpRight className="h-4 w-4 text-slate-600" aria-hidden="true" />
                  </div>
                  <p className="mt-5 text-sm font-semibold">{t("Progress")}</p>
                  <p className="mt-1 text-xs leading-5 text-slate-400">{t("Your learning activity at a glance")}</p>
                </div>
              </div>

              <div className="mt-3 rounded-2xl border border-white/[0.08] bg-slate-950/60 p-4 sm:p-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">{t("Learning journey")}</p>
                    <p className="mt-1 text-xs text-slate-400">{t("Tools for each step of the course")}</p>
                  </div>
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-violet-400/10 text-violet-300">
                    <Play className="h-4 w-4" aria-hidden="true" />
                  </span>
                </div>
                <div className="mt-5 flex items-center gap-2">
                  {["Learn", "Practice", "Review"].map((step, index) => (
                    <div className="flex min-w-0 flex-1 items-center gap-2" key={step}>
                      <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-semibold ${index === 0 ? "bg-indigo-400/15 text-indigo-200" : "bg-slate-800 text-slate-400"}`}>
                        {index === 0 ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : index + 1}
                      </span>
                      <span className="truncate text-xs text-slate-300">{t(step)}</span>
                      {index < 2 ? <span className="h-px min-w-2 flex-1 bg-slate-700" aria-hidden="true" /> : null}
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {[
                  { label: "Classes", icon: Video },
                  { label: "Assessments", icon: ClipboardCheck },
                  { label: "Achievements", icon: Award },
                ].map(({ label, icon: Icon }) => (
                  <span key={label} className="inline-flex items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs text-slate-300">
                    <Icon className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    {t(label)}
                  </span>
                ))}
              </div>
            </div>
            <p className="mt-4 text-center text-xs text-slate-500">
              {t("Progress and performance details are available after you sign in.")}
            </p>
          </div>
        </section>

        <section aria-label="Platform highlights" className="border-y border-white/[0.07] bg-white/[0.02]">
          <div className="mx-auto grid max-w-7xl gap-5 px-5 py-6 sm:grid-cols-3 sm:px-8">
            {[
              { label: "One connected platform", detail: "Learning, teaching, and management" },
              { label: "Workspaces for every role", detail: "Student, instructor, and administrator" },
              { label: "Progress you can follow", detail: "Courses, assessments, and attendance" },
            ].map((item) => (
              <div key={item.label} className="flex items-start gap-3 px-1 sm:px-4">
                <span className="mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-indigo-400/10 text-indigo-300">
                  <Check className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-white">{t(item.label)}</p>
                  <p className="mt-1 text-xs leading-5 text-slate-400">{t(item.detail)}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section id="features" className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-24">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-indigo-300">{t("The platform")}</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
              {t("Everything around learning, in one system.")}
            </h2>
            <p className="mt-4 leading-7 text-slate-400">
              {t("LearnSphere supports the full learning cycle—from course content and live teaching to feedback, attendance, and achievement.")}
            </p>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {platformFeatures.map(({ icon: Icon, title, description, color }) => (
              <article key={title} className="rounded-2xl border border-white/[0.08] bg-slate-900/50 p-5 transition hover:-translate-y-0.5 hover:border-white/[0.16] hover:bg-slate-900/80 sm:p-6">
                <span className={`grid h-11 w-11 place-items-center rounded-xl ring-1 ${color}`}>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="mt-5 text-base font-semibold">{t(title)}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-400">{t(description)}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="border-y border-white/[0.07] bg-gradient-to-b from-white/[0.025] to-transparent">
          <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-24">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-300">{t("Designed around your role")}</p>
              <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
                {t("The right tools for each learner in the system.")}
              </h2>
            </div>
            <div className="mt-9 grid gap-4 lg:grid-cols-3">
              {roleWorkspaces.map(({ icon: Icon, title, description, color }) => (
                <article key={title} className="rounded-2xl border border-white/[0.08] bg-slate-950/60 p-6">
                  <Icon className={`h-6 w-6 ${color}`} aria-hidden="true" />
                  <h3 className="mt-4 text-lg font-semibold">{t(title)}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-400">{t(description)}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="getting-started" className="mx-auto grid max-w-7xl gap-12 px-5 py-20 sm:px-8 sm:py-24 lg:grid-cols-[0.8fr_1.2fr]">
          <div className="max-w-lg">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-300">{t("Getting started")}</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
              {t("Your first steps are simple.")}
            </h2>
            <p className="mt-4 leading-7 text-slate-400">
              {t("Sign in with an approved account to reach your personal workspace. New to LearnSphere? Follow these steps to get started.")}
            </p>
            <Link to="/login" className="mt-7 inline-flex items-center gap-2 text-sm font-semibold text-indigo-300 transition hover:text-indigo-200">
              {t("Already have an account? Sign in")}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          <ol className="space-y-3">
            {gettingStartedSteps.map((step) => (
              <li key={step.number} className="flex gap-4 rounded-2xl border border-white/[0.08] bg-slate-900/50 p-5 sm:gap-5 sm:p-6">
                <span className="pt-0.5 font-mono text-sm font-semibold text-indigo-300">{step.number}</span>
                <div>
                  <h3 className="font-semibold">{t(step.title)}</h3>
                  <p className="mt-1.5 text-sm leading-6 text-slate-400">{t(step.description)}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="mx-auto max-w-7xl px-5 pb-20 sm:px-8 sm:pb-24">
          <div className="relative overflow-hidden rounded-3xl border border-indigo-300/15 bg-gradient-to-br from-indigo-500/15 via-slate-900 to-cyan-500/[0.08] p-7 sm:p-10 lg:flex lg:items-center lg:justify-between lg:gap-10">
            <div className="absolute -right-20 -top-32 h-72 w-72 rounded-full bg-indigo-400/10 blur-3xl" aria-hidden="true" />
            <div className="relative max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-indigo-200">{t("Ready when you are")}</p>
              <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
                {t("Start your next learning chapter.")}
              </h2>
              <p className="mt-3 text-sm leading-6 text-slate-300">
                {t("Create a student account or sign in to continue to your LearnSphere workspace.")}
              </p>
            </div>
            <div className="relative mt-6 flex shrink-0 flex-wrap gap-3 lg:mt-0">
              <Link to="/register" className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-indigo-100">
                {t("Create account")}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link to="/login" className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/[0.1]">
                {t("Sign in")}
                <LockKeyhole className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        <footer className="border-t border-white/[0.08]">
          <div className="mx-auto flex max-w-7xl flex-col gap-5 px-5 py-7 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <Brand />
            <p>© {new Date().getFullYear()} LearnSphere LMS. {t("Learn. Grow. Achieve.")}</p>
            <a href="#overview" className="inline-flex items-center gap-2 transition hover:text-slate-300">
              {t("Back to top")}
              <ArrowDown className="h-4 w-4 rotate-180" aria-hidden="true" />
            </a>
          </div>
        </footer>
      </div>
    </main>
  );
}
