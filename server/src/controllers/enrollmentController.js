const { pool } = require("../config/db");

const validId = (value) =>
  typeof value === "string" || typeof value === "number"
    ? /^\d+$/.test(String(value)) && Number(value) > 0
    : false;

function errorResponse(res, status, message) {
  return res.status(status).json({
    success: false,
    message,
  });
}

function getUserId(req) {
  return req.user?.id;
}

function isManagerForCourse(user, course) {
  return (
    user?.role === "admin" ||
    (user?.role === "instructor" &&
      String(user.id) === String(course.instructor_id))
  );
}

async function lockCourse(client, courseId) {
  const result = await client.query(
    `SELECT id, title, status, capacity, enrollment_starts_at,
            enrollment_ends_at, NOW() AS current_time
     FROM courses
     WHERE id = $1
     FOR UPDATE`,
    [courseId],
  );
  return result.rows[0] || null;
}

function enrollmentWindowError(course) {
  const now = new Date(course.current_time).getTime();
  if (
    course.enrollment_starts_at &&
    now < new Date(course.enrollment_starts_at).getTime()
  ) {
    return "Course enrollment has not opened yet.";
  }
  if (
    course.enrollment_ends_at &&
    now >= new Date(course.enrollment_ends_at).getTime()
  ) {
    return "The enrollment period for this course has ended.";
  }
  return null;
}

async function countOccupiedSeats(client, courseId) {
  const result = await client.query(
    `SELECT COUNT(*)::int AS count
     FROM enrollments
     WHERE course_id = $1 AND status IN ('active', 'completed')`,
    [courseId],
  );
  return result.rows[0].count;
}

async function notifyAdministrators(client, type, title, message, linkUrl) {
  await client.query(
    `INSERT INTO notifications (user_id, type, title, message, link_url)
     SELECT id, $1, $2, $3, $4
     FROM users
     WHERE role = 'admin' AND is_active = TRUE`,
    [type, title, message, linkUrl],
  );
}

async function notifyStudent(client, studentId, type, title, message, linkUrl) {
  await client.query(
    `INSERT INTO notifications (user_id, type, title, message, link_url)
     VALUES ($1, $2, $3, $4, $5)`,
    [studentId, type, title, message, linkUrl],
  );
}

// POST /api/enrollments/courses/:courseId
async function enrollInCourse(req, res, next) {
  const { courseId } = req.params;
  const studentId = getUserId(req);

  if (!validId(courseId)) {
    return errorResponse(res, 400, "Invalid course ID.");
  }

  if (req.user?.role !== "student") {
    return errorResponse(res, 403, "Only students can enroll in courses.");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const course = await lockCourse(client, courseId);

    if (!course) {
      await client.query("ROLLBACK");
      return errorResponse(res, 404, "Course not found.");
    }

    const existingResult = await client.query(
      `      SELECT id, student_id, course_id, status, requested_at,
             created_at, updated_at
       FROM enrollments
       WHERE student_id = $1 AND course_id = $2
       FOR UPDATE`,
      [studentId, courseId],
    );
    const existing = existingResult.rows[0];

    if (existing && ["active", "completed", "pending"].includes(existing.status)) {
      await client.query("COMMIT");
      return res.status(200).json({
        success: true,
        message:
          existing.status === "pending"
            ? "Your enrollment request is awaiting administrator approval."
            : "You are already enrolled in this course.",
        data: existing,
      });
    }

    if (course.status !== "published") {
      await client.query("ROLLBACK");
      return errorResponse(
        res,
        400,
        "You can enroll only in published courses.",
      );
    }

    const closedMessage = enrollmentWindowError(course);
    if (closedMessage) {
      await client.query("ROLLBACK");
      return errorResponse(res, 400, closedMessage);
    }

    const occupiedSeats = await countOccupiedSeats(client, courseId);
    if (course.capacity !== null && occupiedSeats >= course.capacity) {
      await client.query("ROLLBACK");
      return errorResponse(res, 409, "This course has reached its enrollment capacity.");
    }

    const result = existing
      ? await client.query(
          `UPDATE enrollments
           SET status = 'pending', requested_at = NOW(), reviewed_at = NULL,
               reviewed_by = NULL, updated_at = NOW()
           WHERE id = $1
           RETURNING id, student_id, course_id, status, requested_at,
                     created_at, updated_at`,
          [existing.id],
        )
      : await client.query(
          `INSERT INTO enrollments
             (student_id, course_id, status, requested_at)
           VALUES ($1, $2, 'pending', NOW())
           RETURNING id, student_id, course_id, status, requested_at,
                     created_at, updated_at`,
          [studentId, courseId],
        );

    await notifyAdministrators(
      client,
      "enrollment_request",
      "Enrollment request",
      `A student requested enrollment in "${course.title}".`,
      "/admin/enrollments",
    );
    await client.query("COMMIT");

    return res.status(201).json({
      success: true,
      message: "Your enrollment request was submitted for administrator approval.",
      data: result.rows[0],
    });
  } catch (error) {
    await client.query("ROLLBACK");
    next(error);
  } finally {
    client.release();
  }
}

async function enrollStudentAsAdmin(req, res, next) {
  const { courseId } = req.params;
  const email =
    typeof req.body.student_email === "string"
      ? req.body.student_email.trim().toLowerCase()
      : "";

  if (!validId(courseId)) {
    return errorResponse(res, 400, "Invalid course ID.");
  }

  if (req.user?.role !== "admin") {
    return errorResponse(res, 403, "Only administrators can enroll another student.");
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) {
    return errorResponse(res, 400, "Enter a valid student email address.");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const course = await lockCourse(client, courseId);

    if (!course) {
      await client.query("ROLLBACK");
      return errorResponse(res, 404, "Course not found.");
    }

    if (course.status !== "published") {
      await client.query("ROLLBACK");
      return errorResponse(res, 400, "Students can enroll only in published courses.");
    }

    const closedMessage = enrollmentWindowError(course);
    if (closedMessage) {
      await client.query("ROLLBACK");
      return errorResponse(res, 400, closedMessage);
    }

    const studentResult = await client.query(
      `SELECT id, full_name, email, is_active, approval_status
       FROM users
       WHERE LOWER(email) = $1 AND role = 'student'
       FOR SHARE`,
      [email],
    );
    const student = studentResult.rows[0];

    if (!student) {
      await client.query("ROLLBACK");
      return errorResponse(res, 404, "Approved student account not found.");
    }

    if (!student.is_active || student.approval_status !== "approved") {
      await client.query("ROLLBACK");
      return errorResponse(
        res,
        403,
        "Only approved, active students can be enrolled.",
      );
    }

    const existingResult = await client.query(
      `SELECT status FROM enrollments
       WHERE student_id = $1 AND course_id = $2
       FOR UPDATE`,
      [student.id, courseId],
    );
    if (
      existingResult.rows[0] &&
      ["active", "completed"].includes(existingResult.rows[0].status)
    ) {
      await client.query("ROLLBACK");
      return errorResponse(res, 409, "This student is already enrolled in the course.");
    }

    const occupiedSeats = await countOccupiedSeats(client, courseId);
    if (course.capacity !== null && occupiedSeats >= course.capacity) {
      await client.query("ROLLBACK");
      return errorResponse(res, 409, "This course has reached its enrollment capacity.");
    }

    const enrollmentResult = await client.query(
      `INSERT INTO enrollments
         (student_id, course_id, status, reviewed_at, reviewed_by)
       VALUES ($1, $2, 'active', NOW(), $3)
       ON CONFLICT (student_id, course_id)
       DO UPDATE SET status = 'active', reviewed_at = NOW(),
                     reviewed_by = $3, updated_at = NOW()
       WHERE enrollments.status IN ('pending', 'cancelled', 'rejected')
       RETURNING id, student_id, course_id, status, created_at, updated_at`,
      [student.id, courseId, req.user.id],
    );

    if (!enrollmentResult.rowCount) {
      await client.query("ROLLBACK");
      return errorResponse(res, 409, "This student is already enrolled in the course.");
    }

    await notifyStudent(
      client,
      student.id,
      "enrollment_approved",
      "Course enrollment approved",
      `An administrator enrolled you in "${course.title}".`,
      `/courses/${courseId}/learn`,
    );

    await client.query("COMMIT");

    return res.status(201).json({
      success: true,
      message: "Student enrolled successfully.",
      data: {
        ...enrollmentResult.rows[0],
        student_name: student.full_name,
        student_email: student.email,
      },
    });
  } catch (error) {
    await client.query("ROLLBACK");
    return next(error);
  } finally {
    client.release();
  }
}

async function enrollStudentsAsAdmin(req, res, next) {
  const rawCourseIds = req.params.courseId
    ? [req.params.courseId]
    : req.body?.course_ids;
  const rawEmails = req.body?.student_emails;

  if (
    !Array.isArray(rawCourseIds) ||
    rawCourseIds.length === 0 ||
    rawCourseIds.length > 100 ||
    rawCourseIds.some((courseId) => !validId(courseId))
  ) {
    return errorResponse(res, 400, "Select between 1 and 100 valid courses.");
  }

  const courseIds = rawCourseIds.map(String);
  if (new Set(courseIds).size !== courseIds.length) {
    return errorResponse(res, 400, "Select each course only once.");
  }

  if (req.user?.role !== "admin") {
    return errorResponse(res, 403, "Only administrators can enroll students.");
  }

  if (!Array.isArray(rawEmails) || rawEmails.length === 0 || rawEmails.length > 100) {
    return errorResponse(res, 400, "Select between 1 and 100 students.");
  }

  if (courseIds.length * rawEmails.length > 100) {
    return errorResponse(res, 400, "Select no more than 100 student-course pairs.");
  }

  const emails = rawEmails.map((email) =>
    typeof email === "string" ? email.trim().toLowerCase() : "",
  );

  if (
    emails.some(
      (email) =>
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255,
    )
  ) {
    return errorResponse(res, 400, "One or more student email addresses are invalid.");
  }

  if (new Set(emails).size !== emails.length) {
    return errorResponse(res, 400, "Select each student only once.");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const courseResult = await client.query(
      `SELECT id, title, status, capacity, enrollment_starts_at,
              enrollment_ends_at, NOW() AS current_time
       FROM courses
       WHERE id = ANY($1::bigint[])
       ORDER BY id
       FOR UPDATE`,
      [courseIds],
    );
    const courses = courseResult.rows;
    if (courses.length !== courseIds.length) {
      await client.query("ROLLBACK");
      return errorResponse(res, 404, "One or more courses could not be found.");
    }

    if (courses.some((course) => course.status !== "published")) {
      await client.query("ROLLBACK");
      return errorResponse(res, 400, "Students can enroll only in published courses.");
    }

    const closedCourse = courses.find((course) => enrollmentWindowError(course));
    if (closedCourse) {
      await client.query("ROLLBACK");
      return errorResponse(res, 400, enrollmentWindowError(closedCourse));
    }

    const studentResult = await client.query(
      `SELECT id, full_name, email, is_active, approval_status
       FROM users
       WHERE LOWER(email) = ANY($1::text[]) AND role = 'student'
       ORDER BY id
       FOR SHARE`,
      [emails],
    );
    const students = studentResult.rows;

    if (students.length !== emails.length) {
      await client.query("ROLLBACK");
      return errorResponse(res, 404, "One or more approved student accounts could not be found.");
    }

    if (
      students.some(
        (student) =>
          !student.is_active || student.approval_status !== "approved",
      )
    ) {
      await client.query("ROLLBACK");
      return errorResponse(
        res,
        403,
        "Only approved, active student accounts can be enrolled.",
      );
    }

    const studentIds = students.map((student) => student.id);
    const existingResult = await client.query(
      `SELECT student_id, course_id, status
       FROM enrollments
       WHERE course_id = ANY($1::bigint[])
         AND student_id = ANY($2::bigint[])
       FOR UPDATE`,
      [courseIds, studentIds],
    );
    const existingByPair = new Map(
      existingResult.rows.map((enrollment) => [
        `${enrollment.student_id}:${enrollment.course_id}`,
        enrollment.status,
      ]),
    );
    for (const course of courses) {
      const newEnrollments = students.filter((student) => {
        const currentStatus = existingByPair.get(`${student.id}:${course.id}`);
        return !["active", "completed"].includes(currentStatus);
      }).length;
      const occupiedSeats = await countOccupiedSeats(client, course.id);
      if (
        course.capacity !== null &&
        occupiedSeats + newEnrollments > course.capacity
      ) {
        await client.query("ROLLBACK");
        return errorResponse(
          res,
          409,
          `There is not enough remaining capacity in "${course.title}" for all selected students.`,
        );
      }
    }

    const enrolled = [];
    const alreadyEnrolled = [];

    for (const course of courses) {
      for (const student of students) {
        const currentStatus = existingByPair.get(`${student.id}:${course.id}`);
        const enrollmentSummary = {
          student_id: student.id,
          student_name: student.full_name,
          student_email: student.email,
          course_id: course.id,
          course_title: course.title,
        };

        if (["active", "completed"].includes(currentStatus)) {
          alreadyEnrolled.push(enrollmentSummary);
          continue;
        }

        const enrollmentResult = await client.query(
          `INSERT INTO enrollments
             (student_id, course_id, status, reviewed_at, reviewed_by)
           VALUES ($1, $2, 'active', NOW(), $3)
           ON CONFLICT (student_id, course_id)
           DO UPDATE SET status = 'active', reviewed_at = NOW(),
                         reviewed_by = $3, updated_at = NOW()
           WHERE enrollments.status IN ('pending', 'cancelled', 'rejected')
           RETURNING id, student_id, course_id, status, created_at, updated_at`,
          [student.id, course.id, req.user.id],
        );

        if (enrollmentResult.rowCount === 0) {
          alreadyEnrolled.push(enrollmentSummary);
          continue;
        }

        enrolled.push({
          ...enrollmentResult.rows[0],
          student_name: student.full_name,
          student_email: student.email,
          course_title: course.title,
        });

        await notifyStudent(
          client,
          student.id,
          "enrollment_approved",
          "Course enrollment approved",
          `An administrator enrolled you in "${course.title}".`,
          `/courses/${course.id}/learn`,
        );
      }
    }

    await client.query("COMMIT");

    const status = enrolled.length > 0 ? 201 : 200;
    return res.status(status).json({
      success: true,
      message: `${enrolled.length} enrollment${enrolled.length === 1 ? "" : "s"} created; ${alreadyEnrolled.length} already enrolled.`,
      data: {
        enrolled,
        already_enrolled: alreadyEnrolled,
      },
    });
  } catch (error) {
    await client.query("ROLLBACK");
    return next(error);
  } finally {
    client.release();
  }
}

// GET /api/enrollments/my
async function getMyEnrollments(req, res, next) {
  if (req.user?.role !== "student") {
    return errorResponse(res, 403, "This endpoint is for students.");
  }

  try {
    const result = await pool.query(
      `SELECT
         e.id AS enrollment_id,
         e.status AS enrollment_status,
         e.created_at AS enrolled_at,
         e.requested_at,
         c.id AS course_id,
         c.title,
         c.slug,
         c.description,
         c.category,
         c.level,
         c.thumbnail_url,
         c.instructor_id,
         u.full_name AS instructor_name,
         COUNT(l.id)::int AS total_lessons,
         COUNT(l.id) FILTER (WHERE lp.completed = TRUE)::int
           AS completed_lessons,
         CASE
           WHEN COUNT(l.id) = 0 THEN 0
           ELSE ROUND(
             100.0 * COUNT(l.id) FILTER (WHERE lp.completed = TRUE)
             / COUNT(l.id)
           )::int
         END AS completion_percentage
       FROM enrollments e
       JOIN courses c ON c.id = e.course_id
       JOIN users u ON u.id = c.instructor_id
       LEFT JOIN modules m ON m.course_id = c.id
       LEFT JOIN lessons l ON l.module_id = m.id
       LEFT JOIN lesson_progress lp
         ON lp.lesson_id = l.id AND lp.enrollment_id = e.id
       WHERE e.student_id = $1
       GROUP BY e.id, e.status, e.created_at, e.requested_at,
                c.id, c.title, c.slug, c.description, c.category, c.level,
                c.thumbnail_url, c.instructor_id, u.id, u.full_name
       ORDER BY COALESCE(e.requested_at, e.created_at) DESC`,
      [getUserId(req)],
    );

    return res.json({ success: true, data: result.rows });
  } catch (error) {
    next(error);
  }
}

// GET /api/enrollments/courses/:courseId
// Students see only their own enrollment; course managers can see all.
async function getCourseEnrollments(req, res, next) {
  const { courseId } = req.params;

  if (!validId(courseId)) {
    return errorResponse(res, 400, "Invalid course ID.");
  }

  try {
    const courseResult = await pool.query(
      `SELECT id, instructor_id, title
       FROM courses WHERE id = $1`,
      [courseId],
    );

    const course = courseResult.rows[0];

    if (!course) {
      return errorResponse(res, 404, "Course not found.");
    }

    const manager = isManagerForCourse(req.user, course);

    if (!manager && req.user?.role !== "student") {
      return errorResponse(res, 403, "You cannot view these enrollments.");
    }

    const params = [courseId];
    let studentFilter = "";

    if (!manager) {
      params.push(getUserId(req));
      studentFilter = "AND e.student_id = $2";
    }

    const result = await pool.query(
      `SELECT
         e.id, e.student_id, e.course_id, e.status,
         e.created_at, e.updated_at, e.requested_at,
         e.reviewed_at, e.reviewed_by,
         u.full_name AS student_name,
         u.email AS student_email,
         COUNT(l.id)::int AS total_lessons,
         COUNT(l.id) FILTER (WHERE lp.completed = TRUE)::int
           AS completed_lessons,
         CASE
           WHEN COUNT(l.id) = 0 THEN 0
           ELSE ROUND(
             100.0 * COUNT(l.id) FILTER (WHERE lp.completed = TRUE)
             / COUNT(l.id)
           )::int
         END AS completion_percentage
       FROM enrollments e
       JOIN users u ON u.id = e.student_id
       LEFT JOIN modules m ON m.course_id = e.course_id
       LEFT JOIN lessons l ON l.module_id = m.id
       LEFT JOIN lesson_progress lp
         ON lp.lesson_id = l.id AND lp.enrollment_id = e.id
       WHERE e.course_id = $1 ${studentFilter}
       GROUP BY e.id, e.student_id, e.course_id, e.status, e.created_at,
                e.updated_at, e.requested_at, e.reviewed_at, e.reviewed_by,
                u.id, u.full_name, u.email
       ORDER BY COALESCE(e.requested_at, e.created_at) DESC`,
      params,
    );

    return res.json({ success: true, data: result.rows });
  } catch (error) {
    next(error);
  }
}

// PATCH /api/enrollments/:id/status
// Students may cancel their own enrollment; only administrators review requests.
async function updateEnrollmentStatus(req, res, next) {
  const { id } = req.params;
  const { status } = req.body;

  if (!validId(id)) {
    return errorResponse(res, 400, "Invalid enrollment ID.");
  }

  if (!["active", "cancelled", "rejected"].includes(status)) {
    return errorResponse(
      res,
      400,
      "Status must be active, cancelled, or rejected. Completion is calculated automatically.",
    );
  }

  if (req.user?.role !== "admin" && req.user?.role !== "student") {
    return errorResponse(res, 403, "Only administrators can review enrollments.");
  }

  const client = await pool.connect();
  let inTransaction = false;

  try {
    await client.query("BEGIN");
    inTransaction = true;
    const courseIdResult = await client.query(
      "SELECT course_id FROM enrollments WHERE id = $1",
      [id],
    );
    if (!courseIdResult.rowCount) {
      await client.query("ROLLBACK");
      inTransaction = false;
      return errorResponse(res, 404, "Enrollment not found.");
    }

    const course = await lockCourse(client, courseIdResult.rows[0].course_id);
    const enrollmentResult = await client.query(
      `SELECT id, student_id, course_id, status
       FROM enrollments
       WHERE id = $1
       FOR UPDATE`,
      [id],
    );
    const enrollment = enrollmentResult.rows[0];

    if (!enrollment || !course) {
      await client.query("ROLLBACK");
      inTransaction = false;
      return errorResponse(res, 404, "Enrollment not found.");
    }

    const isOwnStudent =
      req.user?.role === "student" &&
      String(req.user.id) === String(enrollment.student_id);
    if (isOwnStudent) {
      if (status !== "cancelled" || !["pending", "active"].includes(enrollment.status)) {
        await client.query("ROLLBACK");
        inTransaction = false;
        return errorResponse(res, 403, "You can only cancel your own pending or active enrollment.");
      }
    } else if (req.user?.role !== "admin") {
      await client.query("ROLLBACK");
      inTransaction = false;
      return errorResponse(res, 403, "Only administrators can update enrollment status.");
    }

    if (
      status === "rejected" &&
      enrollment.status !== "pending"
    ) {
      await client.query("ROLLBACK");
      inTransaction = false;
      return errorResponse(res, 409, "Only pending enrollment requests can be rejected.");
    }

    if (status === "active" && course.status !== "published") {
      await client.query("ROLLBACK");
      inTransaction = false;
      return errorResponse(res, 400, "Only enrollments in published courses can be activated.");
    }

    if (status === "active" && enrollment.status === "completed") {
      await client.query("ROLLBACK");
      inTransaction = false;
      return errorResponse(res, 409, "A completed enrollment cannot be reactivated manually.");
    }

    if (status === "active" && !["active", "pending"].includes(enrollment.status)) {
      const closedMessage = enrollmentWindowError(course);
      if (closedMessage) {
        await client.query("ROLLBACK");
        inTransaction = false;
        return errorResponse(res, 400, closedMessage);
      }
    }

    if (
      status === "active" &&
      !["active", "completed"].includes(enrollment.status) &&
      course.capacity !== null &&
      (await countOccupiedSeats(client, course.id)) >= course.capacity
    ) {
      await client.query("ROLLBACK");
      inTransaction = false;
      return errorResponse(res, 409, "This course has reached its enrollment capacity.");
    }

    const isAdminDecision = req.user?.role === "admin";
    const updated = await client.query(
      `UPDATE enrollments
       SET status = $1, updated_at = NOW(),
           reviewed_at = CASE WHEN $3 THEN NOW() ELSE reviewed_at END,
           reviewed_by = CASE WHEN $3 THEN $4 ELSE reviewed_by END
       WHERE id = $2
       RETURNING id, student_id, course_id, status, requested_at,
                 reviewed_at, reviewed_by, created_at, updated_at`,
      [status, id, isAdminDecision, req.user.id],
    );

    if (isAdminDecision && ["active", "rejected"].includes(status)) {
      await notifyStudent(
        client,
        enrollment.student_id,
        status === "active" ? "enrollment_approved" : "enrollment_rejected",
        status === "active" ? "Course enrollment approved" : "Course enrollment request declined",
        status === "active"
          ? `Your request to join "${course.title}" was approved.`
          : `Your request to join "${course.title}" was declined.`,
        status === "active" ? `/courses/${course.id}/learn` : "/my-learning",
      );
    }

    await client.query("COMMIT");
    inTransaction = false;
    return res.json({
      success: true,
      message: "Enrollment status updated.",
      data: updated.rows[0],
    });
  } catch (error) {
    next(error);
    if (inTransaction) await client.query("ROLLBACK");
  } finally {
    client.release();
  }
}

module.exports = {
  enrollInCourse,
  enrollStudentAsAdmin,
  enrollStudentsAsAdmin,
  getMyEnrollments,
  getCourseEnrollments,
  updateEnrollmentStatus,
};
