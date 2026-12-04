const crypto = require("node:crypto");
const { pool } = require("../config/db");

async function notifyAssignmentGraded({
  userId,
  assignmentTitle,
  courseId,
  submissionId,
  grade,
  feedback,
}) {
  const dedupeKey = `assignment_graded:${crypto
    .createHash("sha256")
    .update(`${submissionId}\0${grade}\0${feedback}`)
    .digest("hex")}`;

  try {
    await pool.query(
      `INSERT INTO notifications
         (user_id, type, title, message, link_url, dedupe_key)
       VALUES ($1, 'assignment_graded', 'Assignment graded', $2, $3, $4)
       ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING`,
      [
        userId,
        `Your submission for "${assignmentTitle}" has been graded.`,
        `/courses/${courseId}/assignments`,
        dedupeKey,
      ]
    );
  } catch (error) {
    console.error("Failed to create assignment grade notification:", error.message);
  }
}

async function notifyCourseMaterialPublished({ materialId, courseId, title }) {
  try {
    await pool.query(
      `INSERT INTO notifications
         (user_id, type, title, message, link_url, dedupe_key)
       SELECT e.student_id, 'course_material', 'New course material', $2, $3,
              'course-material:' || $1::text || ':' || e.student_id::text
       FROM enrollments e
       JOIN users u ON u.id = e.student_id
       WHERE e.course_id = $4
         AND e.status IN ('active', 'completed')
         AND u.role = 'student'
         AND u.is_active = TRUE
         AND u.approval_status = 'approved'
       ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING`,
      [
        materialId,
        `Your instructor shared "${title}" in your course.`,
        `/courses/${courseId}/learn`,
        courseId,
      ]
    );
  } catch (error) {
    console.error("Failed to notify students about course material:", error.message);
  }
}

module.exports = { notifyAssignmentGraded, notifyCourseMaterialPublished };
