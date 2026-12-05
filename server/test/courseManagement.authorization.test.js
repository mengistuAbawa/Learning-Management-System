require("dotenv").config();

const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const jwt = require("jsonwebtoken");
const app = require("../src/server");
const { pool } = require("../src/config/db");

let server;
let baseUrl;
let instructorId;
let replacementInstructorId;
let adminId;
let studentId;
let courseId;
let instructorToken;
let adminToken;
let studentToken;
let code;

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
      `Course Management ${role}`,
      `course-management-${suffix}-${role}@example.invalid`,
      role,
    ],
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
  replacementInstructorId = await insertUser(`${suffix}-replacement`, "instructor");
  adminId = await insertUser(`${suffix}-admin`, "admin");
  studentId = await insertUser(`${suffix}-student`, "student");
  code = `CM-${suffix.replace(/[^A-Z0-9]/gi, "").slice(-30)}`.toUpperCase();
  instructorToken = signToken(instructorId);
  adminToken = signToken(adminId);
  studentToken = signToken(studentId);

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
    if (courseId) {
      await pool.query("DELETE FROM courses WHERE id = $1", [courseId]);
    }
    const userIds = [
      instructorId,
      replacementInstructorId,
      adminId,
      studentId,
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

test("only administrators can create, edit, publish, delete, or assign courses", async (t) => {
  const courseData = {
    title: "Course Management Authorization Test",
    description: "An integration course used to verify administrative access.",
    category: "Testing",
    level: "beginner",
    course_code: code,
    instructor_id: String(instructorId),
    duration_hours: 12,
    capacity: 20,
    enrollment_starts_at: null,
    enrollment_ends_at: null,
    learning_objectives: "Verify administrator course controls.",
    prerequisites: "None",
    thumbnail_url: null,
    price: 0,
    status: "draft",
  };

  const instructorCreate = await request("/courses", {
    token: instructorToken,
    method: "POST",
    body: courseData,
  });
  assert.equal(instructorCreate.status, 403);

  const studentCreate = await request("/courses", {
    token: studentToken,
    method: "POST",
    body: courseData,
  });
  assert.equal(studentCreate.status, 403);

  const created = await request("/courses", {
    token: adminToken,
    method: "POST",
    body: courseData,
  });
  assert.equal(created.status, 201);
  courseId = created.body.course.id;
  assert.equal(String(created.body.course.instructor_id), String(instructorId));
  assert.equal(created.body.course.course_code, code);
  assert.equal(Number(created.body.course.capacity), 20);

  await t.test("notifies the assigned instructor", async () => {
    const notification = await pool.query(
      `SELECT type, link_url FROM notifications
       WHERE user_id = $1 AND type = 'course_assignment'
         AND link_url = $2
       ORDER BY id DESC LIMIT 1`,
      [instructorId, `/courses/${courseId}/detail`],
    );
    assert.equal(notification.rowCount, 1);
  });

  await t.test("instructors cannot modify or delete their assigned course", async () => {
    const updated = await request(`/courses/${courseId}`, {
      token: instructorToken,
      method: "PATCH",
      body: { status: "published" },
    });
    assert.equal(updated.status, 403);

    const deleted = await request(`/courses/${courseId}`, {
      token: instructorToken,
      method: "DELETE",
    });
    assert.equal(deleted.status, 403);
  });

  await t.test("only an active approved instructor can be assigned", async () => {
    const invalidAssignment = await request(`/courses/${courseId}`, {
      token: adminToken,
      method: "PATCH",
      body: { instructor_id: String(studentId) },
    });
    assert.equal(invalidAssignment.status, 400);

    const reassigned = await request(`/courses/${courseId}`, {
      token: adminToken,
      method: "PATCH",
      body: { instructor_id: String(replacementInstructorId) },
    });
    assert.equal(reassigned.status, 200);
    assert.equal(
      String(reassigned.body.course.instructor_id),
      String(replacementInstructorId),
    );

    const notification = await pool.query(
      `SELECT id FROM notifications
       WHERE user_id = $1 AND type = 'course_assignment'
         AND link_url = $2`,
      [replacementInstructorId, `/courses/${courseId}/detail`],
    );
    assert.equal(notification.rowCount, 1);
  });

  await t.test("administrators can publish and delete courses", async () => {
    const published = await request(`/courses/${courseId}`, {
      token: adminToken,
      method: "PATCH",
      body: { status: "published" },
    });
    assert.equal(published.status, 200);
    assert.equal(published.body.course.status, "published");

    const deleted = await request(`/courses/${courseId}`, {
      token: adminToken,
      method: "DELETE",
    });
    assert.equal(deleted.status, 200);
    courseId = null;
  });
});
