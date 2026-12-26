-- ============================================================
-- SUNBEAM COURSE MANAGEMENT SYSTEM


CREATE DATABASE IF NOT EXISTS course_management_system;
USE course_management_system;

-- ------------------------------------------------------------
-- 1. USERS
-- ------------------------------------------------------------
CREATE TABLE users (
    user_id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(100) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    phone VARCHAR(15),
    designation VARCHAR(100),
    role ENUM('ADMIN', 'STAFF') NOT NULL,
    status ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE'
);

-- ------------------------------------------------------------
-- 2. COURSES
-- ------------------------------------------------------------
CREATE TABLE courses (
    course_id INT AUTO_INCREMENT PRIMARY KEY,
    course_name VARCHAR(150) NOT NULL,
    description TEXT,
    start_date DATE,
    end_date DATE,
    total_planned_hours DECIMAL(8,2),
    status ENUM('UPCOMING', 'ONGOING', 'COMPLETED') NOT NULL
);

-- ------------------------------------------------------------
-- 3. MODULES
-- UNIQUE(course_id, module_id) allows composite foreign keys
-- from schedules and weekly_schedules.
-- ------------------------------------------------------------
CREATE TABLE modules (
    module_id INT AUTO_INCREMENT PRIMARY KEY,
    course_id INT NOT NULL,
    module_name VARCHAR(150) NOT NULL,
    description TEXT,
    planned_hours DECIMAL(8,2),
    status ENUM('UPCOMING', 'ONGOING', 'COMPLETED') NOT NULL,

    UNIQUE KEY uq_modules_course_module (course_id, module_id),

    CONSTRAINT fk_modules_course
        FOREIGN KEY (course_id)
        REFERENCES courses(course_id)
);

-- ------------------------------------------------------------
-- 4. WEEKLY SCHEDULES
-- ------------------------------------------------------------
CREATE TABLE weekly_schedules (
    weekly_schedule_id INT AUTO_INCREMENT PRIMARY KEY,
    course_id INT NOT NULL,
    module_id INT NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    working_days JSON NOT NULL,
    created_by INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_weekly_course_module
        FOREIGN KEY (course_id, module_id)
        REFERENCES modules(course_id, module_id),

    CONSTRAINT fk_weekly_created_by
        FOREIGN KEY (created_by)
        REFERENCES users(user_id)
);
-- ------------------------------------------------------------
-- 5. WEEKLY SESSION TEMPLATES
-- ------------------------------------------------------------
CREATE TABLE weekly_schedule_sessions (
    template_id INT AUTO_INCREMENT PRIMARY KEY,
    weekly_schedule_id INT NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    session_type ENUM('THEORY', 'LAB', 'PRACTICAL') NOT NULL,
    topic VARCHAR(255),

    CONSTRAINT fk_template_weekly_schedule
        FOREIGN KEY (weekly_schedule_id)
        REFERENCES weekly_schedules(weekly_schedule_id)
        ON DELETE CASCADE
); 

-- ------------------------------------------------------------
-- 6. STAFF ASSIGNED TO WEEKLY SESSION TEMPLATES
-- A template can have multiple staff members.
-- ------------------------------------------------------------
CREATE TABLE weekly_session_staff (
    template_id INT NOT NULL,
    staff_id INT NOT NULL,

    PRIMARY KEY (template_id, staff_id),

    CONSTRAINT fk_weekly_staff_template
        FOREIGN KEY (template_id)
        REFERENCES weekly_schedule_sessions(template_id)
        ON DELETE CASCADE,

    CONSTRAINT fk_weekly_staff_user
        FOREIGN KEY (staff_id)
        REFERENCES users(user_id)
);

-- ------------------------------------------------------------
-- 7. DAILY SCHEDULES
-- Staff assignments are stored in schedule_staff below,
-- not in this table, so one session can have multiple staff.
-- ------------------------------------------------------------
CREATE TABLE schedules (
    schedule_id INT AUTO_INCREMENT PRIMARY KEY,
    course_id INT NOT NULL,
    module_id INT NOT NULL,
    schedule_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    session_type ENUM('THEORY', 'LAB', 'PRACTICAL') NOT NULL,
    topic VARCHAR(255),
    status ENUM('SCHEDULED', 'COMPLETED', 'MISSED', 'CANCELLED')
        NOT NULL DEFAULT 'SCHEDULED',
    created_by INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    weekly_schedule_id INT,
    template_id INT,

    CONSTRAINT fk_schedule_course_module
        FOREIGN KEY (course_id, module_id)
        REFERENCES modules(course_id, module_id),

    CONSTRAINT fk_schedule_created_by
        FOREIGN KEY (created_by)
        REFERENCES users(user_id),

    CONSTRAINT fk_schedule_weekly
        FOREIGN KEY (weekly_schedule_id)
        REFERENCES weekly_schedules(weekly_schedule_id),

    CONSTRAINT fk_schedule_template
        FOREIGN KEY (template_id)
        REFERENCES weekly_schedule_sessions(template_id),

    CONSTRAINT chk_schedule_time
        CHECK (end_time > start_time)
);

-- ------------------------------------------------------------
-- 8. STAFF ASSIGNED TO DAILY SCHEDULES
-- Composite primary key prevents duplicate assignment of the
-- same staff member to the same schedule.
-- ------------------------------------------------------------
CREATE TABLE schedule_staff (
    schedule_id INT NOT NULL,
    staff_id INT NOT NULL,

    PRIMARY KEY (schedule_id, staff_id),

    CONSTRAINT fk_schedule_staff_schedule
        FOREIGN KEY (schedule_id)
        REFERENCES schedules(schedule_id),

    CONSTRAINT fk_schedule_staff_user
        FOREIGN KEY (staff_id)
        REFERENCES users(user_id)
);

-- ------------------------------------------------------------
-- 9. TEACHING LOGS
-- One staff member can submit at most one log per schedule.
-- ------------------------------------------------------------
CREATE TABLE teaching_logs (
    log_id INT AUTO_INCREMENT PRIMARY KEY,
    schedule_id INT NOT NULL,
    staff_id INT NOT NULL,
    topics_covered TEXT NOT NULL,
    actual_start_time TIME NOT NULL,
    actual_end_time TIME NOT NULL,
    hours_completed DECIMAL(5,2) NOT NULL,
    remarks TEXT,
    status ENUM('PENDING', 'APPROVED', 'REJECTED')
        NOT NULL DEFAULT 'PENDING',
    reviewed_by INT,
    rejection_reason TEXT,
    reviewed_at TIMESTAMP NULL DEFAULT NULL,
    submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    UNIQUE KEY uq_teaching_log_schedule_staff (schedule_id, staff_id),

    CONSTRAINT fk_log_schedule
        FOREIGN KEY (schedule_id)
        REFERENCES schedules(schedule_id),

    CONSTRAINT fk_log_staff
        FOREIGN KEY (staff_id)
        REFERENCES users(user_id),

    CONSTRAINT fk_log_reviewed_by
        FOREIGN KEY (reviewed_by)
        REFERENCES users(user_id),

    CONSTRAINT chk_log_time
        CHECK (actual_end_time > actual_start_time),

    CONSTRAINT chk_log_hours
        CHECK (hours_completed > 0)
);

-- ============================================================
-- SAMPLE DATA
-- ============================================================

-- Sample users (development only; replace passwords with
-- bcrypt hashes when integrating authentication).
INSERT INTO users
    (name, email, password, phone, designation, role, status)
VALUES
    ('Amit Sharma', 'amit@gmail.com', 'admin123',
     '9876543210', 'System Administrator', 'ADMIN', 'ACTIVE'),

    ('Priya Patil', 'priya@gmail.com', 'priya123',
     '9876543211', 'Course Coordinator', 'STAFF', 'ACTIVE'),

    ('Rahul Deshmukh', 'rahul@gmail.com', 'rahul123',
     '9876543212', 'Java Trainer', 'STAFF', 'ACTIVE'),

    ('Sneha Kulkarni', 'sneha@gmail.com', 'sneha123',
     '9876543213', 'Python Trainer', 'STAFF', 'ACTIVE'),

    ('Rohan Joshi', 'rohan@gmail.com', 'rohan123',
     '9876543214', 'Web Development Trainer', 'STAFF', 'ACTIVE');

INSERT INTO courses
    (course_name, description, start_date, end_date,
     total_planned_hours, status)
VALUES
    ('MERN Stack Development',
     'Full Stack Web Development using MongoDB, Express, React and Node.js',
     '2026-01-05', '2026-03-05', 120.00, 'ONGOING'),

    ('Java Programming',
     'Core Java, OOP concepts, Collections and JDBC',
     '2026-01-10', '2026-02-28', 100.00, 'ONGOING'),

    ('Python Programming',
     'Python fundamentals, OOP, libraries and application development',
     '2026-02-01', '2026-03-31', 90.00, 'UPCOMING'),

    ('Data Science',
     'Data analysis, visualization, statistics and machine learning',
     '2026-02-10', '2026-05-10', 150.00, 'UPCOMING'),

    ('Database Management System',
     'SQL, MySQL, normalization, joins and database concepts',
     '2026-01-15', '2026-03-15', 80.00, 'COMPLETED');

INSERT INTO modules
    (course_id, module_name, description, planned_hours, status)
VALUES
    (1, 'HTML and CSS',
     'Introduction to HTML, CSS and responsive web design',
     20.00, 'COMPLETED'),

    (1, 'JavaScript',
     'JavaScript fundamentals, ES6 and DOM manipulation',
     25.00, 'ONGOING'),

    (2, 'Core Java',
     'Java basics, data types, loops and methods',
     25.00, 'ONGOING'),

    (2, 'Object Oriented Programming',
     'Classes, objects, inheritance, polymorphism and abstraction',
     30.00, 'UPCOMING'),

    (3, 'Python Basics',
     'Variables, operators, conditions, loops and functions',
     20.00, 'UPCOMING'),

    (3, 'Python OOP',
     'Classes, objects, inheritance and polymorphism',
     25.00, 'UPCOMING'),

    (4, 'Statistics',
     'Descriptive statistics and probability',
     30.00, 'UPCOMING'),

    (4, 'Machine Learning',
     'Regression, classification and clustering algorithms',
     50.00, 'UPCOMING'),

    (5, 'SQL Fundamentals',
     'SQL queries, joins and aggregate functions',
     20.00, 'COMPLETED'),

    (5, 'Database Normalization',
     'Functional dependencies and normalization forms',
     15.00, 'COMPLETED');

INSERT INTO weekly_schedules
(course_id, module_id, start_date, end_date, working_days, created_by)
VALUES
(1, 2, '2026-01-05', '2026-01-10',
 JSON_ARRAY('MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY'), 1),

(2, 3, '2026-01-12', '2026-01-17',
 JSON_ARRAY('MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY'), 1);


 INSERT INTO weekly_schedule_sessions
(weekly_schedule_id, start_time, end_time, session_type, topic)
VALUES
(1, '09:00:00', '11:00:00', 'THEORY',
 'JavaScript Fundamentals'),

(1, '11:30:00', '13:30:00', 'PRACTICAL',
 'DOM Manipulation Practice'),

(2, '10:00:00', '12:00:00', 'THEORY',
 'Core Java Fundamentals');

 INSERT INTO schedules
(course_id, module_id, schedule_date, start_time, end_time,
 session_type, topic, status, created_by,
 weekly_schedule_id, template_id)
VALUES

(1, 2, '2026-01-05', '09:00:00', '11:00:00',
 'THEORY', 'JavaScript Fundamentals', 'COMPLETED', 1, 1, 1),

(1, 2, '2026-01-06', '11:30:00', '13:30:00',
 'PRACTICAL', 'DOM Manipulation Practice', 'SCHEDULED', 1, 1, 2),

(2, 3, '2026-01-12', '10:00:00', '12:00:00',
 'THEORY', 'Core Java Fundamentals', 'SCHEDULED', 1, 2, 3),

(3, 5, '2026-02-02', '14:00:00', '16:00:00',
 'THEORY', 'Python Variables and Data Types', 'MISSED', 1, NULL, NULL);

 INSERT INTO schedule_staff
(schedule_id, staff_id)
VALUES
(1, 2),
(1, 3),
(2, 2),
(3, 4),
(4, 5);

INSERT INTO teaching_logs
(schedule_id, staff_id, topics_covered,
 actual_start_time, actual_end_time, hours_completed,
 remarks, status, reviewed_by, rejection_reason, reviewed_at)
VALUES

(1, 2, 'JavaScript variables, data types and operators',
 '09:00:00', '11:00:00', 2.00,
 'Session completed successfully',
 'APPROVED', 1, NULL, '2026-01-05 12:00:00'),

(1, 3, 'JavaScript basics and ES6 introduction',
 '09:00:00', '11:00:00', 2.00,
 'Co-handled the theory session',
 'APPROVED', 1, NULL, '2026-01-05 12:05:00'),

(2, 2, 'DOM selection and event handling',
 '11:30:00', '13:30:00', 2.00,
 'Practical log submitted for review',
 'PENDING', NULL, NULL, NULL),

(3, 4, 'Java data types and basic syntax',
 '10:00:00', '12:00:00', 2.00,
 'Please verify the topics covered',
 'REJECTED', 1,
 'Please provide more detailed topics covered.',
 '2026-01-12 14:00:00');
-- ============================================================
-- END OF DATABASE SETUP
-- ============================================================
