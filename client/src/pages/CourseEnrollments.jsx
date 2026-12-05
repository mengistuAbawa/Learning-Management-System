
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  CircleAlert,
  LoaderCircle,
  RefreshCw,
  Users,
  XCircle,
} from "lucide-react";
import {
  enrollStudentInCourse,
  getCourseEnrollments,
  updateEnrollmentStatus,
} from "../services/enrollmentService";
import { useAuth } from "../context/AuthContext";

export default function CourseEnrollments() {
  const { courseId } = useParams();
  const { user } = useAuth();

  const [enrollments, setEnrollments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [studentEmail, setStudentEmail] = useState("");
  const [addingStudent, setAddingStudent] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const canManage = ["admin", "instructor"].includes(user?.role);
  const canAdminister = user?.role === "admin";

  const fetchEnrollments = useCallback(
    () => getCourseEnrollments(courseId),
    [courseId]
  );

  const loadEnrollments = useCallback(async () => {
    setError("");
    try {
      const response = await fetchEnrollments();
      setEnrollments(Array.isArray(response.data) ? response.data : []);
    } catch (err) {
      setError(
        err.response?.data?.message ||
          "Could not load enrollments. Check your course permissions."
      );
    } finally {
      setLoading(false);
    }
  }, [fetchEnrollments]);

  function refreshEnrollments() {
    setLoading(true);
    setError("");
    loadEnrollments();
  }

  useEffect(() => {
    let active = true;

    fetchEnrollments()
      .then((response) => {
        if (active) {
          setEnrollments(Array.isArray(response.data) ? response.data : []);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err.response?.data?.message ||
              "Could not load enrollments. Check your course permissions."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [fetchEnrollments]);

  async function changeStatus(enrollment, status) {
    setBusyId(enrollment.id);
    setError("");
    setNotice("");

    try {
      const response = await updateEnrollmentStatus(enrollment.id, status);

      setEnrollments((current) =>
        current.map((item) =>
          item.id === enrollment.id
            ? { ...item, status: response.data.status }
            : item
        )
      );

      setNotice(response.message || "Enrollment updated.");
    } catch (err) {
      setError(
        err.response?.data?.message || "Could not update enrollment status."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleAdminEnrollment(event) {
    event.preventDefault();
    setAddingStudent(true);
    setError("");
    setNotice("");

    try {
      const response = await enrollStudentInCourse(
        courseId,
        studentEmail.trim()
      );
      setStudentEmail("");
      setNotice(response.message || "Student enrolled successfully.");
      await loadEnrollments();
    } catch (err) {
      setError(
        err.response?.data?.message ||
          "Could not enroll this student. Verify the email and account status."
      );
    } finally {
      setAddingStudent(false);
    }
  }

  if (!canManage) {
    return (
      <main className="min-h-screen bg-slate-950 p-6 text-white">
        <div className="mx-auto max-w-2xl rounded-2xl border border-white/10 bg-slate-900 p-6">
          <h1 className="text-xl font-bold">Access restricted</h1>
          <p className="mt-2 text-slate-400">
            This page is for administrators and instructors assigned to the
            selected course. Only administrators can change enrollment status.
          </p>
          <Link to="/courses" className="mt-4 inline-block text-indigo-300">
            Return to courses
          </Link>
        </div>
      </main>
    );
  }

  const activeCount = enrollments.filter(
    (item) => item.status === "active"
  ).length;

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-8 text-white sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <Link
          to={`/courses/${courseId}/learn`}
          className="mb-6 inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to course
        </Link>

        <header className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 text-sm text-indigo-300">
              <Users className="h-4 w-4" />
              Enrollment administration
            </div>
            <h1 className="text-3xl font-extrabold">Enrolled students</h1>
            <p className="mt-2 text-slate-400">
              Review student enrollment status and learning completion.
            </p>
          </div>

          <button
            type="button"
            onClick={refreshEnrollments}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 px-4 py-3 text-sm hover:bg-white/5 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </header>

        {error && (
          <div role="alert" className="mb-4 flex gap-2 rounded-xl border border-red-400/20 bg-red-500/10 p-4 text-sm text-red-200">
            <CircleAlert className="h-5 w-5 shrink-0" />
            {error}
          </div>
        )}

        {notice && (
          <div className="mb-4 rounded-xl border border-emerald-400/20 bg-emerald-500/10 p-4 text-sm text-emerald-200">
            {notice}
          </div>
        )}

        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Total enrollments</p>
            <p className="mt-2 text-3xl font-bold">{enrollments.length}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Active enrollments</p>
            <p className="mt-2 text-3xl font-bold text-emerald-300">{activeCount}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Pending requests</p>
            <p className="mt-2 text-3xl font-bold text-amber-300">
              {enrollments.filter((item) => item.status === "pending").length}
            </p>
          </div>
        </div>

        {user?.role === "admin" && (
          <form
            onSubmit={handleAdminEnrollment}
            className="mb-6 rounded-2xl border border-white/10 bg-slate-900 p-5"
          >
            <label className="block space-y-2">
              <span className="font-semibold">Enroll an approved student</span>
              <span className="block text-sm text-slate-400">
                Enter the email address on an active, approved student account.
              </span>
              <input
                type="email"
                required
                maxLength={255}
                value={studentEmail}
                onChange={(event) => setStudentEmail(event.target.value)}
                className="w-full rounded-xl border border-white/10 bg-slate-950 px-4 py-3 text-white outline-none focus:border-indigo-500"
                placeholder="student@example.com"
              />
            </label>
            <button
              type="submit"
              disabled={addingStudent || !studentEmail.trim()}
              className="mt-3 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {addingStudent && <LoaderCircle className="h-4 w-4 animate-spin" />}
              Enroll student
            </button>
          </form>
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-3 py-16 text-slate-400">
            <LoaderCircle className="h-5 w-5 animate-spin" />
            Loading enrollments...
          </div>
        ) : enrollments.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-slate-900 p-10 text-center text-slate-400">
            No students are enrolled in this course yet.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-white/10 bg-slate-900">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-white/10 bg-white/[0.03] text-slate-400">
                <tr>
                  <th className="px-5 py-4 font-medium">Student</th>
                  <th className="px-5 py-4 font-medium">Status</th>
                  <th className="px-5 py-4 font-medium">Progress</th>
                  <th className="px-5 py-4 font-medium">Enrolled</th>
                  <th className="px-5 py-4 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {enrollments.map((enrollment) => (
                  <tr key={enrollment.id} className="hover:bg-white/[0.02]">
                    <td className="px-5 py-4">
                      <p className="font-semibold text-white">
                        {enrollment.student_name}
                      </p>
                      <p className="mt-1 text-xs text-slate-400">
                        {enrollment.student_email}
                      </p>
                    </td>
                    <td className="px-5 py-4">
                      <span className="rounded-full bg-white/5 px-3 py-1 text-xs capitalize text-slate-300">
                        {enrollment.status}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <p className="mb-2 text-xs text-slate-300">
                        {enrollment.completed_lessons} / {enrollment.total_lessons} lessons ·{" "}
                        {enrollment.completion_percentage}%
                      </p>
                      <div className="h-1.5 w-36 overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full rounded-full bg-cyan-400"
                          style={{
                            width: `${Math.max(0, Math.min(100, Number(enrollment.completion_percentage) || 0))}%`,
                          }}
                        />
                      </div>
                    </td>
                    <td className="px-5 py-4 text-slate-400">
                      {(enrollment.requested_at || enrollment.created_at)
                        ? new Date(enrollment.requested_at || enrollment.created_at).toLocaleDateString()
                        : "—"}
                    </td>
                    <td className="px-5 py-4">
                      {canAdminister && enrollment.status === "pending" ? (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busyId === enrollment.id}
                            onClick={() => changeStatus(enrollment, "active")}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/20 px-3 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={busyId === enrollment.id}
                            onClick={() => changeStatus(enrollment, "rejected")}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/20 px-3 py-2 text-xs font-medium text-red-300 hover:bg-red-500/10 disabled:opacity-50"
                          >
                            <XCircle className="h-4 w-4" />
                            Reject
                          </button>
                        </div>
                      ) : canAdminister && enrollment.status === "active" ? (
                        <button
                          type="button"
                          disabled={busyId === enrollment.id}
                          onClick={() => changeStatus(enrollment, "cancelled")}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/20 px-3 py-2 text-xs font-medium text-red-300 hover:bg-red-500/10 disabled:opacity-50"
                        >
                          {busyId === enrollment.id ? (
                            <LoaderCircle className="h-4 w-4 animate-spin" />
                          ) : (
                            <XCircle className="h-4 w-4" />
                          )}
                          Cancel
                        </button>
                      ) : canAdminister &&
                        ["cancelled", "rejected"].includes(enrollment.status) ? (
                        <button
                          type="button"
                          disabled={busyId === enrollment.id}
                          onClick={() => changeStatus(enrollment, "active")}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/20 px-3 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-50"
                        >
                          {busyId === enrollment.id ? (
                            <LoaderCircle className="h-4 w-4 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-4 w-4" />
                          )}
                          Activate
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">
                          {enrollment.status === "completed"
                            ? "Completed"
                            : enrollment.status === "pending"
                              ? "Awaiting admin review"
                              : canAdminister
                                ? "No action"
                                : "Administrator action required"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  );
}
