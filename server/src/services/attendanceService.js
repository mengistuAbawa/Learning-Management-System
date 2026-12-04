const { pool } = require("../config/db");

const ATTENDANCE_STATUSES = new Set(["present", "absent", "late", "excused"]);

class AttendanceError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "AttendanceError";
    this.status = status;
  }
}

function fail(status, message) {
  throw new AttendanceError(status, message);
}

function assertStatus(status) {
  if (!ATTENDANCE_STATUSES.has(status)) {
    fail(400, "Attendance status must be present, absent, late, or excused.");
  }
}

async function transaction(callback) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function requireCourseManager(client, user, courseId) {
  const result = await client.query(
    `SELECT id, instructor_id, title
     FROM courses
     WHERE id = $1`,
    [courseId],
  );
  const course = result.rows[0];
  if (!course) fail(404, "Course not found.");
  if (
    user.role !== "admin" &&
    (user.role !== "instructor" ||
      String(user.id) !== String(course.instructor_id))
  ) {
    fail(403, "You can manage attendance only for your assigned courses.");
  }
  return course;
}

async function requireSessionManager(client, user, sessionId, lock = false) {
  const result = await client.query(
    `SELECT s.*, c.instructor_id, c.title AS course_title
     FROM attendance_sessions s
     JOIN courses c ON c.id = s.course_id
     WHERE s.id = $1
     ${lock ? "FOR UPDATE OF s" : ""}`,
    [sessionId],
  );
  const session = result.rows[0];
  if (!session) fail(404, "Attendance session not found.");
  if (
    user.role !== "admin" &&
    (user.role !== "instructor" ||
      String(user.id) !== String(session.instructor_id))
  ) {
    fail(403, "You can manage attendance only for your assigned courses.");
  }
  return session;
}

async function writeAudit(client, data) {
  await client.query(
    `INSERT INTO attendance_audit_logs
       (actor_user_id, session_id, record_id, course_id, student_id,
        action, reason, before_data, after_data)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)`,
    [
      data.actorId,
      data.sessionId || null,
      data.recordId || null,
      data.courseId || null,
      data.studentId || null,
      data.action,
      data.reason || null,
      data.beforeData ? JSON.stringify(data.beforeData) : null,
      data.afterData ? JSON.stringify(data.afterData) : null,
    ],
  );
}

async function getPolicy(client, courseId) {
  const result = await client.query(
    `SELECT
       COALESCE(course.minimum_attendance_percentage, global.minimum_attendance_percentage)
         AS minimum_attendance_percentage,
       COALESCE(course.low_attendance_threshold, global.low_attendance_threshold)
         AS low_attendance_threshold,
       COALESCE(course.exclude_excused_from_denominator, global.exclude_excused_from_denominator)
         AS exclude_excused_from_denominator,
       COALESCE(course.allow_excused, global.allow_excused) AS allow_excused
     FROM attendance_policies global
     LEFT JOIN attendance_policies course
       ON course.scope = 'course' AND course.course_id = $1
     WHERE global.scope = 'global'
     LIMIT 1`,
    [courseId],
  );
  return result.rows[0];
}

async function createSession(user, input) {
  return transaction(async (client) => {
    await requireCourseManager(client, user, input.course_id);
    const result = await client.query(
      `INSERT INTO attendance_sessions
         (course_id, created_by, title, starts_at, ends_at, time_zone)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, course_id, title, starts_at, ends_at, time_zone,
                 status, created_at`,
      [
        input.course_id,
        user.id,
        input.title.trim(),
        input.starts_at,
        input.ends_at,
        input.time_zone || "UTC",
      ],
    );
    const session = result.rows[0];
    await writeAudit(client, {
      actorId: user.id,
      sessionId: session.id,
      courseId: session.course_id,
      action: "session_created",
      afterData: session,
    });
    return session;
  });
}

function buildSessionFilters(query, user, values) {
  const conditions = [];
  if (user.role === "instructor") {
    values.push(user.id);
    conditions.push(`c.instructor_id = $${values.length}`);
  }
  for (const [key, column] of [
    ["course_id", "s.course_id"],
    ["session_status", "s.status"],
    ["instructor_id", "c.instructor_id"],
    ["student_id", "r.student_id"],
    ["record_status", "r.status"],
  ]) {
    if (query[key]) {
      values.push(query[key]);
      conditions.push(`${column} = $${values.length}`);
    }
  }
  if (query.start_date) {
    values.push(query.start_date);
    conditions.push(`s.starts_at >= $${values.length}::date`);
  }
  if (query.end_date) {
    values.push(query.end_date);
    conditions.push(`s.starts_at < ($${values.length}::date + INTERVAL '1 day')`);
  }
  return conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
}

async function listSessions(user, query) {
  const values = [];
  const where = buildSessionFilters(query, user, values);
  const limit = Math.min(Math.max(Number(query.limit) || 25, 1), 100);
  const offset = Math.max(Number(query.offset) || 0, 0);
  values.push(limit, offset);
  const result = await pool.query(
    `SELECT s.id, s.course_id, c.title AS course_title, c.instructor_id,
            u.full_name AS instructor_name, s.title, s.starts_at, s.ends_at,
            s.time_zone, s.attendance_method, s.status, s.started_at, s.closed_at,
            s.created_at,
            COUNT(DISTINCT r.id)::int AS recorded_students,
            COUNT(DISTINCT r.id) FILTER (WHERE r.status = 'present')::int AS present_count,
            COUNT(DISTINCT r.id) FILTER (WHERE r.status = 'absent')::int AS absent_count,
            COUNT(DISTINCT r.id) FILTER (WHERE r.status = 'late')::int AS late_count,
            COUNT(DISTINCT r.id) FILTER (WHERE r.status = 'excused')::int AS excused_count,
            COUNT(*) OVER()::int AS total
     FROM attendance_sessions s
     JOIN courses c ON c.id = s.course_id
     JOIN users u ON u.id = c.instructor_id
     LEFT JOIN attendance_records r ON r.session_id = s.id
     ${where}
     GROUP BY s.id, c.id, u.id
     ORDER BY s.starts_at DESC, s.id DESC
     LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values,
  );
  return {
    sessions: result.rows,
    pagination: {
      limit,
      offset,
      total: result.rows[0]?.total || 0,
    },
  };
}

async function startSession(user, sessionId) {
  return transaction(async (client) => {
    const session = await requireSessionManager(client, user, sessionId, true);
    if (session.status !== "scheduled") {
      fail(409, "Only a scheduled attendance session can be started.");
    }
    const result = await client.query(
      `UPDATE attendance_sessions
       SET status = 'open', started_at = NOW(), updated_at = NOW()
       WHERE id = $1
       RETURNING id, course_id, title, starts_at, ends_at, status, started_at`,
      [sessionId],
    );
    await writeAudit(client, {
      actorId: user.id,
      sessionId,
      courseId: session.course_id,
      action: "session_started",
      beforeData: { status: session.status },
      afterData: result.rows[0],
    });
    return result.rows[0];
  });
}

async function createLowAttendanceNotifications(client, session) {
  await client.query(
    `WITH policy AS (
       SELECT COALESCE(course.low_attendance_threshold, global.low_attendance_threshold)
                AS threshold,
              COALESCE(course.exclude_excused_from_denominator,
                       global.exclude_excused_from_denominator) AS exclude_excused
       FROM attendance_policies global
       LEFT JOIN attendance_policies course
         ON course.scope = 'course' AND course.course_id = $1
       WHERE global.scope = 'global'
     ),
     totals AS (
       SELECT e.student_id,
              COUNT(s.id) FILTER (
                WHERE COALESCE(r.status, 'absent') <> 'excused'
                   OR NOT policy.exclude_excused
              ) AS eligible,
              COUNT(s.id) FILTER (
                WHERE COALESCE(r.status, 'absent') IN ('present', 'late')
              ) AS attended
       FROM enrollments e
       CROSS JOIN policy
       JOIN attendance_sessions s
         ON s.course_id = e.course_id
        AND s.status = 'closed'
        AND s.starts_at >= e.created_at
       LEFT JOIN attendance_records r
         ON r.session_id = s.id AND r.student_id = e.student_id
       WHERE e.course_id = $1
         AND e.status IN ('active', 'completed')
       GROUP BY e.student_id, policy.threshold
     )
     INSERT INTO notifications (user_id, type, title, message, link_url, dedupe_key)
     SELECT student_id, 'attendance_warning', 'Low attendance warning',
            'Your attendance for this course is below the institutional threshold.',
            '/attendance',
            'attendance-low:' || $2::text || ':' || student_id::text
     FROM totals, policy
     WHERE eligible > 0
       AND (attended::numeric / eligible) * 100 < policy.threshold
     ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING`,
    [session.course_id, session.id],
  );
}

async function closeSession(user, sessionId) {
  return transaction(async (client) => {
    const session = await requireSessionManager(client, user, sessionId, true);
    if (session.status !== "open") {
      fail(409, "Only an open attendance session can be closed.");
    }
    await client.query(
      `UPDATE attendance_sessions
       SET status = 'closed', closed_at = NOW(), updated_at = NOW()
       WHERE id = $1`,
      [sessionId],
    );
    const absentRows = await client.query(
      `INSERT INTO attendance_records
         (session_id, course_id, student_id, status, marked_by)
       SELECT $1, e.course_id, e.student_id, 'absent', $2
       FROM enrollments e
       WHERE e.course_id = $3
         AND e.status IN ('active', 'completed')
         AND e.created_at <= $4
       ON CONFLICT (session_id, student_id) DO NOTHING
       RETURNING id, student_id, status`,
      [sessionId, user.id, session.course_id, session.starts_at],
    );
    for (const record of absentRows.rows) {
      await writeAudit(client, {
        actorId: user.id,
        sessionId,
        recordId: record.id,
        courseId: session.course_id,
        studentId: record.student_id,
        action: "attendance_defaulted_absent",
        reason: "Session closed without a submitted attendance record.",
        afterData: { status: record.status },
      });
    }
    await writeAudit(client, {
      actorId: user.id,
      sessionId,
      courseId: session.course_id,
      action: "session_closed",
      beforeData: { status: session.status },
      afterData: { status: "closed" },
    });
    await createLowAttendanceNotifications(client, session);
    return { id: sessionId, status: "closed", defaulted_absent: absentRows.rowCount };
  });
}

async function getSessionStudents(user, sessionId) {
  const session = await requireSessionManager(pool, user, sessionId);
  const policy = await getPolicy(pool, session.course_id);
  const result = await pool.query(
    `SELECT e.student_id, u.full_name AS student_name, u.email,
            r.id AS record_id, COALESCE(r.status, 'absent') AS status,
            r.updated_at AS marked_at,
            CASE WHEN r.id IS NULL THEN FALSE ELSE TRUE END AS recorded
     FROM enrollments e
     JOIN users u ON u.id = e.student_id
     LEFT JOIN attendance_records r
       ON r.session_id = $1 AND r.student_id = e.student_id
     WHERE e.course_id = $2
       AND e.status IN ('active', 'completed')
       AND e.created_at <= $3
     ORDER BY u.full_name, e.student_id`,
    [sessionId, session.course_id, session.starts_at],
  );
  return { session, policy, students: result.rows };
}

async function markAttendance(user, sessionId, input) {
  assertStatus(input.status);
  return transaction(async (client) => {
    const session = await requireSessionManager(client, user, sessionId, true);
    if (session.status !== "open") {
      fail(409, "Attendance can be marked only while the session is open.");
    }
    if (input.status === "excused" && !(await getPolicy(client, session.course_id)).allow_excused) {
      fail(403, "Excused attendance is disabled by the course policy.");
    }
    const enrollment = await client.query(
      `SELECT 1
       FROM enrollments
       WHERE student_id = $1 AND course_id = $2
         AND status IN ('active', 'completed')
         AND created_at <= $3
       FOR SHARE`,
      [input.student_id, session.course_id, session.starts_at],
    );
    if (!enrollment.rowCount) fail(403, "Only enrolled students can be marked.");
    const inserted = await client.query(
      `INSERT INTO attendance_records
         (session_id, course_id, student_id, status, marked_by)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (session_id, student_id) DO NOTHING
       RETURNING id, session_id, course_id, student_id, status, marked_by,
                 created_at, updated_at`,
      [sessionId, session.course_id, input.student_id, input.status, user.id],
    );
    if (!inserted.rowCount) {
      fail(409, "Attendance is already recorded. Use the update action with a reason.");
    }
    const record = inserted.rows[0];
    await writeAudit(client, {
      actorId: user.id,
      sessionId,
      recordId: record.id,
      courseId: session.course_id,
      studentId: record.student_id,
      action: "attendance_marked",
      afterData: { status: record.status },
    });
    return record;
  });
}

async function markBulkAttendance(user, sessionId, input) {
  if (!Array.isArray(input.records) || input.records.length < 1 || input.records.length > 500) {
    fail(400, "Provide between 1 and 500 attendance records.");
  }
  const ids = input.records.map((record) => String(record.student_id));
  if (new Set(ids).size !== ids.length) fail(400, "A student may appear only once per bulk request.");
  for (const record of input.records) assertStatus(record.status);

  return transaction(async (client) => {
    const session = await requireSessionManager(client, user, sessionId, true);
    if (session.status !== "open") {
      fail(409, "Attendance can be marked only while the session is open.");
    }
    const policy = await getPolicy(client, session.course_id);
    if (!policy.allow_excused && input.records.some((record) => record.status === "excused")) {
      fail(403, "Excused attendance is disabled by the course policy.");
    }
    const enrolled = await client.query(
      `SELECT student_id
       FROM enrollments
       WHERE course_id = $1
         AND student_id = ANY($2::bigint[])
         AND status IN ('active', 'completed')
         AND created_at <= $3`,
      [session.course_id, ids, session.starts_at],
    );
    if (enrolled.rowCount !== ids.length) {
      fail(403, "Every student must be enrolled in this course for the session.");
    }
    const existing = await client.query(
      `SELECT student_id
       FROM attendance_records
       WHERE session_id = $1 AND student_id = ANY($2::bigint[])`,
      [sessionId, ids],
    );
    if (existing.rowCount) {
      fail(409, "Some students already have attendance records. Update them individually with a reason.");
    }
    const records = [];
    for (const item of input.records) {
      const result = await client.query(
        `INSERT INTO attendance_records
           (session_id, course_id, student_id, status, marked_by)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, student_id, status`,
        [sessionId, session.course_id, item.student_id, item.status, user.id],
      );
      const record = result.rows[0];
      records.push(record);
      await writeAudit(client, {
        actorId: user.id,
        sessionId,
        recordId: record.id,
        courseId: session.course_id,
        studentId: record.student_id,
        action: "attendance_marked",
        reason: "Bulk attendance marking.",
        afterData: { status: record.status },
      });
    }
    return records;
  });
}

async function updateAttendance(user, recordId, input) {
  assertStatus(input.status);
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (reason.length < 5 || reason.length > 500) {
    fail(400, "A modification reason between 5 and 500 characters is required.");
  }
  return transaction(async (client) => {
    const result = await client.query(
      `SELECT r.*, s.status AS session_status, c.instructor_id
       FROM attendance_records r
       JOIN attendance_sessions s ON s.id = r.session_id
       JOIN courses c ON c.id = r.course_id
       WHERE r.id = $1
       FOR UPDATE OF r, s`,
      [recordId],
    );
    const record = result.rows[0];
    if (!record) fail(404, "Attendance record not found.");
    if (
      user.role !== "admin" &&
      (user.role !== "instructor" ||
        String(user.id) !== String(record.instructor_id))
    ) {
      fail(403, "You can manage attendance only for your assigned courses.");
    }
    if (record.session_status !== "open") {
      fail(409, "Closed sessions can be changed only through an approved correction request.");
    }
    if (input.status === "excused" && !(await getPolicy(client, record.course_id)).allow_excused) {
      fail(403, "Excused attendance is disabled by the course policy.");
    }
    const updated = await client.query(
      `UPDATE attendance_records
       SET status = $2, marked_by = $3, modification_reason = $4, updated_at = NOW()
       WHERE id = $1
       RETURNING id, session_id, course_id, student_id, status, marked_by,
                 modification_reason, updated_at`,
      [recordId, input.status, user.id, reason],
    );
    await writeAudit(client, {
      actorId: user.id,
      sessionId: record.session_id,
      recordId,
      courseId: record.course_id,
      studentId: record.student_id,
      action: "attendance_updated",
      reason,
      beforeData: { status: record.status },
      afterData: { status: input.status },
    });
    return updated.rows[0];
  });
}

async function getMyAttendance(studentId, instructorId = null) {
  const [summary, history] = await Promise.all([
    pool.query(
      `SELECT c.id AS course_id, c.title AS course_title,
              e.status AS enrollment_status,
              COUNT(s.id) FILTER (
                WHERE COALESCE(r.status, 'absent') <> 'excused'
                   OR NOT COALESCE(cp.exclude_excused_from_denominator,
                                   gp.exclude_excused_from_denominator)
              )::int AS eligible_sessions,
              COUNT(s.id) FILTER (WHERE COALESCE(r.status, 'absent') = 'present')::int
                AS present_sessions,
              COUNT(s.id) FILTER (WHERE COALESCE(r.status, 'absent') = 'absent')::int
                AS absent_sessions,
              COUNT(s.id) FILTER (WHERE COALESCE(r.status, 'absent') = 'late')::int
                AS late_sessions,
              COUNT(s.id) FILTER (WHERE COALESCE(r.status, 'absent') = 'excused')::int
                AS excused_sessions,
              CASE WHEN COUNT(s.id) FILTER (
                WHERE COALESCE(r.status, 'absent') <> 'excused'
                   OR NOT COALESCE(cp.exclude_excused_from_denominator,
                                   gp.exclude_excused_from_denominator)
              ) = 0 THEN 0
              ELSE ROUND(
                100.0 * COUNT(s.id) FILTER (
                  WHERE COALESCE(r.status, 'absent') IN ('present', 'late')
                ) / COUNT(s.id) FILTER (
                  WHERE COALESCE(r.status, 'absent') <> 'excused'
                     OR NOT COALESCE(cp.exclude_excused_from_denominator,
                                     gp.exclude_excused_from_denominator)
                ), 2
              ) END AS attendance_percentage,
              COALESCE(cp.minimum_attendance_percentage,
                       gp.minimum_attendance_percentage) AS minimum_attendance_percentage
       FROM enrollments e
       JOIN courses c ON c.id = e.course_id
       CROSS JOIN attendance_policies gp
       LEFT JOIN attendance_policies cp
         ON cp.scope = 'course' AND cp.course_id = e.course_id
       LEFT JOIN attendance_sessions s
         ON s.course_id = e.course_id
        AND s.status = 'closed'
        AND s.starts_at >= e.created_at
       LEFT JOIN attendance_records r
         ON r.session_id = s.id AND r.student_id = e.student_id
       WHERE e.student_id = $1
         AND e.status IN ('active', 'completed')
         AND ($2::bigint IS NULL OR c.instructor_id = $2)
         AND gp.scope = 'global'
       GROUP BY c.id, e.status, cp.minimum_attendance_percentage,
                gp.minimum_attendance_percentage,
                cp.exclude_excused_from_denominator,
                gp.exclude_excused_from_denominator
       ORDER BY c.title`,
      [studentId, instructorId],
    ),
    pool.query(
      `SELECT s.id AS session_id, s.course_id, c.title AS course_title,
              s.title AS session_title, s.starts_at, s.ends_at,
              COALESCE(r.status, 'absent') AS status,
              cr.status AS correction_status, cr.id AS correction_request_id
       FROM enrollments e
       JOIN attendance_sessions s ON s.course_id = e.course_id
       JOIN courses c ON c.id = s.course_id
       LEFT JOIN attendance_records r
         ON r.session_id = s.id AND r.student_id = e.student_id
       LEFT JOIN LATERAL (
         SELECT id, status
         FROM attendance_correction_requests
         WHERE session_id = s.id AND student_id = e.student_id
         ORDER BY created_at DESC
         LIMIT 1
       ) cr ON TRUE
       WHERE e.student_id = $1 AND e.status IN ('active', 'completed')
         AND s.status = 'closed' AND s.starts_at >= e.created_at
         AND ($2::bigint IS NULL OR c.instructor_id = $2)
       ORDER BY s.starts_at DESC`,
      [studentId, instructorId],
    ),
  ]);
  return { courses: summary.rows, history: history.rows };
}

async function getStudentAttendance(user, studentId) {
  if (!["admin", "instructor"].includes(user.role)) {
    fail(403, "You cannot view another student's attendance.");
  }
  return getMyAttendance(
    studentId,
    user.role === "instructor" ? user.id : null,
  );
}

async function getCourseAttendance(user, courseId) {
  await requireCourseManager(pool, user, courseId);
  const result = await pool.query(
    `SELECT e.student_id, u.full_name AS student_name, u.email,
            COUNT(s.id) FILTER (
              WHERE COALESCE(r.status, 'absent') <> 'excused'
                 OR NOT COALESCE(cp.exclude_excused_from_denominator,
                                 gp.exclude_excused_from_denominator)
            )::int AS eligible_sessions,
            COUNT(s.id) FILTER (WHERE COALESCE(r.status, 'absent') = 'present')::int
              AS present_sessions,
            COUNT(s.id) FILTER (WHERE COALESCE(r.status, 'absent') = 'absent')::int
              AS absent_sessions,
            COUNT(s.id) FILTER (WHERE COALESCE(r.status, 'absent') = 'late')::int
              AS late_sessions,
            COUNT(s.id) FILTER (WHERE COALESCE(r.status, 'absent') = 'excused')::int
              AS excused_sessions,
            COALESCE(cp.minimum_attendance_percentage,
                     gp.minimum_attendance_percentage) AS minimum_attendance_percentage,
            CASE WHEN COUNT(s.id) FILTER (
              WHERE COALESCE(r.status, 'absent') <> 'excused'
                 OR NOT COALESCE(cp.exclude_excused_from_denominator,
                                 gp.exclude_excused_from_denominator)
            ) = 0 THEN 0
            ELSE ROUND(
              100.0 * COUNT(s.id) FILTER (
                WHERE COALESCE(r.status, 'absent') IN ('present', 'late')
              ) / COUNT(s.id) FILTER (
                WHERE COALESCE(r.status, 'absent') <> 'excused'
                   OR NOT COALESCE(cp.exclude_excused_from_denominator,
                                   gp.exclude_excused_from_denominator)
              ), 2
            ) END AS attendance_percentage
     FROM enrollments e
     JOIN users u ON u.id = e.student_id
     CROSS JOIN attendance_policies gp
     LEFT JOIN attendance_policies cp
       ON cp.scope = 'course' AND cp.course_id = e.course_id
     LEFT JOIN attendance_sessions s
       ON s.course_id = e.course_id AND s.status = 'closed'
      AND s.starts_at >= e.created_at
     LEFT JOIN attendance_records r
       ON r.session_id = s.id AND r.student_id = e.student_id
     WHERE e.course_id = $1 AND e.status IN ('active', 'completed')
       AND gp.scope = 'global'
     GROUP BY e.student_id, u.full_name, u.email,
              cp.minimum_attendance_percentage,
              gp.minimum_attendance_percentage,
              cp.exclude_excused_from_denominator,
              gp.exclude_excused_from_denominator
     ORDER BY u.full_name`,
    [courseId],
  );
  return result.rows;
}

async function getAnalytics(user, query) {
  const values = [];
  const filters = buildSessionFilters(query, user, values);
  const result = await pool.query(
    `SELECT COUNT(DISTINCT s.id)::int AS total_sessions,
            COUNT(DISTINCT r.id) FILTER (WHERE s.status = 'closed' AND r.status = 'present')::int AS present_count,
            COUNT(DISTINCT r.id) FILTER (WHERE s.status = 'closed' AND r.status = 'absent')::int AS absent_count,
            COUNT(DISTINCT r.id) FILTER (WHERE s.status = 'closed' AND r.status = 'late')::int AS late_count,
            COUNT(DISTINCT r.id) FILTER (WHERE s.status = 'closed' AND r.status = 'excused')::int AS excused_count,
            CASE WHEN COUNT(r.id) FILTER (
              WHERE s.status = 'closed'
                AND (r.status <> 'excused'
                 OR NOT COALESCE(cp.exclude_excused_from_denominator,
                                 gp.exclude_excused_from_denominator))
            ) = 0 THEN 0
            ELSE ROUND(
              100.0 * COUNT(r.id) FILTER (
                WHERE s.status = 'closed' AND r.status IN ('present', 'late')
              ) /
              COUNT(r.id) FILTER (
                WHERE s.status = 'closed'
                  AND (r.status <> 'excused'
                   OR NOT COALESCE(cp.exclude_excused_from_denominator,
                                   gp.exclude_excused_from_denominator))
              ), 2
            ) END AS attendance_percentage
     FROM attendance_sessions s
     JOIN courses c ON c.id = s.course_id
     CROSS JOIN attendance_policies gp
     LEFT JOIN attendance_policies cp
       ON cp.scope = 'course' AND cp.course_id = s.course_id
     LEFT JOIN attendance_records r ON r.session_id = s.id
     ${filters ? `${filters} AND gp.scope = 'global'` : "WHERE gp.scope = 'global'"}`,
    values,
  );
  const courseValues = [];
  const courseFilters = buildSessionFilters(query, user, courseValues);
  const courseRows = await pool.query(
    `SELECT c.id AS course_id, c.title AS course_title,
            COUNT(DISTINCT s.id)::int AS total_sessions,
            COUNT(r.id) FILTER (WHERE r.status = 'present')::int AS present_count,
            COUNT(r.id) FILTER (WHERE r.status = 'absent')::int AS absent_count,
            COUNT(r.id) FILTER (WHERE r.status = 'late')::int AS late_count,
            COUNT(r.id) FILTER (WHERE r.status = 'excused')::int AS excused_count,
            COUNT(r.id) FILTER (
              WHERE r.status <> 'excused'
                 OR NOT COALESCE(cp.exclude_excused_from_denominator,
                                 gp.exclude_excused_from_denominator)
            )::int AS eligible_count,
            CASE WHEN COUNT(r.id) FILTER (
              WHERE r.status <> 'excused'
                 OR NOT COALESCE(cp.exclude_excused_from_denominator,
                                 gp.exclude_excused_from_denominator)
            ) = 0 THEN 0
            ELSE ROUND(
              100.0 * COUNT(r.id) FILTER (WHERE r.status IN ('present', 'late')) /
              COUNT(r.id) FILTER (
                WHERE r.status <> 'excused'
                   OR NOT COALESCE(cp.exclude_excused_from_denominator,
                                   gp.exclude_excused_from_denominator)
              ), 2
            ) END AS attendance_percentage,
            COALESCE(cp.minimum_attendance_percentage,
                     gp.minimum_attendance_percentage) AS minimum_attendance_percentage,
            u.id AS instructor_id, u.full_name AS instructor_name
     FROM courses c
     JOIN users u ON u.id = c.instructor_id
     CROSS JOIN attendance_policies gp
     LEFT JOIN attendance_policies cp
       ON cp.scope = 'course' AND cp.course_id = c.id
     LEFT JOIN attendance_sessions s ON s.course_id = c.id AND s.status = 'closed'
     LEFT JOIN attendance_records r ON r.session_id = s.id
     ${courseFilters}
     ${courseFilters ? "AND gp.scope = 'global'" : "WHERE gp.scope = 'global'"}
     GROUP BY c.id, u.id, cp.minimum_attendance_percentage,
              gp.minimum_attendance_percentage, cp.exclude_excused_from_denominator,
              gp.exclude_excused_from_denominator
     ORDER BY c.title`,
    courseValues,
  );
  const instructorRows = await pool.query(
    `SELECT u.id AS instructor_id, u.full_name AS instructor_name,
            COUNT(DISTINCT c.id)::int AS total_courses,
            COUNT(DISTINCT s.id)::int AS total_sessions,
            COUNT(r.id) FILTER (WHERE r.status = 'present')::int AS present_count,
            COUNT(r.id) FILTER (WHERE r.status = 'absent')::int AS absent_count,
            COUNT(r.id) FILTER (WHERE r.status = 'late')::int AS late_count,
            COUNT(r.id) FILTER (WHERE r.status = 'excused')::int AS excused_count,
            CASE WHEN COUNT(r.id) FILTER (
              WHERE r.status <> 'excused'
                 OR NOT COALESCE(cp.exclude_excused_from_denominator,
                                 gp.exclude_excused_from_denominator)
            ) = 0 THEN 0
            ELSE ROUND(
              100.0 * COUNT(r.id) FILTER (WHERE r.status IN ('present', 'late')) /
              COUNT(r.id) FILTER (
                WHERE r.status <> 'excused'
                   OR NOT COALESCE(cp.exclude_excused_from_denominator,
                                   gp.exclude_excused_from_denominator)
              ), 2
            ) END AS attendance_percentage
     FROM users u
     JOIN courses c ON c.instructor_id = u.id
     CROSS JOIN attendance_policies gp
     LEFT JOIN attendance_policies cp
       ON cp.scope = 'course' AND cp.course_id = c.id
     LEFT JOIN attendance_sessions s ON s.course_id = c.id AND s.status = 'closed'
     LEFT JOIN attendance_records r ON r.session_id = s.id
     ${courseFilters}
     ${courseFilters ? "AND gp.scope = 'global'" : "WHERE gp.scope = 'global'"}
     GROUP BY u.id, gp.exclude_excused_from_denominator
     ORDER BY u.full_name`,
    courseValues,
  );
  return {
    overview: result.rows[0],
    courses: courseRows.rows,
    instructors: instructorRows.rows,
  };
}

async function submitCorrectionRequest(user, input) {
  return transaction(async (client) => {
    const sessionResult = await client.query(
      `SELECT id, course_id, status, starts_at
       FROM attendance_sessions
       WHERE id = $1
       FOR SHARE`,
      [input.session_id],
    );
    const session = sessionResult.rows[0];
    if (!session) fail(404, "Attendance session not found.");
    if (session.status !== "closed") fail(409, "Corrections can be requested only for closed sessions.");
    const enrollment = await client.query(
      `SELECT 1 FROM enrollments
       WHERE student_id = $1 AND course_id = $2
         AND status IN ('active', 'completed') AND created_at <= $3`,
      [user.id, session.course_id, session.starts_at],
    );
    if (!enrollment.rowCount) fail(403, "You are not enrolled in this course.");
    const policy = await getPolicy(client, session.course_id);
    if (input.requested_status === "excused" && !policy.allow_excused) {
      fail(403, "Excused attendance is disabled by the course policy.");
    }
    const result = await client.query(
      `INSERT INTO attendance_correction_requests
         (session_id, course_id, student_id, requested_status, request_reason)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, session_id, course_id, student_id, requested_status,
                 request_reason, status, created_at`,
      [session.id, session.course_id, user.id, input.requested_status, input.reason.trim()],
    );
    const request = result.rows[0];
    await writeAudit(client, {
      actorId: user.id,
      sessionId: session.id,
      courseId: session.course_id,
      studentId: user.id,
      action: "correction_requested",
      reason: input.reason.trim(),
      afterData: { request_id: request.id, requested_status: request.requested_status },
    });
    return request;
  }).catch((error) => {
    if (error.code === "23505") fail(409, "A correction request is already pending for this session.");
    throw error;
  });
}

async function listCorrectionRequests(user, query) {
  const values = [];
  const conditions = [];
  if (user.role === "instructor") {
    values.push(user.id);
    conditions.push(`c.instructor_id = $${values.length}`);
  }
  if (query.status) {
    values.push(query.status);
    conditions.push(`cr.status = $${values.length}`);
  }
  if (query.course_id) {
    values.push(query.course_id);
    conditions.push(`cr.course_id = $${values.length}`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const result = await pool.query(
    `SELECT cr.id, cr.session_id, cr.course_id, c.title AS course_title,
            cr.student_id, u.full_name AS student_name, u.email AS student_email,
            s.title AS session_title, s.starts_at, cr.requested_status,
            cr.request_reason, cr.status, cr.reviewed_by, cr.review_reason,
            cr.created_at, cr.updated_at
     FROM attendance_correction_requests cr
     JOIN courses c ON c.id = cr.course_id
     JOIN users u ON u.id = cr.student_id
     JOIN attendance_sessions s ON s.id = cr.session_id
     ${where}
     ORDER BY cr.created_at DESC
     LIMIT 200`,
    values,
  );
  return result.rows;
}

async function reviewCorrectionRequest(user, requestId, input) {
  if (!["approved", "rejected"].includes(input.status)) {
    fail(400, "Correction status must be approved or rejected.");
  }
  const reviewReason = typeof input.review_reason === "string"
    ? input.review_reason.trim()
    : "";
  if (reviewReason.length < 5 || reviewReason.length > 1000) {
    fail(400, "A review reason between 5 and 1000 characters is required.");
  }
  return transaction(async (client) => {
    const result = await client.query(
      `SELECT cr.*, s.status AS session_status, s.title AS session_title,
              c.instructor_id
       FROM attendance_correction_requests cr
       JOIN attendance_sessions s ON s.id = cr.session_id
       JOIN courses c ON c.id = cr.course_id
       WHERE cr.id = $1
       FOR UPDATE OF cr`,
      [requestId],
    );
    const request = result.rows[0];
    if (!request) fail(404, "Correction request not found.");
    if (
      user.role !== "admin" &&
      (user.role !== "instructor" ||
        String(user.id) !== String(request.instructor_id))
    ) {
      fail(403, "You can review requests only for your assigned courses.");
    }
    if (request.status !== "pending") fail(409, "This correction request has already been reviewed.");
    const before = await client.query(
      `SELECT id, status FROM attendance_records
       WHERE session_id = $1 AND student_id = $2
       FOR UPDATE`,
      [request.session_id, request.student_id],
    );
    if (input.status === "approved") {
      const policy = await getPolicy(client, request.course_id);
      if (request.requested_status === "excused" && !policy.allow_excused) {
        fail(403, "Excused attendance is disabled by the course policy.");
      }
      const record = await client.query(
        `INSERT INTO attendance_records
           (session_id, course_id, student_id, status, marked_by, modification_reason)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (session_id, student_id) DO UPDATE
           SET status = EXCLUDED.status,
               marked_by = EXCLUDED.marked_by,
               modification_reason = EXCLUDED.modification_reason,
               updated_at = NOW()
         RETURNING id, status`,
        [
          request.session_id,
          request.course_id,
          request.student_id,
          request.requested_status,
          user.id,
          reviewReason,
        ],
      );
      await writeAudit(client, {
        actorId: user.id,
        sessionId: request.session_id,
        recordId: record.rows[0].id,
        courseId: request.course_id,
        studentId: request.student_id,
        action: "correction_approved",
        reason: reviewReason,
        beforeData: before.rows[0] || null,
        afterData: { status: record.rows[0].status, request_id: request.id },
      });
    }
    const updated = await client.query(
      `UPDATE attendance_correction_requests
       SET status = $2, reviewed_by = $3, review_reason = $4, updated_at = NOW()
       WHERE id = $1
       RETURNING id, status, reviewed_by, review_reason, updated_at`,
      [requestId, input.status, user.id, reviewReason],
    );
    await writeAudit(client, {
      actorId: user.id,
      sessionId: request.session_id,
      courseId: request.course_id,
      studentId: request.student_id,
      action: `correction_${input.status}`,
      reason: reviewReason,
      beforeData: { status: request.status },
      afterData: { status: input.status, request_id: request.id },
    });
    await client.query(
      `INSERT INTO notifications (user_id, type, title, message, link_url, dedupe_key)
       VALUES ($1, 'attendance_correction', $2, $3, '/attendance', $4)
       ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING`,
      [
        request.student_id,
        input.status === "approved"
          ? "Attendance correction approved"
          : "Attendance correction rejected",
        input.status === "approved"
          ? `Your attendance correction for "${request.session_title}" was approved.`
          : `Your attendance correction for "${request.session_title}" was rejected.`,
        `attendance-correction:${request.id}:${input.status}`,
      ],
    );
    return updated.rows[0];
  });
}

async function listPolicies() {
  const result = await pool.query(
    `SELECT p.id, p.scope, p.course_id, c.title AS course_title,
            p.minimum_attendance_percentage, p.low_attendance_threshold,
            p.exclude_excused_from_denominator, p.allow_excused, p.updated_at
     FROM attendance_policies p
     LEFT JOIN courses c ON c.id = p.course_id
     ORDER BY p.scope, c.title`,
  );
  return result.rows;
}

async function updatePolicy(user, input) {
  return transaction(async (client) => {
    if (input.scope === "course") await requireCourseManager(client, user, input.course_id);
    const conflictTarget = input.scope === "course"
      ? "ON CONFLICT (course_id) WHERE scope = 'course'"
      : "ON CONFLICT (scope) WHERE scope = 'global'";
    const result = await client.query(
      `INSERT INTO attendance_policies
         (scope, course_id, minimum_attendance_percentage,
          low_attendance_threshold, exclude_excused_from_denominator, allow_excused)
       VALUES ($1, $2, $3, $4, $5, $6)
       ${conflictTarget} DO UPDATE
         SET minimum_attendance_percentage = EXCLUDED.minimum_attendance_percentage,
             low_attendance_threshold = EXCLUDED.low_attendance_threshold,
             exclude_excused_from_denominator = EXCLUDED.exclude_excused_from_denominator,
             allow_excused = EXCLUDED.allow_excused,
             updated_at = NOW()
       RETURNING id, scope, course_id, minimum_attendance_percentage,
                 low_attendance_threshold, exclude_excused_from_denominator,
                 allow_excused, updated_at`,
      [
        input.scope,
        input.scope === "course" ? input.course_id : null,
        input.minimum_attendance_percentage,
        input.low_attendance_threshold,
        input.exclude_excused_from_denominator,
        input.allow_excused,
      ],
    );
    await writeAudit(client, {
      actorId: user.id,
      courseId: input.scope === "course" ? input.course_id : null,
      action: "policy_updated",
      afterData: result.rows[0],
    });
    return result.rows[0];
  });
}

async function listAuditLogs(query) {
  const values = [];
  const filters = [];
  for (const [key, column] of [
    ["course_id", "a.course_id"],
    ["student_id", "a.student_id"],
    ["actor_id", "a.actor_user_id"],
    ["session_id", "a.session_id"],
  ]) {
    if (query[key]) {
      values.push(query[key]);
      filters.push(`${column} = $${values.length}`);
    }
  }
  if (query.start_date) {
    values.push(query.start_date);
    filters.push(`a.created_at >= $${values.length}::date`);
  }
  if (query.end_date) {
    values.push(query.end_date);
    filters.push(`a.created_at < ($${values.length}::date + INTERVAL '1 day')`);
  }
  const limit = Math.min(Math.max(Number(query.limit) || 100, 1), 500);
  values.push(limit);
  const result = await pool.query(
    `SELECT a.id, a.actor_user_id, actor.full_name AS actor_name,
            a.session_id, a.record_id, a.course_id, c.title AS course_title,
            a.student_id, student.full_name AS student_name,
            a.action, a.reason, a.before_data, a.after_data, a.created_at
     FROM attendance_audit_logs a
     LEFT JOIN users actor ON actor.id = a.actor_user_id
     LEFT JOIN users student ON student.id = a.student_id
     LEFT JOIN courses c ON c.id = a.course_id
     ${filters.length ? `WHERE ${filters.join(" AND ")}` : ""}
     ORDER BY a.created_at DESC, a.id DESC
     LIMIT $${values.length}`,
    values,
  );
  return result.rows;
}

async function exportReport(user, query) {
  const values = [];
  const conditions = [];
  if (user.role === "instructor") {
    values.push(user.id);
    conditions.push(`c.instructor_id = $${values.length}`);
  }
  for (const [key, column] of [
    ["course_id", "s.course_id"],
    ["instructor_id", "c.instructor_id"],
    ["student_id", "r.student_id"],
    ["record_status", "r.status"],
    ["status", "r.status"],
  ]) {
    if (query[key]) {
      values.push(query[key]);
      conditions.push(`${column} = $${values.length}`);
    }
  }
  if (query.start_date) {
    values.push(query.start_date);
    conditions.push(`s.starts_at >= $${values.length}::date`);
  }
  if (query.end_date) {
    values.push(query.end_date);
    conditions.push(`s.starts_at < ($${values.length}::date + INTERVAL '1 day')`);
  }
  const result = await pool.query(
    `SELECT s.id AS session_id, s.title AS session_title, s.starts_at,
            c.id AS course_id, c.title AS course_title,
            instructor.full_name AS instructor_name,
            student.id AS student_id, student.full_name AS student_name,
            student.email AS student_email, COALESCE(r.status, 'absent') AS status,
            r.modification_reason
     FROM attendance_sessions s
     JOIN courses c ON c.id = s.course_id
     JOIN users instructor ON instructor.id = c.instructor_id
     JOIN enrollments e ON e.course_id = s.course_id
       AND e.status IN ('active', 'completed')
       AND e.created_at <= s.starts_at
     JOIN users student ON student.id = e.student_id
     LEFT JOIN attendance_records r
       ON r.session_id = s.id AND r.student_id = e.student_id
     ${conditions.length ? `WHERE ${conditions.join(" AND ")}` : ""}
     ORDER BY s.starts_at DESC, c.title, student.full_name`,
    values,
  );
  return result.rows;
}

module.exports = {
  AttendanceError,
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
