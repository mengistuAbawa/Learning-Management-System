const assert = require("node:assert/strict");
const { test } = require("node:test");
const { pool } = require("../src/config/db");
const attendanceService = require("../src/services/attendanceService");

function fakeClient(onQuery) {
  const statements = [];
  return {
    statements,
    client: {
      async query(sql, values) {
        statements.push({ sql, values });
        return onQuery(sql, values);
      },
      release() {},
    },
  };
}

test("instructors cannot create attendance sessions for another instructor's course", async () => {
  const originalConnect = pool.connect;
  const fake = fakeClient((sql) => {
    if (sql.includes("SELECT id, instructor_id, title")) {
      return {
        rowCount: 1,
        rows: [{ id: 45, instructor_id: 900, title: "Other course" }],
      };
    }
    return { rowCount: 0, rows: [] };
  });
  pool.connect = async () => fake.client;

  try {
    await assert.rejects(
      attendanceService.createSession(
        { id: 901, role: "instructor" },
        {
          course_id: 45,
          title: "Unauthorized session",
          starts_at: "2026-12-04T10:00:00.000Z",
          ends_at: "2026-12-04T11:00:00.000Z",
        },
      ),
      (error) => error.status === 403,
    );
    assert.equal(
      fake.statements.some((statement) =>
        statement.sql.includes("INSERT INTO attendance_sessions"),
      ),
      false,
    );
    assert.ok(fake.statements.some((statement) => statement.sql === "ROLLBACK"));
  } finally {
    pool.connect = originalConnect;
  }
});

test("closed attendance records cannot be modified directly", async () => {
  const originalConnect = pool.connect;
  const fake = fakeClient((sql) => {
    if (sql.includes("SELECT r.*, s.status AS session_status")) {
      return {
        rowCount: 1,
        rows: [{
          id: 12,
          session_id: 33,
          course_id: 45,
          student_id: 77,
          status: "absent",
          session_status: "closed",
          instructor_id: 901,
        }],
      };
    }
    return { rowCount: 0, rows: [] };
  });
  pool.connect = async () => fake.client;

  try {
    await assert.rejects(
      attendanceService.updateAttendance(
        { id: 901, role: "instructor" },
        12,
        { status: "present", reason: "Student provided evidence." },
      ),
      (error) => error.status === 409,
    );
    assert.equal(
      fake.statements.some((statement) =>
        statement.sql.includes("UPDATE attendance_records"),
      ),
      false,
    );
    assert.ok(fake.statements.some((statement) => statement.sql === "ROLLBACK"));
  } finally {
    pool.connect = originalConnect;
  }
});

test("students cannot request another student's attendance history", async () => {
  await assert.rejects(
    attendanceService.getStudentAttendance({ id: 700, role: "student" }, 701),
    (error) => error.status === 403,
  );
});

test("instructor attendance history queries are scoped to that instructor's courses", async () => {
  const originalQuery = pool.query;
  const queryCalls = [];
  pool.query = async (sql, values) => {
    queryCalls.push({ sql, values });
    return { rows: [] };
  };

  try {
    await attendanceService.getStudentAttendance(
      { id: 900, role: "instructor" },
      77,
    );
    assert.equal(queryCalls.length, 2);
    for (const call of queryCalls) {
      assert.match(call.sql, /c\.instructor_id = \$2/);
      assert.deepEqual(call.values, [77, 900]);
    }
  } finally {
    pool.query = originalQuery;
  }
});
