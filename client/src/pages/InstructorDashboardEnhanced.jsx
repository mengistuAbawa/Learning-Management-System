import { useEffect, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  LayoutGrid,
  Loader,
  LogOut,
  Users,
  UserRound,
  Clock,
  Search,
  Download,
  Edit2,
  PlusCircle,
  Menu,
  CalendarDays,
  FileText,
  GraduationCap,
  Video,
  X,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getAnalyticsOverview } from "../services/analyticsService";
import api from "../services/api";
import CourseVideoRecorder from "../components/CourseVideoRecorder";
import CourseMaterialManager from "../components/CourseMaterialManager";
import DashboardSidebar from "../components/DashboardSidebar";
import DashboardThemeToggle from "../components/DashboardThemeToggle";
import NotificationBell from "../components/NotificationBell";

export default function InstructorDashboardEnhanced() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [courses, setCourses] = useState([]);
  const [liveClasses, setLiveClasses] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [pendingSubmissions, setPendingSubmissions] = useState([]);
  const [showStudentCoursePicker, setShowStudentCoursePicker] = useState(false);
  const [showCourseVideoModal, setShowCourseVideoModal] = useState(false);
  const [showCourseMaterialModal, setShowCourseMaterialModal] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [quickActionError, setQuickActionError] = useState("");
  const [liveClassActionError, setLiveClassActionError] = useState("");
  const [startingLiveClassId, setStartingLiveClassId] = useState(null);
  const [courseSearch, setCourseSearch] = useState("");
  const [courseStatusFilter, setCourseStatusFilter] = useState("all");
  const [darkTheme, setDarkTheme] = useState(
    () => localStorage.getItem("learnsphere-instructor-theme") === "dark"
  );

  const firstName = user?.full_name?.trim().split(/\s+/)[0] || "Instructor";

  useEffect(() => {
    async function loadDashboardData() {
      try {
        setLoading(true);
        setError("");

        // Load instructor courses
        try {
          const response = await api.get("/courses");
          setCourses(response.data.courses || []);
        } catch {
          setCourses([]);
        }

        try {
          const response = await api.get("/live-classes");
          setLiveClasses(response.data.classes || []);
        } catch {
          setLiveClasses([]);
        }

        // Load analytics
        try {
          const analyticsData = await getAnalyticsOverview();
          setAnalytics(analyticsData);
        } catch {
          setAnalytics(null);
        }

        // Load pending submissions
        try {
          const response = await api.get("/assignments/submissions/pending", {
            params: { limit: 10 },
          });
          setPendingSubmissions(response.data.submissions || []);
        } catch {
          setPendingSubmissions([]);
        }
      } catch (err) {
        setError(
          err.response?.data?.message ||
            "Failed to load dashboard data. Please refresh the page.",
        );
      } finally {
        setLoading(false);
      }
    }

    loadDashboardData();
  }, []);

  useEffect(() => {
    localStorage.setItem(
      "learnsphere-instructor-theme",
      darkTheme ? "dark" : "light"
    );
  }, [darkTheme]);

  useEffect(() => {
    if (!showCourseVideoModal) return undefined;
    function closeOnEscape(event) {
      if (event.key === "Escape") setShowCourseVideoModal(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [showCourseVideoModal]);

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  async function openLiveClass(liveClass) {
    setLiveClassActionError("");
    setStartingLiveClassId(String(liveClass.id));
    try {
      if (liveClass.status === "scheduled") {
        await api.post(`/live-classes/${liveClass.id}/start`);
      }
      navigate(`/live-classes/${liveClass.id}/room`);
    } catch (actionError) {
      setLiveClassActionError(
        actionError.response?.data?.message ||
          "The live class could not be opened. Try again from the live classes page."
      );
    } finally {
      setStartingLiveClassId(null);
    }
  }

  function handleSidebarAction(action) {
    if (action === "video-lessons") {
      setShowCourseVideoModal(true);
    }
  }

  function downloadReports() {
    setQuickActionError("");
    if (!analytics) {
      setQuickActionError("Instructor analytics are not available to export right now.");
      return;
    }

    const rows = [
      ["Report section", "Metric", "Value"],
      ...Object.entries(analytics.summary || {}).map(([key, value]) => [
        "Summary",
        key,
        value ?? "",
      ]),
      ["Courses", "Course", "Status", "Students", "Completed enrollments", "Quiz attempts", "Average quiz percentage", "Assignment submissions", "Graded submissions", "Awaiting grade"],
      ...(analytics.courses || []).map((course) => [
        "Course",
        course.title,
        course.status,
        course.enrollment_count,
        course.completed_enrollments,
        course.quiz_attempts,
        course.average_quiz_percentage ?? "",
        course.total_submissions,
        course.graded_submissions,
        course.awaiting_grade,
      ]),
      ["Monthly activity", "Month", "Quiz attempts", "Assignment submissions", "Assignments graded"],
      ...(analytics.activityByMonth || []).map((month) => [
        "Month",
        month.month,
        month.quiz_attempts,
        month.assignment_submissions,
        month.assignments_graded,
      ]),
    ];

    const csv = rows
      .map((row) =>
        row
          .map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`)
          .join(",")
      )
      .join("\r\n");
    const file = new Blob(["\uFEFF", csv], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = `instructor-report-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  function openStudentManagement() {
    setQuickActionError("");
    if (courses.length === 0) {
      navigate("/courses");
      return;
    }
    if (courses.length === 1) {
      navigate(`/courses/${courses[0].id}/enrollments`);
      return;
    }
    setShowStudentCoursePicker((current) => !current);
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Loader className="h-12 w-12 animate-spin text-indigo-600" />
          <p className="text-slate-600">Loading your dashboard...</p>
        </div>
      </div>
    );
  }

  const summary = analytics?.summary || {};
  const totalStudents = Number(summary.totalStudents) || 0;
  const instructorLiveClasses = liveClasses
    .filter(
      (liveClass) =>
        liveClass.can_manage && ["scheduled", "live"].includes(liveClass.status)
    )
    .sort(
      (first, second) =>
        Number(second.status === "live") - Number(first.status === "live") ||
        new Date(first.scheduled_at) - new Date(second.scheduled_at)
    )
    .slice(0, 3);
  const activityByMonth = analytics?.activityByMonth || [];
  const maxMonthlyActivity = Math.max(
    1,
    ...activityByMonth.map((month) =>
      Number(month.quiz_attempts || 0) +
      Number(month.assignment_submissions || 0) +
      Number(month.assignments_graded || 0)
    )
  );
  const visibleCourses = courses.filter((course) => {
    const matchesSearch = course.title
      ?.toLowerCase()
      .includes(courseSearch.trim().toLowerCase());
    const matchesStatus =
      courseStatusFilter === "all" || course.status === courseStatusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div
      className={`role-dashboard min-h-screen bg-slate-50 ${
        darkTheme ? "role-dashboard-dark" : ""
      }`}
    >
      <div className="mx-auto flex min-h-screen max-w-[1600px]">
        <DashboardSidebar
          role="instructor"
          responsive
          mobileOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          collapsed={sidebarCollapsed}
          onToggleCollapsed={() => setSidebarCollapsed((current) => !current)}
          onAction={handleSidebarAction}
          counts={{ pendingGrading: summary.pendingGradingTotal }}
        />
        <div className="min-w-0 flex-1">
      <header className="dashboard-topbar sticky top-0 z-20 border-b border-slate-200 bg-white shadow-sm">
        <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6 lg:px-8">
          <button
            type="button"
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            aria-label="Open instructor navigation"
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen(true)}
          >
            <Menu className="h-5 w-5" />
          </button>
          <Link to="/instructor-dashboard" className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 to-indigo-700">
              <BookOpen className="h-5 w-5 text-white" />
            </div>
            <span className="hidden text-lg font-bold text-slate-900 sm:inline">
              Instructor Portal
            </span>
          </Link>

          <div className="flex-1 max-w-md hidden sm:flex">
            <div className="relative w-full">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                placeholder="Search courses..."
                value={courseSearch}
                onChange={(event) => setCourseSearch(event.target.value)}
                aria-label="Search your courses"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-10 pr-4 text-sm placeholder-slate-500 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-4">
            <Link
              to="/live-classes"
              className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 md:inline-flex"
            >
              Live classes
            </Link>
            <NotificationBell light />

            <DashboardThemeToggle
              darkTheme={darkTheme}
              onToggle={() => setDarkTheme((theme) => !theme)}
            />

            <div className="hidden h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-slate-200 bg-gradient-to-br from-indigo-400 to-indigo-600 sm:flex">
              {user?.avatar_url ? (
                <img
                  src={user.avatar_url}
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                <UserRound className="h-5 w-5 text-white" />
              )}
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="hidden sm:flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100 transition"
            >
              <LogOut className="h-4 w-4" />
              Logout
            </button>
          </div>
        </div>
      </header>

        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {/* Error Alert */}
        {error && (
          <div
            role="alert"
            className="mb-6 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Welcome & Stats Header */}
        <div className="mb-8">
          <div className="rounded-xl border border-slate-200 bg-gradient-to-r from-indigo-600 to-indigo-700 p-6 text-white shadow-lg">
            <h1 className="text-3xl font-bold">Welcome {firstName}!</h1>
            <p className="mt-2 text-indigo-100">
              Manage your courses and track student progress
            </p>
            <Link
              to="/courses"
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-indigo-600 hover:bg-indigo-50 transition"
            >
              <PlusCircle className="h-4 w-4" />
              Create New Course
            </Link>
            <button
              type="button"
              onClick={() => setShowCourseVideoModal(true)}
              className="mt-4 ml-2 inline-flex items-center gap-2 rounded-lg border border-white/40 bg-indigo-800 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-900 transition"
            >
              <Video className="h-4 w-4" />
              Course video recordings
            </button>
            <button
              type="button"
              onClick={() => setShowCourseMaterialModal(true)}
              className="mt-4 ml-2 inline-flex items-center gap-2 rounded-lg border border-white/40 bg-white px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 transition"
            >
              <FileText className="h-4 w-4" />
              Upload course materials
            </button>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {[
              {
                label: "Total Courses",
                value: summary.totalCourses ?? courses.length,
                icon: BookOpen,
                color: "from-blue-100 to-blue-200 text-blue-600",
              },
              {
                label: "Unique Students",
                value: totalStudents,
                icon: Users,
                color: "from-indigo-100 to-indigo-200 text-indigo-600",
              },
              {
                label: "Total Enrollments",
                value: summary.totalEnrollments ?? 0,
                icon: GraduationCap,
                color: "from-violet-100 to-violet-200 text-violet-600",
              },
              {
                label: "Pending Grading",
                value: summary.pendingGradingTotal ?? pendingSubmissions.length,
                icon: Clock,
                color: "from-orange-100 to-orange-200 text-orange-600",
              },
              {
                label: "Upcoming Classes",
                value: summary.upcomingClasses ?? 0,
                icon: CalendarDays,
                color: "from-emerald-100 to-emerald-200 text-emerald-600",
              },
            ].map((stat) => {
              const Icon = stat.icon;
              return (
                <div
                  key={stat.label}
                  className={`rounded-xl border border-slate-200 bg-gradient-to-br ${stat.color} p-5 shadow-sm sm:p-6`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-slate-600">
                        {stat.label}
                      </p>
                      <p className="mt-2 text-3xl font-bold">{stat.value}</p>
                    </div>
                    <Icon className="h-8 w-8 shrink-0 opacity-50" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <section
          aria-labelledby="instructor-activity-heading"
          className="mb-8 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2
                id="instructor-activity-heading"
                className="font-bold text-slate-900"
              >
                Teaching activity
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Quiz attempts, submissions, and grading by month
              </p>
            </div>
            <Link
              to="/analytics"
              className="text-sm font-semibold text-indigo-700 hover:text-indigo-800"
            >
              View analytics
            </Link>
          </div>
          {activityByMonth.length === 0 ? (
            <p className="mt-6 text-sm text-slate-500">
              Monthly teaching activity will appear here as students work.
            </p>
          ) : (
            <>
              <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-600">
                <span className="inline-flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-sm bg-cyan-600" />
                  Quiz attempts
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />
                  Submissions
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" />
                  Graded
                </span>
              </div>
              <div className="mt-4 grid grid-cols-6 gap-2 sm:grid-cols-12 sm:gap-3">
                {activityByMonth.map((month) => {
                  const quizAttempts = Number(month.quiz_attempts) || 0;
                  const submissions = Number(month.assignment_submissions) || 0;
                  const graded = Number(month.assignments_graded) || 0;
                  const monthLabel = new Date(
                    `${month.month}-01T00:00:00`
                  ).toLocaleDateString(undefined, { month: "short" });
                  const bars = [
                    { value: quizAttempts, color: "bg-cyan-600" },
                    { value: submissions, color: "bg-amber-500" },
                    { value: graded, color: "bg-emerald-600" },
                  ];

                  return (
                    <div
                      key={month.month}
                      className="flex min-w-0 flex-col items-center"
                      title={`${month.month}: ${quizAttempts} quiz attempts, ${submissions} submissions, ${graded} graded`}
                    >
                      <div className="flex h-28 w-full items-end justify-center gap-0.5 border-b border-slate-200 sm:h-32 sm:gap-1">
                        {bars.map((bar, index) => (
                          <span
                            key={index}
                            aria-hidden="true"
                            className={`w-[28%] rounded-t ${bar.color}`}
                            style={{
                              height: `${Math.max(
                                bar.value ? 5 : 0,
                                (bar.value / maxMonthlyActivity) * 100
                              )}%`,
                            }}
                          />
                        ))}
                      </div>
                      <span className="mt-2 text-[10px] text-slate-500">
                        {monthLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>

        <section
          aria-labelledby="instructor-live-classes-heading"
          className="mb-8 rounded-xl border border-cyan-200 bg-cyan-50/60 p-5 shadow-sm sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="rounded-lg bg-cyan-100 p-2 text-cyan-800">
                <Video className="h-5 w-5" />
              </span>
              <div>
                <h2
                  id="instructor-live-classes-heading"
                  className="font-bold text-slate-900"
                >
                  Live teaching
                </h2>
                <p className="text-sm text-slate-600">
                  Start a session or manage your class schedule.
                </p>
              </div>
            </div>
            <Link
              to="/live-classes"
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-700 px-3 py-2 text-sm font-semibold text-white hover:bg-cyan-800"
            >
              <CalendarDays className="h-4 w-4" />
              Schedule a class
            </Link>
          </div>
          {liveClassActionError && (
            <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {liveClassActionError}
            </p>
          )}
          {instructorLiveClasses.length === 0 ? (
            <p className="mt-5 rounded-lg border border-dashed border-cyan-200 bg-white/70 p-4 text-sm text-slate-600">
              No upcoming or active classes. Schedule one to meet your students live.
            </p>
          ) : (
            <ul className="mt-5 space-y-3">
              {instructorLiveClasses.map((liveClass) => (
                <li
                  key={liveClass.id}
                  className="flex flex-col gap-3 rounded-lg border border-cyan-100 bg-white p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-slate-900">
                        {liveClass.title}
                      </h3>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                          liveClass.status === "live"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-cyan-100 text-cyan-800"
                        }`}
                      >
                        {liveClass.status === "live" ? "Live now" : "Scheduled"}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-sm text-slate-600">
                      {liveClass.course_title} · {new Date(liveClass.scheduled_at).toLocaleString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void openLiveClass(liveClass)}
                    disabled={startingLiveClassId !== null}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-cyan-700 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-800 disabled:cursor-wait disabled:opacity-60"
                  >
                    <Video className="h-4 w-4" />
                    {startingLiveClassId === String(liveClass.id)
                      ? "Opening..."
                      : liveClass.status === "live"
                        ? "Open class"
                        : "Start class"}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Main Content */}
        <div className="grid gap-8 lg:grid-cols-3">
          {/* Left Column */}
          <div className="lg:col-span-2">
            {/* Your Courses */}
            <section className="mb-8">
              <div className="mb-5 flex items-center justify-between">
                <h2 className="text-xl font-bold text-slate-900">
                  Your Courses
                </h2>
                <select
                  aria-label="Filter courses by publication status"
                  value={courseStatusFilter}
                  onChange={(event) => setCourseStatusFilter(event.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600"
                >
                  <option value="all">All</option>
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                  <option value="archived">Archived</option>
                </select>
              </div>

              {visibleCourses.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
                  <LayoutGrid className="mx-auto h-12 w-12 text-slate-300 mb-3" />
                  <p className="text-slate-600">
                    {courses.length === 0
                      ? "No courses yet"
                      : "No courses match the selected filters."}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {visibleCourses.map((course) => (
                    <div
                      key={course.id}
                      className="flex items-center justify-between rounded-lg border border-slate-200 bg-white p-4 hover:border-cyan-300 hover:shadow-md transition"
                    >
                      <div className="flex-1">
                        <h3 className="font-semibold text-slate-900">
                          {course.title}
                        </h3>
                        <div className="mt-2 flex items-center gap-4 text-sm text-slate-600">
                          <span className="flex items-center gap-1">
                            <Users className="h-4 w-4" />
                            {course.enrollment_count || 0} students
                          </span>
                          <span className="flex items-center gap-1">
                            <CheckCircle2 className="h-4 w-4" />
                            {course.lesson_count ?? course.total_lessons ?? 0} lessons
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-semibold ${
                            course.status === "published"
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-amber-100 text-amber-700"
                          }`}
                        >
                          {course.status}
                        </span>
                        <Link
                          to={`/courses/${course.id}/learn`}
                          aria-label={`Manage ${course.title} course content`}
                          className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100"
                        >
                          Manage
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Pending Submissions */}
            <section>
              <h2 className="mb-5 text-xl font-bold text-slate-900">
                Submissions to Review
              </h2>

              {pendingSubmissions.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
                  <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500 mb-3" />
                  <p className="text-slate-600">All caught up!</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {pendingSubmissions.map((submission) => (
                    <div
                      key={submission.id}
                      className="flex items-center justify-between rounded-lg border border-slate-200 bg-white p-4 hover:border-cyan-300 transition"
                    >
                      <div>
                        <p className="text-sm text-slate-600">
                          {submission.student_name}
                        </p>
                        <h3 className="mt-1 font-semibold text-slate-900">
                          {submission.assignment_title}
                        </h3>
                        <p className="text-xs text-slate-500">
                          from {submission.course_title}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Link
                          to={`/courses/${submission.course_id}/assignments`}
                          className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                        >
                          Review
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right Sidebar */}
          <aside className="space-y-6">
            {/* Recent teaching activity */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="mb-4 font-bold text-slate-900">
                Recent teaching activity
              </h3>
              {(analytics?.recentActivity || []).length === 0 ? (
                <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
                  No course activity has been recorded yet.
                </p>
              ) : (
                <ul className="space-y-3">
                  {analytics.recentActivity.slice(0, 5).map((activity, index) => (
                    <li key={`${activity.type}-${activity.activity_at}-${index}`} className="rounded-lg bg-slate-50 p-3">
                      <p className="text-sm font-semibold text-slate-900">{activity.title}</p>
                      <p className="mt-1 text-xs text-slate-600">
                        {activity.course_title} · {activity.type.replaceAll("_", " ")}
                      </p>
                      <time className="mt-1 block text-xs text-slate-500" dateTime={activity.activity_at}>
                        {new Date(activity.activity_at).toLocaleString()}
                      </time>
                    </li>
                  ))}
                </ul>
              )}
              <Link to="/analytics" className="mt-4 block text-sm font-semibold text-indigo-700 hover:underline">
                View teaching analytics
              </Link>
            </div>

            {/* Performance Stats */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="mb-4 font-bold text-slate-900">Performance</h3>
              {(summary.averageQuizPerformance === null &&
                summary.courseCompletionRate === undefined &&
                summary.averageGradePercentage === null) ? (
                <p className="text-sm text-slate-600">
                  Performance metrics will appear after learners submit work.
                </p>
              ) : (
                <div className="space-y-4">
                {[
                  { label: "Average quiz performance", value: summary.averageQuizPerformance },
                  { label: "Course completion rate", value: summary.courseCompletionRate },
                  { label: "Average assignment grade", value: summary.averageGradePercentage },
                ].filter((stat) => stat.value !== null && stat.value !== undefined).map((stat) => (
                  <div key={stat.label}>
                    <div className="mb-1 flex items-center justify-between text-sm">
                      <span className="text-slate-600">{stat.label}</span>
                      <span className="font-semibold text-slate-900">
                        {stat.value}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-cyan-600"
                        style={{ width: `${Math.max(0, Math.min(100, Number(stat.value) || 0))}%` }}
                      />
                    </div>
                  </div>
                ))}
                </div>
              )}
            </div>

            {/* Quick Actions */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="mb-4 font-bold text-slate-900">Quick Actions</h3>
              {quickActionError && (
                <p role="alert" className="mb-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
                  {quickActionError}
                </p>
              )}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => navigate("/courses")}
                  className="w-full flex items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-slate-600 hover:bg-slate-50 transition"
                >
                  <Edit2 className="h-4 w-4" />
                  Edit Courses
                </button>
                <button
                  type="button"
                  onClick={downloadReports}
                  className="w-full flex items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-slate-600 hover:bg-slate-50 transition"
                >
                  <Download className="h-4 w-4" />
                  Download Reports
                </button>
                <button
                  type="button"
                  onClick={openStudentManagement}
                  aria-expanded={showStudentCoursePicker}
                  className="w-full flex items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-slate-600 hover:bg-slate-50 transition"
                >
                  <Users className="h-4 w-4" />
                  Manage Students
                </button>
                {showStudentCoursePicker && (
                  <div className="rounded-lg border border-slate-200 p-3">
                    <label
                      htmlFor="manage-students-course"
                      className="mb-2 block text-xs font-medium text-slate-600"
                    >
                      Choose a course
                    </label>
                    <select
                      id="manage-students-course"
                      defaultValue=""
                      onChange={(event) => {
                        if (event.target.value) {
                          navigate(
                            `/courses/${event.target.value}/enrollments`
                          );
                        }
                      }}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
                    >
                      <option value="" disabled>
                        Select one of your courses
                      </option>
                      {courses.map((course) => (
                        <option key={course.id} value={course.id}>
                          {course.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>
          </aside>
        </div>

        {/* Footer */}
        <footer className="mt-12 border-t border-slate-200 pt-6 text-center text-sm text-slate-500">
          <p>
            © {new Date().getFullYear()} Instructor Portal. All rights reserved.
          </p>
        </footer>
        </main>
      </div>
      </div>

      {showCourseVideoModal && (
        <div
          className="fixed inset-0 z-50 flex justify-center overflow-y-auto bg-slate-950/60 p-3 sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setShowCourseVideoModal(false);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="course-video-dialog-title"
            className="my-auto w-full max-w-6xl"
          >
            <div className="mb-2 flex items-center justify-between rounded-lg bg-white px-4 py-3 shadow-lg">
              <h2
                id="course-video-dialog-title"
                className="font-semibold text-slate-900"
              >
                Course video recordings
              </h2>
              <button
                type="button"
                onClick={() => setShowCourseVideoModal(false)}
                aria-label="Close course video recordings"
                className="rounded-md p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <CourseVideoRecorder courses={courses} />
          </section>
        </div>
      )}
      {showCourseMaterialModal && (
        <div
          className="fixed inset-0 z-50 flex justify-center overflow-y-auto bg-slate-950/60 p-3 sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setShowCourseMaterialModal(false);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="course-material-dialog-title"
            className="my-auto w-full max-w-4xl"
          >
            <div className="mb-2 flex items-center justify-between rounded-lg bg-white px-4 py-3 shadow-lg">
              <h2
                id="course-material-dialog-title"
                className="font-semibold text-slate-900"
              >
                Upload course materials
              </h2>
              <button
                type="button"
                onClick={() => setShowCourseMaterialModal(false)}
                aria-label="Close course materials"
                className="rounded-md p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <CourseMaterialManager courses={courses} />
          </section>
        </div>
      )}
    </div>
  );
}
