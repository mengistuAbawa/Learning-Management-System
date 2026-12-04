BEGIN;

CREATE TABLE attendance_sessions (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    course_id BIGINT NOT NULL REFERENCES courses(id) ON DELETE RESTRICT,
    created_by BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    title VARCHAR(200) NOT NULL,
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    time_zone VARCHAR(100) NOT NULL DEFAULT 'UTC',
    attendance_method VARCHAR(10) NOT NULL DEFAULT 'manual'
        CHECK (attendance_method IN ('manual', 'qr', 'pin')),
    status VARCHAR(20) NOT NULL DEFAULT 'scheduled'
        CHECK (status IN ('scheduled', 'open', 'closed')),
    started_at TIMESTAMPTZ,
    closed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (ends_at > starts_at),
    CHECK (status = 'scheduled' OR started_at IS NOT NULL),
    CHECK (closed_at IS NULL OR (started_at IS NOT NULL AND closed_at >= started_at)),
    CHECK (status <> 'closed' OR closed_at IS NOT NULL),
    UNIQUE (id, course_id)
);

CREATE INDEX idx_attendance_sessions_course_date
    ON attendance_sessions (course_id, starts_at DESC);
CREATE INDEX idx_attendance_sessions_status_date
    ON attendance_sessions (status, starts_at DESC);

CREATE TABLE attendance_policies (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    scope VARCHAR(10) NOT NULL CHECK (scope IN ('global', 'course')),
    course_id BIGINT REFERENCES courses(id) ON DELETE CASCADE,
    minimum_attendance_percentage NUMERIC(5, 2) NOT NULL DEFAULT 75
        CHECK (minimum_attendance_percentage BETWEEN 0 AND 100),
    low_attendance_threshold NUMERIC(5, 2) NOT NULL DEFAULT 75
        CHECK (low_attendance_threshold BETWEEN 0 AND 100),
    exclude_excused_from_denominator BOOLEAN NOT NULL DEFAULT TRUE,
    allow_excused BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (
        (scope = 'global' AND course_id IS NULL)
        OR (scope = 'course' AND course_id IS NOT NULL)
    )
);

CREATE UNIQUE INDEX idx_attendance_policies_global
    ON attendance_policies (scope)
    WHERE scope = 'global';
CREATE UNIQUE INDEX idx_attendance_policies_course
    ON attendance_policies (course_id)
    WHERE scope = 'course';

INSERT INTO attendance_policies (scope)
VALUES ('global')
ON CONFLICT DO NOTHING;

CREATE TABLE attendance_records (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    session_id BIGINT NOT NULL,
    course_id BIGINT NOT NULL,
    student_id BIGINT NOT NULL,
    status VARCHAR(10) NOT NULL
        CHECK (status IN ('present', 'absent', 'late', 'excused')),
    marked_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    modification_reason VARCHAR(500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (session_id, student_id),
    FOREIGN KEY (session_id, course_id)
        REFERENCES attendance_sessions(id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (student_id, course_id)
        REFERENCES enrollments(student_id, course_id) ON DELETE RESTRICT
);

CREATE INDEX idx_attendance_records_student_course
    ON attendance_records (student_id, course_id, session_id);
CREATE INDEX idx_attendance_records_course_status
    ON attendance_records (course_id, status, session_id);

CREATE TABLE attendance_correction_requests (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    session_id BIGINT NOT NULL,
    course_id BIGINT NOT NULL,
    student_id BIGINT NOT NULL,
    requested_status VARCHAR(10) NOT NULL
        CHECK (requested_status IN ('present', 'absent', 'late', 'excused')),
    request_reason VARCHAR(1000) NOT NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected')),
    reviewed_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    review_reason VARCHAR(1000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    FOREIGN KEY (session_id, course_id)
        REFERENCES attendance_sessions(id, course_id) ON DELETE CASCADE,
    FOREIGN KEY (student_id, course_id)
        REFERENCES enrollments(student_id, course_id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX idx_attendance_correction_pending
    ON attendance_correction_requests (session_id, student_id)
    WHERE status = 'pending';
CREATE INDEX idx_attendance_correction_course_status
    ON attendance_correction_requests (course_id, status, created_at DESC);
CREATE INDEX idx_attendance_correction_student
    ON attendance_correction_requests (student_id, created_at DESC);

CREATE TABLE attendance_audit_logs (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    session_id BIGINT REFERENCES attendance_sessions(id) ON DELETE SET NULL,
    record_id BIGINT REFERENCES attendance_records(id) ON DELETE SET NULL,
    course_id BIGINT REFERENCES courses(id) ON DELETE SET NULL,
    student_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(40) NOT NULL,
    reason VARCHAR(1000),
    before_data JSONB,
    after_data JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_attendance_audit_course_date
    ON attendance_audit_logs (course_id, created_at DESC);
CREATE INDEX idx_attendance_audit_actor_date
    ON attendance_audit_logs (actor_user_id, created_at DESC);
CREATE INDEX idx_attendance_audit_session_date
    ON attendance_audit_logs (session_id, created_at DESC);

COMMIT;
