const assert = require("node:assert/strict");
const { test } = require("node:test");
const { pool } = require("../src/config/db");
const { listForStudent } = require("../src/controllers/courseMaterialController");

test("students can list published materials from their active and completed courses", async () => {
  const originalQuery = pool.query;
  const materials = [{ id: 8, course_title: "Biology", lesson_title: "Cells" }];
  let queryText;
  let queryValues;
  let response;

  pool.query = async (text, values) => {
    queryText = text;
    queryValues = values;
    return { rows: materials };
  };

  try {
    await listForStudent(
      { user: { id: 24 } },
      {
        json(body) {
          response = body;
          return body;
        },
      },
      (error) => {
        throw error;
      }
    );
  } finally {
    pool.query = originalQuery;
  }

  assert.deepEqual(queryValues, [24]);
  assert.match(queryText, /e\.status IN \('active', 'completed'\)/);
  assert.match(queryText, /cm\.status = 'published'/);
  assert.deepEqual(response, { success: true, materials });
});
