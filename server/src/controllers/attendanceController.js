const ExcelJS = require("exceljs");
const PDFDocument = require("pdfkit");
const attendanceService = require("../services/attendanceService");

function run(handler) {
  return async (req, res, next) => {
    try {
      await handler(req, res);
    } catch (error) {
      if (error instanceof attendanceService.AttendanceError) {
        return res.status(error.status).json({
          success: false,
          message: error.message,
        });
      }
      return next(error);
    }
  };
}

const createSession = run(async (req, res) => {
  const session = await attendanceService.createSession(req.user, req.body);
  res.status(201).json({ success: true, session });
});

const listSessions = run(async (req, res) => {
  const result = await attendanceService.listSessions(req.user, req.query);
  res.json({ success: true, ...result });
});

const startSession = run(async (req, res) => {
  const session = await attendanceService.startSession(req.user, req.params.id);
  res.json({ success: true, session });
});

const closeSession = run(async (req, res) => {
  const session = await attendanceService.closeSession(req.user, req.params.id);
  res.json({ success: true, session });
});

const getSessionStudents = run(async (req, res) => {
  const result = await attendanceService.getSessionStudents(req.user, req.params.id);
  res.json({ success: true, ...result });
});

const markAttendance = run(async (req, res) => {
  const record = await attendanceService.markAttendance(
    req.user,
    req.params.id,
    req.body,
  );
  res.status(201).json({ success: true, record });
});

const markBulkAttendance = run(async (req, res) => {
  const records = await attendanceService.markBulkAttendance(
    req.user,
    req.params.id,
    req.body,
  );
  res.status(201).json({ success: true, records });
});

const updateAttendance = run(async (req, res) => {
  const record = await attendanceService.updateAttendance(
    req.user,
    req.params.recordId,
    req.body,
  );
  res.json({ success: true, record });
});

const getMyAttendance = run(async (req, res) => {
  const attendance = await attendanceService.getMyAttendance(req.user.id);
  res.json({ success: true, attendance });
});

const getStudentAttendance = run(async (req, res) => {
  const attendance = await attendanceService.getStudentAttendance(
    req.user,
    req.params.studentId,
  );
  res.json({ success: true, attendance });
});

const getCourseAttendance = run(async (req, res) => {
  const students = await attendanceService.getCourseAttendance(
    req.user,
    req.params.courseId,
  );
  res.json({ success: true, students });
});

const getAnalytics = run(async (req, res) => {
  const analytics = await attendanceService.getAnalytics(req.user, req.query);
  res.json({ success: true, analytics });
});

const submitCorrectionRequest = run(async (req, res) => {
  const request = await attendanceService.submitCorrectionRequest(req.user, req.body);
  res.status(201).json({ success: true, request });
});

const listCorrectionRequests = run(async (req, res) => {
  const requests = await attendanceService.listCorrectionRequests(req.user, req.query);
  res.json({ success: true, requests });
});

const reviewCorrectionRequest = run(async (req, res) => {
  const request = await attendanceService.reviewCorrectionRequest(
    req.user,
    req.params.requestId,
    req.body,
  );
  res.json({ success: true, request });
});

const listPolicies = run(async (req, res) => {
  const policies = await attendanceService.listPolicies();
  res.json({ success: true, policies });
});

const updatePolicy = run(async (req, res) => {
  const policy = await attendanceService.updatePolicy(req.user, req.body);
  res.json({ success: true, policy });
});

const listAuditLogs = run(async (req, res) => {
  const logs = await attendanceService.listAuditLogs(req.query);
  res.json({ success: true, logs });
});

const exportReport = run(async (req, res) => {
  const format = req.query.format;
  const rows = await attendanceService.exportReport(req.user, req.query);
  const filename = `learnsphere-attendance-${new Date().toISOString().slice(0, 10)}`;

  if (format === "xlsx") {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Attendance");
    sheet.columns = [
      { header: "Session ID", key: "session_id", width: 14 },
      { header: "Session", key: "session_title", width: 28 },
      { header: "Session date", key: "starts_at", width: 24 },
      { header: "Course ID", key: "course_id", width: 14 },
      { header: "Course", key: "course_title", width: 28 },
      { header: "Instructor", key: "instructor_name", width: 24 },
      { header: "Student ID", key: "student_id", width: 14 },
      { header: "Student", key: "student_name", width: 24 },
      { header: "Email", key: "student_email", width: 30 },
      { header: "Status", key: "status", width: 14 },
      { header: "Modification reason", key: "modification_reason", width: 40 },
    ];
    sheet.addRows(rows);
    sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    sheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF4338CA" },
    };
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader("Content-Disposition", `attachment; filename="${filename}.xlsx"`);
    await workbook.xlsx.write(res);
    return res.end();
  }

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}.pdf"`);
  const document = new PDFDocument({ size: "A4", layout: "landscape", margin: 36 });
  document.pipe(res);
  document.fontSize(18).fillColor("#312e81").text("LearnSphere Attendance Report");
  document.moveDown(0.5).fontSize(8).fillColor("#111827");
  document.text(
    "Session | Course | Student | Email | Date | Instructor | Status",
    { underline: true },
  );
  for (const row of rows) {
    const line = [
      row.session_title,
      row.course_title,
      row.student_name,
      row.student_email,
      new Date(row.starts_at).toLocaleString("en", { timeZone: "UTC" }),
      row.instructor_name,
      row.status,
    ].join(" | ");
    document.text(line, { continued: false, lineBreak: true });
    if (document.y > 520) document.addPage();
  }
  document.end();
});

module.exports = {
  createSession,
  listSessions,
  startSession,
  closeSession,
  getSessionStudents,
  markAttendance,
  markBulkAttendance,
  updateAttendance,
  getMyAttendance,
  getStudentAttendance,
  getCourseAttendance,
  getAnalytics,
  submitCorrectionRequest,
  listCorrectionRequests,
  reviewCorrectionRequest,
  listPolicies,
  updatePolicy,
  listAuditLogs,
  exportReport,
};
