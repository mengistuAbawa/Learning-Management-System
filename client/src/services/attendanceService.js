import api from "./api";

export async function getMyAttendance() {
  const response = await api.get("/attendance/mine");
  return response.data.attendance;
}

export async function getStudentAttendance(studentId) {
  const response = await api.get(`/attendance/students/${studentId}`);
  return response.data.attendance;
}

export async function getAttendanceSessions(params = {}) {
  const response = await api.get("/attendance/sessions", { params });
  return response.data;
}

export async function createAttendanceSession(input) {
  const response = await api.post("/attendance/sessions", input);
  return response.data.session;
}

export async function startAttendanceSession(sessionId) {
  const response = await api.post(`/attendance/sessions/${sessionId}/start`);
  return response.data.session;
}

export async function closeAttendanceSession(sessionId) {
  const response = await api.post(`/attendance/sessions/${sessionId}/close`);
  return response.data.session;
}

export async function getSessionStudents(sessionId) {
  const response = await api.get(`/attendance/sessions/${sessionId}/students`);
  return response.data;
}

export async function markAttendance(sessionId, input) {
  const response = await api.post(`/attendance/sessions/${sessionId}/records`, input);
  return response.data.record;
}

export async function markBulkAttendance(sessionId, records) {
  const response = await api.post(
    `/attendance/sessions/${sessionId}/records/bulk`,
    { records },
  );
  return response.data.records;
}

export async function updateAttendance(recordId, input) {
  const response = await api.patch(`/attendance/records/${recordId}`, input);
  return response.data.record;
}

export async function getCourseAttendance(courseId) {
  const response = await api.get(`/attendance/courses/${courseId}`);
  return response.data.students;
}

export async function getAttendanceAnalytics(params = {}) {
  const response = await api.get("/attendance/analytics", { params });
  return response.data.analytics;
}

export async function submitCorrectionRequest(input) {
  const response = await api.post("/attendance/correction-requests", input);
  return response.data.request;
}

export async function getCorrectionRequests(params = {}) {
  const response = await api.get("/attendance/correction-requests", { params });
  return response.data.requests;
}

export async function reviewCorrectionRequest(requestId, input) {
  const response = await api.patch(
    `/attendance/correction-requests/${requestId}`,
    input,
  );
  return response.data.request;
}

export async function getAttendancePolicies() {
  const response = await api.get("/attendance/policies");
  return response.data.policies;
}

export async function saveAttendancePolicy(input) {
  const response = await api.put("/attendance/policies", input);
  return response.data.policy;
}

export async function getAttendanceAudit(params = {}) {
  const response = await api.get("/attendance/audit", { params });
  return response.data.logs;
}

export async function downloadAttendanceReport(params = {}) {
  const response = await api.get("/attendance/exports", {
    params,
    responseType: "blob",
  });
  return response.data;
}
