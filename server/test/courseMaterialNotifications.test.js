const assert = require("node:assert/strict");
const { test } = require("node:test");
const { pool } = require("../src/config/db");
const {
  notifyCourseMaterialPublished,
} = require("../src/services/notificationService");

test("publishing course material notifies active and completed enrolled students once", async () => {
  const originalQuery = pool.query;
  let queryText;
  let queryValues;

  pool.query = async (text, values) => {
    queryText = text;
    queryValues = values;
    return { rowCount: 2 };
  };

  try {
    await notifyCourseMaterialPublished({
      materialId: 31,
      courseId: 12,
      title: "Study guide",
    });
  } finally {
    pool.query = originalQuery;
  }

  assert.deepEqual(queryValues, [
    31,
    'Your instructor shared "Study guide" in your course.',
    "/courses/12/learn",
    12,
  ]);
  assert.match(queryText, /e\.status IN \('active', 'completed'\)/);
  assert.match(queryText, /u\.role = 'student'/);
  assert.match(queryText, /ON CONFLICT \(dedupe_key\)/);
});
