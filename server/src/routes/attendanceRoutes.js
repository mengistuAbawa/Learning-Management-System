const express = require("express");
const {
  body,
  param,
  query,
  validationResult,
} = require("express-validator");
const { authenticate, authorize } = require("../middleware/auth");
const controller = require("../controllers/attendanceController");

const router = express.Router();

function handleValidation(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: "Invalid attendance request.",
      errors: errors.array().map((error) => ({
        field: error.path,
        message: error.msg,
      })),
    });
  }
  next();
}

function validateId(name) {
  return [
    param(name).isInt({ min: 1 }).withMessage(`${name} must be a positive integer.`),
    handleValidation,
  ];
}

const validateFilters = [
  query("course_id").optional().isInt({ min: 1 }),
  query("instructor_id").optional().isInt({ min: 1 }),
  query("student_id").optional().isInt({ min: 1 }),
  query("actor_id").optional().isInt({ min: 1 }),
  query("session_id").optional().isInt({ min: 1 }),
  query("status").optional().isIn(["scheduled", "open", "closed", "pending", "approved", "rejected", "present", "absent", "late", "excused"]),
  query("session_status").optional().isIn(["scheduled", "open", "closed"]),
  query("record_status").optional().isIn(["present", "absent", "late", "excused"]),
  query("start_date").optional().isISO8601({ strict: true, strictSeparator: true }),
  query("end_date").optional().isISO8601({ strict: true, strictSeparator: true }),
  query("limit").optional().isInt({ min: 1, max: 500 }),
  query("offset").optional().isInt({ min: 0 }),
  handleValidation,
];

router.use(authenticate);

router.get("/mine", authorize("student"), controller.getMyAttendance);
router.get(
  "/students/:studentId",
  authorize("instructor", "admin"),
  ...validateId("studentId"),
  controller.getStudentAttendance,
);
router.get("/sessions", authorize("instructor", "admin"), validateFilters, controller.listSessions);
router.post(
  "/sessions",
  authorize("instructor", "admin"),
  body("course_id").isInt({ min: 1 }),
  body("title").trim().isLength({ min: 2, max: 200 }),
  body("starts_at").isISO8601({ strict: true, strictSeparator: true }),
  body("ends_at")
    .isISO8601({ strict: true, strictSeparator: true })
    .custom((value, { req }) => new Date(value) > new Date(req.body.starts_at))
    .withMessage("End time must be after start time."),
  body("time_zone").optional().isString().isLength({ min: 1, max: 100 }),
  handleValidation,
  controller.createSession,
);
router.post(
  "/sessions/:id/start",
  authorize("instructor", "admin"),
  ...validateId("id"),
  controller.startSession,
);
router.post(
  "/sessions/:id/close",
  authorize("instructor", "admin"),
  ...validateId("id"),
  controller.closeSession,
);
router.get(
  "/sessions/:id/students",
  authorize("instructor", "admin"),
  ...validateId("id"),
  controller.getSessionStudents,
);
router.post(
  "/sessions/:id/records",
  authorize("instructor", "admin"),
  ...validateId("id"),
  body("student_id").isInt({ min: 1 }),
  body("status").isIn(["present", "absent", "late", "excused"]),
  handleValidation,
  controller.markAttendance,
);
router.post(
  "/sessions/:id/records/bulk",
  authorize("instructor", "admin"),
  ...validateId("id"),
  body("records").isArray({ min: 1, max: 500 }),
  body("records.*.student_id").isInt({ min: 1 }),
  body("records.*.status").isIn(["present", "absent", "late", "excused"]),
  handleValidation,
  controller.markBulkAttendance,
);
router.patch(
  "/records/:recordId",
  authorize("instructor", "admin"),
  ...validateId("recordId"),
  body("status").isIn(["present", "absent", "late", "excused"]),
  body("reason").trim().isLength({ min: 5, max: 500 }),
  handleValidation,
  controller.updateAttendance,
);
router.get(
  "/courses/:courseId",
  authorize("instructor", "admin"),
  ...validateId("courseId"),
  controller.getCourseAttendance,
);
router.get(
  "/analytics",
  authorize("instructor", "admin"),
  validateFilters,
  controller.getAnalytics,
);
router.post(
  "/correction-requests",
  authorize("student"),
  body("session_id").isInt({ min: 1 }),
  body("requested_status").isIn(["present", "absent", "late", "excused"]),
  body("reason").trim().isLength({ min: 10, max: 1000 }),
  handleValidation,
  controller.submitCorrectionRequest,
);
router.get(
  "/correction-requests",
  authorize("instructor", "admin"),
  validateFilters,
  controller.listCorrectionRequests,
);
router.patch(
  "/correction-requests/:requestId",
  authorize("instructor", "admin"),
  ...validateId("requestId"),
  body("status").isIn(["approved", "rejected"]),
  body("review_reason").trim().isLength({ min: 5, max: 1000 }),
  handleValidation,
  controller.reviewCorrectionRequest,
);
router.get(
  "/policies",
  authorize("admin"),
  controller.listPolicies,
);
router.put(
  "/policies",
  authorize("admin"),
  body("scope").isIn(["global", "course"]),
  body("course_id").if(body("scope").equals("course")).isInt({ min: 1 }),
  body("minimum_attendance_percentage").isFloat({ min: 0, max: 100 }).toFloat(),
  body("low_attendance_threshold").isFloat({ min: 0, max: 100 }).toFloat(),
  body("exclude_excused_from_denominator").isBoolean().toBoolean(),
  body("allow_excused").isBoolean().toBoolean(),
  handleValidation,
  controller.updatePolicy,
);
router.get(
  "/audit",
  authorize("admin"),
  validateFilters,
  controller.listAuditLogs,
);
router.get(
  "/exports",
  authorize("instructor", "admin"),
  query("format").isIn(["pdf", "xlsx"]),
  ...validateFilters,
  controller.exportReport,
);

module.exports = router;
