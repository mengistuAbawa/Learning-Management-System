require("dotenv").config();

const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const jwt = require("jsonwebtoken");
const app = require("../src/server");
const { pool } = require("../src/config/db");

let server;
let baseUrl;
let instructorId;
let otherInstructorId;
let studentId;
let pendingStudentId;
let adminId;
let courseId;
let secondCourseId;
let capacityCourseId;
let endedCourseId;
let enrollmentId;
let adminEnrollmentId;
let bulkStudentIds = [];
let bulkStudentEmails = [];
let bulkEnrollmentIds = [];
let instructorToken;
let otherInstructorToken;
let studentToken;
let adminToken;
let studentEmail;
let pendingStudentEmail;

function signToken(userId) {
  return jwt.sign({ sub: String(userId) }, process.env.JWT_SECRET, {
    issuer: "learnsphere-lms",
    audience: "learnsphere-lms-client",
    algorithm: "HS256",
    expiresIn: "5m",
  });
}

async function insertUser(suffix, role) {
  const result = await pool.query(
    `INSERT INTO users (full_name, email, password_hash, role)
     VALUES ($1, $2, 'test-only', $3)
     RETURNING id`,
    [
      `Enrollment Management ${role}`,
      `enrollment-management-${suffix}-${role}@example.invalid`,
      role,
    ]
  );
  return result.rows[0].id;
}

async function request(path, { token, method = "GET", body } = {}) {
  const response = await fetch(`${baseUrl}/api${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: await response.json() };
}

before(async () => {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error("Set JWT_SECRET to at least 32 characters to run integration tests.");
  }

  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  instructorId = await insertUser(`${suffix}-owner`, "instructor");
  otherInstructorId = await insertUser(`${suffix}-other`, "instructor");
  studentId = await insertUser(`${suffix}-student`, "student");
  pendingStudentId = await insertUser(`${suffix}-pending`, "student");
  adminId = await insertUser(`${suffix}-admin`, "admin");
  for (const index of [0, 1]) {
    bulkStudentIds.push(await insertUser(`${suffix}-bulk-${index}`, "student"));
  }
  bulkStudentEmails = [0, 1].map(
    (index) =>
      `enrollment-management-${suffix}-bulk-${index}-student@example.invalid`,
  );
  studentEmail = `enrollment-management-${suffix}-student-student@example.invalid`;
  pendingStudentEmail =
    `enrollment-management-${suffix}-pending-student@example.invalid`;
  await pool.query(
    "UPDATE users SET approval_status = 'pending' WHERE id = $1",
    [pendingStudentId]
  );

  const course = await pool.query(
    `INSERT INTO courses (instructor_id, title, slug, description, status)
     VALUES ($1, 'Enrollment Management Test Course', $2, 'Integration test course.', 'published')
     RETURNING id`,
    [instructorId, `enrollment-management-${suffix}`]
  );
  courseId = course.rows[0].id;

  const secondCourse = await pool.query(
    `INSERT INTO courses (instructor_id, title, slug, description, status)
     VALUES ($1, 'Second Enrollment Management Test Course', $2, 'Integration test course.', 'published')
     RETURNING id`,
    [instructorId, `enrollment-management-second-${suffix}`],
  );
  secondCourseId = secondCourse.rows[0].id;

  const enrollment = await pool.query(
    `INSERT INTO enrollments (student_id, course_id, status)
     VALUES ($1, $2, 'active')
     RETURNING id`,
    [studentId, courseId]
  );
  enrollmentId = enrollment.rows[0].id;

  instructorToken = signToken(instructorId);
  otherInstructorToken = signToken(otherInstructorId);
  studentToken = signToken(studentId);
  adminToken = signToken(adminId);

  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  try {
    const enrollments = [
      enrollmentId,
      adminEnrollmentId,
      ...bulkEnrollmentIds,
    ].filter(Boolean);
    if (enrollments.length) {
      await pool.query(
        "DELETE FROM enrollments WHERE id = ANY($1::bigint[])",
        [enrollments]
      );
    }
    const additionalCourseIds = [
      secondCourseId,
      capacityCourseId,
      endedCourseId,
    ].filter(Boolean);
    if (additionalCourseIds.length) {
      await pool.query(
        "DELETE FROM enrollments WHERE course_id = ANY($1::bigint[])",
        [additionalCourseIds],
      );
    }
    if (courseId) {
      await pool.query("DELETE FROM courses WHERE id = $1", [courseId]);
    }
    if (additionalCourseIds.length) {
      await pool.query(
        "DELETE FROM courses WHERE id = ANY($1::bigint[])",
        [additionalCourseIds],
      );
    }
    const userIds = [
      instructorId,
      otherInstructorId,
      studentId,
      pendingStudentId,
      adminId,
      ...bulkStudentIds,
    ].filter(Boolean);
    if (userIds.length) {
      await pool.query("DELETE FROM users WHERE id = ANY($1::bigint[])", [
        userIds,
      ]);
    }
  } finally {
    await pool.end();
  }
});

test("instructors can view assigned-course enrollments but cannot change them", async (t) => {
  await t.test("loads enrolled students for the owning instructor", async () => {
    const result = await request(`/enrollments/courses/${courseId}`, {
      token: instructorToken,
    });
    assert.equal(result.status, 200);
    assert.equal(result.body.data.length, 1);
    assert.equal(String(result.body.data[0].id), String(enrollmentId));
  });

  await t.test("students request approval and administrators decide the request", async () => {
    const cancelled = await request(`/enrollments/${enrollmentId}/status`, {
      token: studentToken,
      method: "PATCH",
      body: { status: "cancelled" },
    });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.data.status, "cancelled");

    const requestResult = await request(`/enrollments/courses/${courseId}`, {
      token: studentToken,
      method: "POST",
    });
    assert.equal(requestResult.status, 201);
    assert.equal(requestResult.body.data.status, "pending");

    const duplicateRequest = await request(`/enrollments/courses/${courseId}`, {
      token: studentToken,
      method: "POST",
    });
    assert.equal(duplicateRequest.status, 200);
    assert.equal(duplicateRequest.body.data.status, "pending");

    const instructorApproval = await request(
      `/enrollments/${enrollmentId}/status`,
      {
        token: instructorToken,
        method: "PATCH",
        body: { status: "active" },
      },
    );
    assert.equal(instructorApproval.status, 403);

    const approved = await request(`/enrollments/${enrollmentId}/status`, {
      token: adminToken,
      method: "PATCH",
      body: { status: "active" },
    });
    assert.equal(approved.status, 200);
    assert.equal(approved.body.data.status, "active");
    assert.equal(String(approved.body.data.reviewed_by), String(adminId));

    const studentApproval = await request(`/enrollments/${enrollmentId}/status`, {
      token: studentToken,
      method: "PATCH",
      body: { status: "active" },
    });
    assert.equal(studentApproval.status, 403);

    const studentCancelled = await request(`/enrollments/${enrollmentId}/status`, {
      token: instructorToken,
      method: "PATCH",
      body: { status: "cancelled" },
    });
    assert.equal(studentCancelled.status, 403);

    const cancellation = await request(`/enrollments/${enrollmentId}/status`, {
      token: studentToken,
      method: "PATCH",
      body: { status: "cancelled" },
    });
    assert.equal(cancellation.status, 200);
    assert.equal(cancellation.body.data.status, "cancelled");
  });

  await t.test("rejects a different instructor and non-manager status changes", async () => {
    const otherInstructorList = await request(
      `/enrollments/courses/${courseId}`,
      { token: otherInstructorToken }
    );
    assert.equal(otherInstructorList.status, 403);

    const otherInstructorUpdate = await request(
      `/enrollments/${enrollmentId}/status`,
      {
        token: otherInstructorToken,
        method: "PATCH",
        body: { status: "active" },
      }
    );
    assert.equal(otherInstructorUpdate.status, 403);
  });

  await t.test("administrators enroll only approved active students", async () => {
    const forbidden = await request(
      `/enrollments/courses/${courseId}/students`,
      {
        token: studentToken,
        method: "POST",
        body: { student_email: studentEmail },
      }
    );
    assert.equal(forbidden.status, 403);

    const enrolled = await request(
      `/enrollments/courses/${courseId}/students`,
      {
        token: adminToken,
        method: "POST",
        body: { student_email: studentEmail },
      }
    );
    assert.equal(enrolled.status, 201);
    assert.equal(String(enrolled.body.data.student_id), String(studentId));
    adminEnrollmentId = enrolled.body.data.id;

    const duplicate = await request(
      `/enrollments/courses/${courseId}/students`,
      {
        token: adminToken,
        method: "POST",
        body: { student_email: studentEmail },
      }
    );
    assert.equal(duplicate.status, 409);

    const pending = await request(
      `/enrollments/courses/${courseId}/students`,
      {
        token: adminToken,
        method: "POST",
        body: { student_email: pendingStudentEmail },
      }
    );
    assert.equal(pending.status, 403);

    const removed = await request(
      `/enrollments/${adminEnrollmentId}/status`,
      {
        token: adminToken,
        method: "PATCH",
        body: { status: "cancelled" },
      }
    );
    assert.equal(removed.status, 200);
    assert.equal(removed.body.data.status, "cancelled");
  });

  await t.test("administrators can enroll multiple students in one request", async () => {
    const forbidden = await request(
      `/enrollments/courses/${courseId}/students/bulk`,
      {
        token: studentToken,
        method: "POST",
        body: { student_emails: bulkStudentEmails },
      },
    );
    assert.equal(forbidden.status, 403);

    const rejectedPendingStudent = await request(
      `/enrollments/courses/${courseId}/students/bulk`,
      {
        token: adminToken,
        method: "POST",
        body: {
          student_emails: [bulkStudentEmails[0], pendingStudentEmail],
        },
      },
    );
    assert.equal(rejectedPendingStudent.status, 403);

    const noPartialEnrollments = await pool.query(
      "SELECT id FROM enrollments WHERE course_id = $1 AND student_id = ANY($2::bigint[])",
      [courseId, bulkStudentIds],
    );
    assert.equal(noPartialEnrollments.rowCount, 0);

    const enrolled = await request(
      `/enrollments/courses/${courseId}/students/bulk`,
      {
        token: adminToken,
        method: "POST",
        body: {
          student_emails: [...bulkStudentEmails, studentEmail],
        },
      },
    );
    assert.equal(enrolled.status, 201);
    assert.equal(enrolled.body.data.enrolled.length, 3);
    assert.equal(enrolled.body.data.already_enrolled.length, 0);
    bulkEnrollmentIds = enrolled.body.data.enrolled.map((item) => item.id);

    const repeated = await request(
      `/enrollments/courses/${courseId}/students/bulk`,
      {
        token: adminToken,
        method: "POST",
        body: {
          student_emails: [...bulkStudentEmails, studentEmail],
        },
      },
    );
    assert.equal(repeated.status, 200);
    assert.equal(repeated.body.data.enrolled.length, 0);
    assert.equal(repeated.body.data.already_enrolled.length, 3);
  });

  await t.test("administrators can enroll one student in multiple courses", async () => {
    const missingCourse = await request("/enrollments/students/bulk", {
      token: adminToken,
      method: "POST",
      body: {
        course_ids: [courseId, "9223372036854775807"],
        student_emails: [studentEmail],
      },
    });
    assert.equal(missingCourse.status, 404);

    const enrolled = await request("/enrollments/students/bulk", {
      token: adminToken,
      method: "POST",
      body: {
        course_ids: [courseId, secondCourseId],
        student_emails: [studentEmail],
      },
    });
    assert.equal(enrolled.status, 201);
    assert.equal(enrolled.body.data.enrolled.length, 1);
    assert.equal(enrolled.body.data.already_enrolled.length, 1);
    bulkEnrollmentIds.push(enrolled.body.data.enrolled[0].id);
    assert.equal(
      String(enrolled.body.data.enrolled[0].course_id),
      String(secondCourseId),
    );
    assert.equal(
      String(enrolled.body.data.already_enrolled[0].course_id),
      String(courseId),
    );

    const studentCourses = await pool.query(
      `SELECT course_id FROM enrollments
       WHERE student_id = $1 AND course_id = ANY($2::bigint[])
         AND status = 'active'
       ORDER BY course_id`,
      [studentId, [courseId, secondCourseId]],
    );
    assert.equal(studentCourses.rowCount, 2);
  });
});

test("student requests respect course capacity and enrollment deadlines", async () => {
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const limitedCourse = await pool.query(
    `INSERT INTO courses
       (instructor_id, title, slug, description, status, capacity)
     VALUES ($1, 'Capacity Test Course', $2, 'Capacity integration test.', 'published', 1)
     RETURNING id`,
    [instructorId, `enrollment-capacity-${suffix}`],
  );
  capacityCourseId = limitedCourse.rows[0].id;
  await pool.query(
    `INSERT INTO enrollments (student_id, course_id, status)
     VALUES ($1, $2, 'active')`,
    [bulkStudentIds[0], capacityCourseId],
  );

  const fullRequest = await request(
    `/enrollments/courses/${capacityCourseId}`,
    { token: studentToken, method: "POST" },
  );
  assert.equal(fullRequest.status, 409);

  const expiredCourse = await pool.query(
    `INSERT INTO courses
       (instructor_id, title, slug, description, status, enrollment_ends_at)
     VALUES ($1, 'Expired Enrollment Test Course', $2, 'Deadline integration test.',
             'published', NOW() - INTERVAL '1 minute')
     RETURNING id`,
    [instructorId, `enrollment-expired-${suffix}`],
  );
  endedCourseId = expiredCourse.rows[0].id;

  const expiredRequest = await request(
    `/enrollments/courses/${endedCourseId}`,
    { token: studentToken, method: "POST" },
  );
  assert.equal(expiredRequest.status, 400);
  assert.match(expiredRequest.body.message, /period.*ended/i);
});
