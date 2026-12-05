BEGIN;

ALTER TABLE courses
    ADD COLUMN IF NOT EXISTS course_code VARCHAR(40),
    ADD COLUMN IF NOT EXISTS duration_hours NUMERIC(7, 2),
    ADD COLUMN IF NOT EXISTS capacity INTEGER,
    ADD COLUMN IF NOT EXISTS enrollment_starts_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS enrollment_ends_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS learning_objectives TEXT,
    ADD COLUMN IF NOT EXISTS prerequisites TEXT;

ALTER TABLE courses
    DROP CONSTRAINT IF EXISTS courses_level_check,
    DROP CONSTRAINT IF EXISTS courses_course_code_format_check,
    DROP CONSTRAINT IF EXISTS courses_duration_hours_check,
    DROP CONSTRAINT IF EXISTS courses_capacity_check,
    DROP CONSTRAINT IF EXISTS courses_enrollment_window_check,
    ADD CONSTRAINT courses_level_check
        CHECK (level IN ('beginner', 'intermediate', 'advanced', 'all_levels')),
    ADD CONSTRAINT courses_course_code_format_check
        CHECK (course_code IS NULL OR course_code ~ '^[A-Za-z0-9][A-Za-z0-9_-]{1,39}$'),
    ADD CONSTRAINT courses_duration_hours_check
        CHECK (duration_hours IS NULL OR duration_hours > 0),
    ADD CONSTRAINT courses_capacity_check
        CHECK (capacity IS NULL OR capacity > 0),
    ADD CONSTRAINT courses_enrollment_window_check
        CHECK (
            enrollment_starts_at IS NULL
            OR enrollment_ends_at IS NULL
            OR enrollment_ends_at > enrollment_starts_at
        );

CREATE UNIQUE INDEX IF NOT EXISTS idx_courses_course_code
    ON courses (UPPER(course_code))
    WHERE course_code IS NOT NULL;

ALTER TABLE enrollments
    ADD COLUMN IF NOT EXISTS requested_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS reviewed_by BIGINT REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE enrollments
    DROP CONSTRAINT IF EXISTS enrollments_status_check,
    ADD CONSTRAINT enrollments_status_check
        CHECK (status IN ('pending', 'active', 'completed', 'cancelled', 'rejected'));

CREATE INDEX IF NOT EXISTS idx_enrollments_pending_course
    ON enrollments (course_id, requested_at DESC)
    WHERE status = 'pending';

COMMIT;
