import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  CalendarDays,
  Check,
  ClipboardCheck,
  Download,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import {
  closeAttendanceSession,
  createAttendanceSession,
  downloadAttendanceReport,
  getAttendanceAnalytics,
  getAttendanceAudit,
  getAttendancePolicies,
  getAttendanceSessions,
  getCourseAttendance,
  getCorrectionRequests,
  getMyAttendance,
  getSessionStudents,
  getStudentAttendance,
  markAttendance,
  markBulkAttendance,
  reviewCorrectionRequest,
  saveAttendancePolicy,
  startAttendanceSession,
  submitCorrectionRequest,
  updateAttendance,
} from "../services/attendanceService";

const STATUSES = ["present", "absent", "late", "excused"];

function messageFrom(error) {
  return error?.response?.data?.message || error?.message || "Request failed.";
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

function Panel({ title, icon: Icon, children, action }) {
  const { t } = useLanguage();
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          {Icon ? <Icon className="h-5 w-5 text-indigo-600" aria-hidden="true" /> : null}
          {t(title)}
        </h2>
        {action}
      </header>
      {children}
    </section>
  );
}

function StatCard({ title, value, detail, icon: Icon }) {
  const { t } = useLanguage();
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{t(title)}</p>
          <p className="mt-2 text-3xl font-bold text-slate-900">{value}</p>
          {detail ? <p className="mt-1 text-xs text-slate-500">{detail}</p> : null}
        </div>
        <span className="rounded-xl bg-indigo-50 p-3 text-indigo-700">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
      </div>
    </article>
  );
}

function Notice({ error, success }) {
  const { t } = useLanguage();
  if (!error && !success) return null;
  return (
    <p
      role={error ? "alert" : "status"}
      className={`rounded-lg border px-4 py-3 text-sm ${
        error
          ? "border-rose-200 bg-rose-50 text-rose-800"
          : "border-emerald-200 bg-emerald-50 text-emerald-800"
      }`}
    >
      {t(error || success)}
    </p>
  );
}

function StatusBadge({ status }) {
  const { t } = useLanguage();
  const styles = {
    present: "bg-emerald-100 text-emerald-800",
    absent: "bg-rose-100 text-rose-800",
    late: "bg-amber-100 text-amber-800",
    excused: "bg-sky-100 text-sky-800",
    scheduled: "bg-slate-100 text-slate-700",
    open: "bg-indigo-100 text-indigo-800",
    closed: "bg-slate-200 text-slate-700",
    pending: "bg-amber-100 text-amber-800",
    approved: "bg-emerald-100 text-emerald-800",
    rejected: "bg-rose-100 text-rose-800",
  };
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${styles[status] || "bg-slate-100 text-slate-700"}`}>
      {t(status)}
    </span>
  );
}

function StudentAttendance() {
  const { t } = useLanguage();
  const [attendance, setAttendance] = useState({ courses: [], history: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [selected, setSelected] = useState(null);
  const [requestedStatus, setRequestedStatus] = useState("present");
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setAttendance(await getMyAttendance());
    } catch (requestError) {
      setError(messageFrom(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    async function initialLoad() {
      await load();
    }
    initialLoad();
  }, [load]);

  const totals = useMemo(
    () =>
      attendance.courses.reduce(
        (result, course) => ({
          present: result.present + Number(course.present_sessions || 0),
          absent: result.absent + Number(course.absent_sessions || 0),
          late: result.late + Number(course.late_sessions || 0),
          excused: result.excused + Number(course.excused_sessions || 0),
        }),
        { present: 0, absent: 0, late: 0, excused: 0 },
      ),
    [attendance.courses],
  );

  async function sendCorrection(event) {
    event.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await submitCorrectionRequest({
        session_id: selected.session_id,
        requested_status: requestedStatus,
        reason,
      });
      setSuccess("Correction request submitted for review.");
      setSelected(null);
      setReason("");
      await load();
    } catch (requestError) {
      setError(messageFrom(requestError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-indigo-600">{t("My learning")}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-950">{t("Attendance")}</h1>
          <p className="mt-2 text-sm text-slate-600">{t("Review your course attendance and request a correction when needed.")}</p>
        </div>
        <button type="button" onClick={load} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          <RefreshCw className="h-4 w-4" aria-hidden="true" /> Refresh
        </button>
      </div>
      <Notice error={error} success={success} />
      {loading ? (
        <p className="flex items-center gap-2 py-12 text-sm text-slate-600"><LoaderCircle className="h-5 w-5 animate-spin" /> Loading attendance…</p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard title="Present sessions" value={totals.present} icon={Check} />
            <StatCard title="Absent sessions" value={totals.absent} icon={AlertCircle} />
            <StatCard title="Late sessions" value={totals.late} icon={CalendarDays} />
            <StatCard title="Excused sessions" value={totals.excused} icon={ShieldCheck} />
          </div>
          <Panel title="Course attendance" icon={BookOpen}>
            {attendance.courses.length ? (
              <div className="space-y-4">
                {attendance.courses.map((course) => {
                  const percentage = Number(course.attendance_percentage || 0);
                  const low = course.eligible_sessions > 0 && percentage < Number(course.minimum_attendance_percentage);
                  return (
                    <article key={course.course_id} className="rounded-xl border border-slate-200 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="font-semibold text-slate-900">{course.course_title}</h3>
                          <p className="mt-1 text-xs text-slate-500">
                            {course.present_sessions} present · {course.late_sessions} late · {course.absent_sessions} absent · {course.excused_sessions} excused
                          </p>
                        </div>
                        <p className={`text-xl font-bold ${low ? "text-rose-700" : "text-indigo-700"}`}>{percentage.toFixed(2)}%</p>
                      </div>
                      <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
                        <div className={`h-full rounded-full ${low ? "bg-rose-500" : "bg-indigo-600"}`} style={{ width: `${Math.min(percentage, 100)}%` }} />
                      </div>
                      {low ? <p className="mt-2 text-sm font-medium text-rose-700">Below the {course.minimum_attendance_percentage}% minimum attendance policy.</p> : null}
                    </article>
                  );
                })}
              </div>
            ) : <p className="rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-600">No course attendance is available yet.</p>}
          </Panel>
          <Panel title="Attendance history" icon={ClipboardCheck}>
            {attendance.history.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                    <tr><th className="p-3">Course / session</th><th className="p-3">Date</th><th className="p-3">Status</th><th className="p-3">Correction</th><th className="p-3">Action</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {attendance.history.map((entry) => (
                      <tr key={entry.session_id}>
                        <td className="p-3"><p className="font-semibold text-slate-900">{entry.course_title}</p><p className="text-xs text-slate-500">{entry.session_title}</p></td>
                        <td className="p-3 text-slate-600">{formatDate(entry.starts_at)}</td>
                        <td className="p-3"><StatusBadge status={entry.status} /></td>
                        <td className="p-3">{entry.correction_status ? <StatusBadge status={entry.correction_status} /> : <span className="text-slate-500">—</span>}</td>
                        <td className="p-3">
                          <button
                            type="button"
                            disabled={entry.correction_status === "pending"}
                            onClick={() => {
                              setSelected(entry);
                              setRequestedStatus(entry.status);
                              setError("");
                              setSuccess("");
                            }}
                            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {entry.correction_status === "pending" ? "Request pending" : "Request correction"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-600">Closed course sessions will appear here.</p>}
          </Panel>
          {selected ? (
            <Panel title={`Request correction · ${selected.course_title}`}>
              <form className="grid gap-4 sm:grid-cols-2" onSubmit={sendCorrection}>
                <label className="text-sm font-medium text-slate-700">
                  Requested status
                  <select value={requestedStatus} onChange={(event) => setRequestedStatus(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2">
                    {STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
                  </select>
                </label>
                <label className="text-sm font-medium text-slate-700 sm:col-span-2">
                  Reason (10–1000 characters)
                  <textarea required minLength={10} maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} className="mt-1 block min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2" />
                </label>
                <div className="flex gap-2 sm:col-span-2">
                  <button disabled={busy} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">{busy ? "Submitting…" : "Submit request"}</button>
                  <button type="button" onClick={() => setSelected(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button>
                </div>
              </form>
            </Panel>
          ) : null}
        </>
      )}
    </main>
  );
}

function ManagerAttendance({ role }) {
  const { t } = useLanguage();
  const isAdmin = role === "admin";
  const [courses, setCourses] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [analytics, setAnalytics] = useState({ overview: {}, courses: [] });
  const [students, setStudents] = useState([]);
  const [courseAttendance, setCourseAttendance] = useState([]);
  const [studentHistory, setStudentHistory] = useState(null);
  const [corrections, setCorrections] = useState([]);
  const [policies, setPolicies] = useState([]);
  const [audit, setAudit] = useState([]);
  const [selectedCourse, setSelectedCourse] = useState("");
  const [selectedSession, setSelectedSession] = useState("");
  const [filters, setFilters] = useState({
    course_id: "",
    instructor_id: "",
    student_id: "",
    start_date: "",
    end_date: "",
    record_status: "",
    session_status: "",
  });
  const [sessionForm, setSessionForm] = useState({ title: "", starts_at: "", ends_at: "" });
  const [policyDraft, setPolicyDraft] = useState({
    scope: "global",
    course_id: "",
    minimum_attendance_percentage: 75,
    low_attendance_threshold: 75,
    exclude_excused_from_denominator: true,
    allow_excused: true,
  });
  const [statusDrafts, setStatusDrafts] = useState({});
  const [reasons, setReasons] = useState({});
  const [reviewReasons, setReviewReasons] = useState({});
  const [pagination, setPagination] = useState({ limit: 25, offset: 0, total: 0 });
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const filterParams = useMemo(() => {
    const params = {};
    for (const [key, value] of Object.entries(filters)) {
      if (value) params[key] = value;
    }
    return { ...params, limit: pagination.limit, offset: pagination.offset };
  }, [filters, pagination.limit, pagination.offset]);

  const loadManagerData = useCallback(async () => {
    setLoading(true);
    setError("");
    const tasks = [
      getAttendanceSessions(filterParams),
      getAttendanceAnalytics(filterParams),
      getCorrectionRequests({ status: "pending" }),
      ...(isAdmin ? [getAttendancePolicies(), getAttendanceAudit({ limit: 100 })] : []),
    ];
    const results = await Promise.allSettled(tasks);
    if (results[0].status === "fulfilled") {
      setSessions(results[0].value.sessions || []);
      setPagination((current) => ({ ...current, ...(results[0].value.pagination || {}) }));
    } else setError(messageFrom(results[0].reason));
    if (results[1].status === "fulfilled") setAnalytics(results[1].value);
    if (results[2].status === "fulfilled") setCorrections(results[2].value || []);
    if (isAdmin && results[3]?.status === "fulfilled") {
      setPolicies(results[3].value || []);
      const global = results[3].value.find((policy) => policy.scope === "global");
      if (global) {
        setPolicyDraft((current) => ({
          ...current,
          minimum_attendance_percentage: Number(global.minimum_attendance_percentage),
          low_attendance_threshold: Number(global.low_attendance_threshold),
          exclude_excused_from_denominator: global.exclude_excused_from_denominator,
          allow_excused: global.allow_excused,
        }));
      }
    }
    if (isAdmin && results[4]?.status === "fulfilled") setAudit(results[4].value || []);
    if (results.some((result) => result.status === "rejected")) {
      setError((current) => current || "Some attendance data could not be loaded.");
    }
    setLoading(false);
  }, [filterParams, isAdmin]);

  useEffect(() => {
    async function fetchCourses() {
      try {
        const response = await api.get("/courses");
        const list = response.data.courses || [];
        setCourses(list);
        setSelectedCourse((current) => current || (list[0] ? String(list[0].id) : ""));
      } catch (requestError) {
        setError(messageFrom(requestError));
      }
    }
    fetchCourses();
  }, []);

  useEffect(() => {
    async function refreshManagerData() {
      await loadManagerData();
    }
    refreshManagerData();
  }, [loadManagerData]);

  const loadSessionStudents = useCallback(async () => {
    if (!selectedSession) {
      setStudents([]);
      return;
    }
    try {
      const result = await getSessionStudents(selectedSession);
      setStudents(result.students || []);
      setStatusDrafts(Object.fromEntries((result.students || []).map((student) => [student.student_id, student.status])));
    } catch (requestError) {
      setError(messageFrom(requestError));
    }
  }, [selectedSession]);

  useEffect(() => {
    async function refreshStudents() {
      await loadSessionStudents();
    }
    refreshStudents();
  }, [loadSessionStudents]);

  useEffect(() => {
    if (!selectedCourse) {
      return;
    }
    getCourseAttendance(selectedCourse)
      .then(setCourseAttendance)
      .catch((requestError) => setError(messageFrom(requestError)));
  }, [selectedCourse]);

  useEffect(() => {
    if (!filters.student_id || !/^[1-9]\d*$/.test(filters.student_id)) {
      return;
    }
    let active = true;
    getStudentAttendance(filters.student_id)
      .then((result) => {
        if (active) setStudentHistory(result);
      })
      .catch((requestError) => {
        if (active) setError(messageFrom(requestError));
      });
    return () => {
      active = false;
    };
  }, [filters.student_id]);

  async function perform(action, message) {
    setActionBusy(true);
    setError("");
    setSuccess("");
    try {
      await action();
      if (message) setSuccess(message);
      await Promise.all([loadManagerData(), loadSessionStudents()]);
    } catch (requestError) {
      setError(messageFrom(requestError));
    } finally {
      setActionBusy(false);
    }
  }

  async function submitSession(event) {
    event.preventDefault();
    if (!selectedCourse) {
      setError("Select a course before creating a session.");
      return;
    }
    const toIso = (value) => new Date(value).toISOString();
    await perform(
      async () => {
        const session = await createAttendanceSession({
          course_id: Number(selectedCourse),
          title: sessionForm.title,
          starts_at: toIso(sessionForm.starts_at),
          ends_at: toIso(sessionForm.ends_at),
          time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
        });
        setSelectedSession(String(session.id));
        setSessionForm({ title: "", starts_at: "", ends_at: "" });
      },
      "Attendance session created.",
    );
  }

  async function saveStudent(student) {
    const status = statusDrafts[student.student_id] || "present";
    await perform(async () => {
      if (student.recorded) {
        const reason = reasons[student.student_id]?.trim();
        if (!reason || reason.length < 5) throw new Error("Provide a modification reason of at least 5 characters.");
        await updateAttendance(student.record_id, { status, reason });
        setReasons((current) => ({ ...current, [student.student_id]: "" }));
      } else {
        await markAttendance(selectedSession, { student_id: Number(student.student_id), status });
      }
    }, "Attendance saved.");
  }

  async function bulkMark(status) {
    const remaining = students.filter((student) => !student.recorded);
    if (!remaining.length) {
      setError("All enrolled students already have attendance records.");
      return;
    }
    await perform(
      () => markBulkAttendance(
        selectedSession,
        remaining.map((student) => ({ student_id: Number(student.student_id), status })),
      ),
      "Bulk attendance saved.",
    );
  }

  async function savePolicy(event) {
    event.preventDefault();
    await perform(async () => {
      await saveAttendancePolicy({
        ...policyDraft,
        course_id: policyDraft.scope === "course" ? Number(policyDraft.course_id) : undefined,
        minimum_attendance_percentage: Number(policyDraft.minimum_attendance_percentage),
        low_attendance_threshold: Number(policyDraft.low_attendance_threshold),
      });
      setPolicies(await getAttendancePolicies());
    }, "Attendance policy updated.");
  }

  async function exportReport(format) {
    setError("");
    try {
      const blob = await downloadAttendanceReport({ ...filterParams, format });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `learnsphere-attendance.${format}`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (requestError) {
      setError(messageFrom(requestError));
    }
  }

  const summary = analytics.overview || {};
  const selectedSessionInfo = sessions.find((session) => String(session.id) === selectedSession);

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-indigo-600">{t(isAdmin ? "Administrator tools" : "Teaching tools")}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-950">{t("Attendance management")}</h1>
          <p className="mt-2 text-sm text-slate-600">{t(isAdmin ? "Review institution-wide attendance, policies, corrections, and audit history." : "Create sessions, mark enrolled students, and review correction requests.")}</p>
        </div>
        <button type="button" onClick={loadManagerData} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          <RefreshCw className="h-4 w-4" aria-hidden="true" /> Refresh
        </button>
      </div>
      <Notice error={error} success={success} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard title="Attendance sessions" value={summary.total_sessions ?? 0} icon={CalendarDays} />
        <StatCard title="Present" value={summary.present_count ?? 0} icon={Check} />
        <StatCard title="Absent" value={summary.absent_count ?? 0} icon={AlertCircle} />
        <StatCard title="Late" value={summary.late_count ?? 0} icon={CalendarDays} />
        <StatCard title="Attendance rate" value={`${Number(summary.attendance_percentage || 0).toFixed(2)}%`} icon={BarChart3} />
      </div>

      <Panel title="Reports and filters" icon={BarChart3} action={
        <div className="flex gap-2">
          <button type="button" onClick={() => exportReport("pdf")} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"><Download className="h-4 w-4" /> PDF</button>
          <button type="button" onClick={() => exportReport("xlsx")} className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"><Download className="h-4 w-4" /> Excel</button>
        </div>
      }>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-xs font-semibold text-slate-600">Course
            <select value={filters.course_id} onChange={(event) => { setFilters((current) => ({ ...current, course_id: event.target.value })); setPagination((current) => ({ ...current, offset: 0 })); }} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">All courses</option>{courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
            </select>
          </label>
          {isAdmin ? <label className="text-xs font-semibold text-slate-600">Instructor ID<input inputMode="numeric" value={filters.instructor_id} onChange={(event) => setFilters((current) => ({ ...current, instructor_id: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label> : null}
          <label className="text-xs font-semibold text-slate-600">Student ID<input inputMode="numeric" value={filters.student_id} onChange={(event) => { setStudentHistory(null); setFilters((current) => ({ ...current, student_id: event.target.value })); }} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
          <label className="text-xs font-semibold text-slate-600">From<input type="date" value={filters.start_date} onChange={(event) => setFilters((current) => ({ ...current, start_date: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
          <label className="text-xs font-semibold text-slate-600">To<input type="date" value={filters.end_date} onChange={(event) => setFilters((current) => ({ ...current, end_date: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
          <label className="text-xs font-semibold text-slate-600">Attendance status
            <select value={filters.record_status} onChange={(event) => setFilters((current) => ({ ...current, record_status: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">All statuses</option>{STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {analytics.courses?.map((course) => (
            <span key={course.course_id} className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
              <strong>{course.course_title}:</strong> {Number(course.attendance_percentage || 0).toFixed(2)}% · {course.present_count} present · {course.absent_count} absent · {course.late_count} late
            </span>
          ))}
        </div>
        {isAdmin ? <div className="mt-2 flex flex-wrap gap-2">
          {analytics.instructors?.map((instructor) => (
            <span key={instructor.instructor_id} className="rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-900">
              <strong>{instructor.instructor_name}:</strong> {Number(instructor.attendance_percentage || 0).toFixed(2)}% · {instructor.total_courses} courses · {instructor.total_sessions} sessions · {instructor.present_count} present · {instructor.absent_count} absent · {instructor.late_count} late
            </span>
          ))}
        </div> : null}
      </Panel>

      {studentHistory ? <Panel title={`Student attendance history · ID ${filters.student_id}`} icon={Users}>
        {studentHistory.courses.length ? <div className="space-y-4">
          {studentHistory.courses.map((course) => <article key={course.course_id} className="rounded-xl border border-slate-200 p-4">
            <div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold text-slate-900">{course.course_title}</h3><span className="font-bold text-indigo-700">{Number(course.attendance_percentage).toFixed(2)}%</span></div>
            <p className="mt-1 text-xs text-slate-500">{course.present_sessions} present · {course.absent_sessions} absent · {course.late_sessions} late · {course.excused_sessions} excused</p>
            <div className="mt-2 divide-y divide-slate-100">
              {studentHistory.history.filter((entry) => String(entry.course_id) === String(course.course_id)).map((entry) => <div key={entry.session_id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><span>{entry.session_title} · {formatDate(entry.starts_at)}</span><span className="flex items-center gap-2"><StatusBadge status={entry.status} />{entry.correction_status ? <StatusBadge status={entry.correction_status} /> : null}</span></div>)}
            </div>
          </article>)}
        </div> : <p className="text-sm text-slate-600">No attendance history is available for that student in your managed courses.</p>}
      </Panel> : null}

      {loading ? <p className="flex items-center gap-2 py-4 text-sm text-slate-600"><LoaderCircle className="h-5 w-5 animate-spin" /> Loading attendance management…</p> : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(360px,0.85fr)]">
        <Panel title="Attendance sessions" icon={CalendarDays}>
          <form onSubmit={submitSession} className="mb-5 grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Course
              <select required value={selectedCourse} onChange={(event) => setSelectedCourse(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                <option value="">Select a course</option>{courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Session title
              <input required minLength={2} maxLength={200} value={sessionForm.title} onChange={(event) => setSessionForm((current) => ({ ...current, title: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" placeholder="e.g. Week 4 lecture" />
            </label>
            <label className="text-xs font-semibold text-slate-600">Starts
              <input required type="datetime-local" value={sessionForm.starts_at} onChange={(event) => setSessionForm((current) => ({ ...current, starts_at: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
            </label>
            <label className="text-xs font-semibold text-slate-600">Ends
              <input required type="datetime-local" value={sessionForm.ends_at} onChange={(event) => setSessionForm((current) => ({ ...current, ends_at: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
            </label>
            <button disabled={actionBusy} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 sm:col-span-2">{actionBusy ? "Saving…" : "Create session"}</button>
          </form>
          {sessions.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Session</th><th className="p-3">Date</th><th className="p-3">Status</th><th className="p-3">Records</th><th className="p-3">Actions</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {sessions.map((session) => (
                    <tr key={session.id} className={selectedSession === String(session.id) ? "bg-indigo-50/60" : ""}>
                      <td className="p-3"><button type="button" onClick={() => setSelectedSession(String(session.id))} className="text-left font-semibold text-indigo-700 hover:underline">{session.title}</button><p className="text-xs text-slate-500">{session.course_title}</p></td>
                      <td className="p-3 text-slate-600">{formatDate(session.starts_at)}</td>
                      <td className="p-3"><StatusBadge status={session.status} /></td>
                      <td className="p-3 text-xs text-slate-600">{session.present_count} present · {session.absent_count} absent · {session.late_count} late</td>
                      <td className="p-3">
                        {session.status === "scheduled" ? <button type="button" disabled={actionBusy} onClick={() => perform(() => startAttendanceSession(session.id), "Session started.")} className="rounded-md bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Start</button> : null}
                        {session.status === "open" ? <button type="button" disabled={actionBusy} onClick={() => { if (window.confirm("Close this session? Unmarked enrolled students will be recorded absent.")) perform(() => closeAttendanceSession(session.id), "Session closed; unmarked students were recorded absent."); }} className="rounded-md border border-rose-300 px-2.5 py-1.5 text-xs font-semibold text-rose-700 disabled:opacity-50">Close</button> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-4 flex items-center justify-between text-xs text-slate-600">
                <span>{pagination.total} sessions</span>
                <div className="flex gap-2">
                  <button type="button" disabled={pagination.offset === 0} onClick={() => setPagination((current) => ({ ...current, offset: Math.max(0, current.offset - current.limit) }))} className="rounded border px-3 py-1.5 disabled:opacity-40">Previous</button>
                  <button type="button" disabled={pagination.offset + pagination.limit >= pagination.total} onClick={() => setPagination((current) => ({ ...current, offset: current.offset + current.limit }))} className="rounded border px-3 py-1.5 disabled:opacity-40">Next</button>
                </div>
              </div>
            </div>
          ) : !loading ? <p className="rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-600">No attendance sessions match these filters.</p> : null}
        </Panel>

        <Panel title="Enrolled students" icon={Users} action={selectedSessionInfo ? <StatusBadge status={selectedSessionInfo.status} /> : null}>
          {selectedSession ? (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500">{selectedSessionInfo?.title || "Selected session"}</p>
                {selectedSessionInfo?.status === "open" ? (
                  <div className="flex gap-2">
                    <button type="button" disabled={actionBusy} onClick={() => bulkMark("present")} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Mark remaining present</button>
                    <button type="button" disabled={actionBusy} onClick={() => bulkMark("absent")} className="rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-semibold text-rose-700 disabled:opacity-50">Mark remaining absent</button>
                  </div>
                ) : null}
              </div>
              {students.length ? <div className="space-y-3">
                {students.map((student) => (
                  <article key={student.student_id} className="rounded-xl border border-slate-200 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div><p className="font-semibold text-slate-900">{student.student_name}</p><p className="text-xs text-slate-500">{student.email}</p></div>
                      <StatusBadge status={student.recorded ? student.status : "pending"} />
                    </div>
                    {selectedSessionInfo?.status === "open" ? <div className="mt-3 flex flex-wrap gap-2">
                      <select aria-label={`Attendance status for ${student.student_name}`} value={statusDrafts[student.student_id] || "present"} onChange={(event) => setStatusDrafts((current) => ({ ...current, [student.student_id]: event.target.value }))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
                        {STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
                      </select>
                      <button type="button" disabled={actionBusy} onClick={() => saveStudent(student)} className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Save status</button>
                    </div> : null}
                    {student.recorded && selectedSessionInfo?.status === "open" ? <label className="mt-2 block text-xs font-medium text-slate-600">Modification reason
                      <input value={reasons[student.student_id] || ""} onChange={(event) => setReasons((current) => ({ ...current, [student.student_id]: event.target.value }))} maxLength={500} placeholder="Required when changing an existing status" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    </label> : null}
                  </article>
                ))}
              </div> : <p className="rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-600">No active or completed enrollments were found for this session.</p>}
            </>
          ) : <p className="rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-600">Select a session to view its enrolled students.</p>}
        </Panel>
      </div>

      <Panel title="Course attendance percentages" icon={Users}>
        <label className="mb-4 block max-w-sm text-xs font-semibold text-slate-600">Course
          <select value={selectedCourse} onChange={(event) => setSelectedCourse(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
            {courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
          </select>
        </label>
        {courseAttendance.length ? <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Student</th><th className="p-3">Present</th><th className="p-3">Absent</th><th className="p-3">Late</th><th className="p-3">Excused</th><th className="p-3">Attendance</th></tr></thead>
          <tbody className="divide-y divide-slate-100">{courseAttendance.map((student) => <tr key={student.student_id}><td className="p-3"><p className="font-semibold">{student.student_name}</p><p className="text-xs text-slate-500">{student.email}</p></td><td className="p-3">{student.present_sessions}</td><td className="p-3">{student.absent_sessions}</td><td className="p-3">{student.late_sessions}</td><td className="p-3">{student.excused_sessions}</td><td className={`p-3 font-bold ${Number(student.attendance_percentage) < Number(student.minimum_attendance_percentage) ? "text-rose-700" : "text-indigo-700"}`}>{Number(student.attendance_percentage).toFixed(2)}%{Number(student.attendance_percentage) < Number(student.minimum_attendance_percentage) ? <span className="ml-2 text-xs">Low attendance</span> : null}</td></tr>)}</tbody>
        </table></div> : <p className="rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-600">No enrolled students or closed sessions for this course yet.</p>}
      </Panel>

      <Panel title="Correction requests" icon={ClipboardCheck}>
        {corrections.length ? <div className="space-y-3">{corrections.map((request) => (
          <article key={request.id} className="rounded-xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><p className="font-semibold text-slate-900">{request.student_name} · {request.course_title}</p><p className="mt-1 text-xs text-slate-500">{request.session_title} · {formatDate(request.starts_at)}</p><p className="mt-2 text-sm text-slate-700">Requested <strong className="capitalize">{request.requested_status}</strong>: {request.request_reason}</p></div>
              <StatusBadge status={request.status} />
            </div>
            <label className="mt-3 block text-xs font-semibold text-slate-600">Review reason
              <input value={reviewReasons[request.id] || ""} onChange={(event) => setReviewReasons((current) => ({ ...current, [request.id]: event.target.value }))} maxLength={1000} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="Required for approval or rejection" />
            </label>
            <div className="mt-3 flex gap-2">
              <button type="button" disabled={actionBusy} onClick={() => perform(() => reviewCorrectionRequest(request.id, { status: "approved", review_reason: reviewReasons[request.id] }), "Correction approved and attendance updated.")} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Approve</button>
              <button type="button" disabled={actionBusy} onClick={() => perform(() => reviewCorrectionRequest(request.id, { status: "rejected", review_reason: reviewReasons[request.id] }), "Correction request rejected.")} className="rounded-lg border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-50">Reject</button>
            </div>
          </article>
        ))}</div> : <p className="rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-600">No pending correction requests.</p>}
      </Panel>

      {isAdmin ? <>
        <Panel title="Attendance policy" icon={ShieldCheck}>
          <form onSubmit={savePolicy} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-xs font-semibold text-slate-600">Policy scope
              <select value={policyDraft.scope} onChange={(event) => {
                const scope = event.target.value;
                const target = policies.find((policy) => policy.scope === scope && (scope === "global" || String(policy.course_id) === policyDraft.course_id));
                setPolicyDraft((current) => ({
                  ...current,
                  scope,
                  minimum_attendance_percentage: Number(target?.minimum_attendance_percentage ?? 75),
                  low_attendance_threshold: Number(target?.low_attendance_threshold ?? 75),
                  exclude_excused_from_denominator: target?.exclude_excused_from_denominator ?? true,
                  allow_excused: target?.allow_excused ?? true,
                }));
              }} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="global">Institution-wide</option><option value="course">Course override</option></select>
            </label>
            {policyDraft.scope === "course" ? <label className="text-xs font-semibold text-slate-600">Course
              <select required value={policyDraft.course_id} onChange={(event) => {
                const course_id = event.target.value;
                const target = policies.find((policy) => policy.scope === "course" && String(policy.course_id) === course_id);
                setPolicyDraft((current) => ({
                  ...current,
                  course_id,
                  minimum_attendance_percentage: Number(target?.minimum_attendance_percentage ?? 75),
                  low_attendance_threshold: Number(target?.low_attendance_threshold ?? 75),
                  exclude_excused_from_denominator: target?.exclude_excused_from_denominator ?? true,
                  allow_excused: target?.allow_excused ?? true,
                }));
              }} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="">Choose course</option>{courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}</select>
            </label> : null}
            <label className="text-xs font-semibold text-slate-600">Minimum attendance %
              <input type="number" min="0" max="100" step="0.01" value={policyDraft.minimum_attendance_percentage} onChange={(event) => setPolicyDraft((current) => ({ ...current, minimum_attendance_percentage: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="text-xs font-semibold text-slate-600">Low-attendance warning %
              <input type="number" min="0" max="100" step="0.01" value={policyDraft.low_attendance_threshold} onChange={(event) => setPolicyDraft((current) => ({ ...current, low_attendance_threshold: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={policyDraft.exclude_excused_from_denominator} onChange={(event) => setPolicyDraft((current) => ({ ...current, exclude_excused_from_denominator: event.target.checked }))} /> Exclude excused sessions from denominator</label>
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={policyDraft.allow_excused} onChange={(event) => setPolicyDraft((current) => ({ ...current, allow_excused: event.target.checked }))} /> Allow excused attendance</label>
            <button disabled={actionBusy || (policyDraft.scope === "course" && !policyDraft.course_id)} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2 lg:col-span-3">Save policy</button>
          </form>
        </Panel>
        <Panel title="Attendance audit history" icon={ShieldCheck}>
          {audit.length ? <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Time</th><th className="p-3">Action</th><th className="p-3">Actor</th><th className="p-3">Course / student</th><th className="p-3">Reason</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{audit.map((entry) => <tr key={entry.id}><td className="p-3 text-xs text-slate-600">{formatDate(entry.created_at)}</td><td className="p-3 font-semibold">{entry.action.replaceAll("_", " ")}</td><td className="p-3">{entry.actor_name || "System"}</td><td className="p-3">{entry.course_title || "—"}<p className="text-xs text-slate-500">{entry.student_name || ""}</p></td><td className="max-w-64 p-3 text-xs text-slate-600">{entry.reason || "—"}</td></tr>)}</tbody>
          </table></div> : <p className="rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-600">No attendance audit events yet.</p>}
        </Panel>
      </> : null}
    </main>
  );
}

export default function AttendancePage() {
  const { user } = useAuth();
  return user?.role === "student"
    ? <StudentAttendance />
    : <ManagerAttendance role={user?.role} />;
}
