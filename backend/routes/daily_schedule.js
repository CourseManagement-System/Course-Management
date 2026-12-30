
const express = require("express");
const jwt = require("jsonwebtoken");
const router = express.Router();

const db = require("../utils/dbConnection");
const { success, error } = require("../utils/apiresponse");

// Authentication Middleware
const authMiddleware = (req, res, next) => {
    try {
        const token = req.headers.authorization?.split(" ")[1];

        if (!token) {
            return res.status(401).json(error("Token required"));
        }

        req.user = jwt.verify(token, process.env.JWT_SECRET);
        next();

    } catch (err) {
        return res.status(401).json(error("Invalid or expired token"));
    }
};

// Allowed session types and statuses
const validTypes = ["THEORY", "LAB", "PRACTICAL"];

const validStatus = [
    "SCHEDULED",
    "COMPLETED",
    "MISSED",
    "CANCELLED"
];

// Accept staffIds or single staffId
const getStaffIds = (body) => {
    if (body.staffIds !== undefined) {
        return Array.isArray(body.staffIds) ? body.staffIds : null;
    }

    if (body.staffId !== undefined) {
        return [body.staffId];
    }

    return null;
};

// Validate date and time
const validateDateTime = (date, start, end) => {
    if (typeof date !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return false;
    }

    const selectedDate = new Date(date + "T00:00:00Z");

    if (isNaN(selectedDate.getTime()) ||
        selectedDate.toISOString().split("T")[0] !== date) {
        return false;
    }

    const timePattern = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

    if (typeof start !== "string" ||
        typeof end !== "string" ||
        !timePattern.test(start) ||
        !timePattern.test(end)) {
        return false;
    }

    const toSeconds = (time) => {
        const [h, m, s = 0] = time.split(":").map(Number);
        return h * 3600 + m * 60 + s;
    };

    return toSeconds(start) < toSeconds(end);
};

// Validate staff and check duplicates and active status
const validateStaff = async (connection, staffIds) => {
    if (!Array.isArray(staffIds) || staffIds.length === 0) {
        return "At least one staff member is required";
    }

    if (staffIds.some(id =>
        !Number.isInteger(Number(id)) || Number(id) <= 0
    )) {
        return "Invalid staff ID";
    }

    const ids = staffIds.map(Number);

    if (new Set(ids).size !== ids.length) {
        return "Duplicate staff assignments are not allowed";
    }

    const placeholders = ids.map(() => "?").join(",");

    const [rows] = await connection.execute(
        `SELECT user_id FROM users
         WHERE user_id IN (${placeholders})
         AND role = 'STAFF'
         AND status = 'ACTIVE'`,
        ids
    );

    if (rows.length !== ids.length) {
        return "Invalid or inactive staff member";
    }

    return null;
};

// Check overlapping sessions
const checkOverlap = async (
    connection, staffIds, date, start, end, scheduleId = 0
) => {
    const placeholders = staffIds.map(() => "?").join(",");

    const [rows] = await connection.execute(`
        SELECT s.schedule_id
        FROM schedules s
        JOIN schedule_staff ss
        ON s.schedule_id = ss.schedule_id
        WHERE ss.staff_id IN (${placeholders})
        AND s.schedule_date = ?
        AND s.start_time < ?
        AND s.end_time > ?
        AND s.schedule_id != ?
        AND s.status != 'CANCELLED'
        LIMIT 1
    `, [...staffIds, date, end, start, scheduleId]);

    return rows.length > 0;
};

// Check teaching logs
const hasTeachingLogs = async (connection, scheduleId) => {
    const [rows] = await connection.execute(
        "SELECT 1 FROM teaching_logs WHERE schedule_id = ? LIMIT 1",
        [scheduleId]
    );

    return rows.length > 0;
};


// =====================================
// POST /schedule/add
// Create Daily Schedule
// =====================================

router.post("/add", authMiddleware, async (req, res) => {
    let connection;

    try {
        if (req.user.role.toUpperCase() !== "ADMIN") {
            return res.status(403).json(error("Only admin can create schedule"));
        }

        const {
            courseId,
            moduleId,
            scheduleDate,
            startTime,
            endTime,
            sessionType,
            topic
        } = req.body;

        const staffIds = getStaffIds(req.body);

        if (!courseId || !moduleId || !scheduleDate ||
            !startTime || !endTime || !sessionType || !staffIds) {
            return res.status(400).json(error("Please fill all required fields"));
        }

        if (!validTypes.includes(String(sessionType).toUpperCase())) {
            return res.status(400).json(error("Invalid session type"));
        }

        if (!validateDateTime(scheduleDate, startTime, endTime)) {
            return res.status(400).json(error("Invalid date or time"));
        }

        connection = await db.getConnection();
        await connection.beginTransaction();

        const staffError = await validateStaff(connection, staffIds);

        if (staffError) {
            await connection.rollback();
            return res.status(400).json(error(staffError));
        }

        if (await checkOverlap(connection, staffIds, scheduleDate, startTime, endTime)) {
            await connection.rollback();
            return res.status(409).json(error("Staff already has an overlapping session"));
        }

        const [result] = await connection.execute(`
            INSERT INTO schedules
            (course_id, module_id, schedule_date,
             start_time, end_time, session_type,
             topic, status, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'SCHEDULED', ?)
        `, [
            courseId,
            moduleId,
            scheduleDate,
            startTime,
            endTime,
            sessionType.toUpperCase(),
            topic || null,
            req.user.user_id
        ]);

        const scheduleId = result.insertId;

        for (const staffId of staffIds) {
            await connection.execute(
                `INSERT INTO schedule_staff
                (schedule_id, staff_id)
                VALUES (?, ?)`,
                [scheduleId, Number(staffId)]
            );
        }

        await connection.commit();

        return res.status(201).json(success({
            message: "Daily schedule created successfully",
            scheduleId
        }));

    } catch (err) {
        if (connection) await connection.rollback();

        console.log(err);
        return res.status(500).json(error("Failed to create daily schedule"));

    } finally {
        if (connection) connection.release();
    }
});


// =====================================
// GET /schedule/all
// List all daily schedules
// =====================================

router.get("/all", async (req, res) => {
    try {
        const [rows] = await db.execute(`
            SELECT s.*, c.course_name, m.module_name,
                   u.user_id AS staff_id, u.name AS staff_name,
                   u.email AS staff_email, u.designation
            FROM schedules s
            JOIN courses c ON s.course_id = c.course_id
            JOIN modules m ON s.module_id = m.module_id
            LEFT JOIN schedule_staff ss ON s.schedule_id = ss.schedule_id
            LEFT JOIN users u ON ss.staff_id = u.user_id
        `);

        const schedules = {};

        rows.forEach(row => {
            if (!schedules[row.schedule_id]) {
                schedules[row.schedule_id] = {
                    scheduleId: row.schedule_id,
                    courseName: row.course_name,
                    moduleName: row.module_name,
                    scheduleDate: row.schedule_date,
                    startTime: row.start_time,
                    endTime: row.end_time,
                    sessionType: row.session_type,
                    topic: row.topic,
                    status: row.status,
                    assignedStaff: []
                };
            }

            if (row.staff_id) {
                schedules[row.schedule_id].assignedStaff.push({
                    staffId: row.staff_id,
                    name: row.staff_name,
                    email: row.staff_email,
                    designation: row.designation
                });
            }
        });

        res.json(success(Object.values(schedules)));

    } catch (err) {
        console.log(err);
        res.status(500).json(error("Failed to fetch schedules"));
    }
});


// =====================================
// GET /schedule/my
// List schedules assigned to logged-in staff
// =====================================

router.get("/my", authMiddleware, async (req, res) => {
    try {
        const staffId = req.user.user_id;

        const [rows] = await db.execute(`
            SELECT s.*, c.course_name, m.module_name
            FROM schedules s
            JOIN courses c ON s.course_id = c.course_id
            JOIN modules m ON s.module_id = m.module_id
            JOIN schedule_staff ss ON s.schedule_id = ss.schedule_id
            WHERE ss.staff_id = ?
            ORDER BY s.schedule_date, s.start_time
        `, [staffId]);

        res.json(success(rows));

    } catch (err) {
        console.log(err);
        res.status(500).json(error("Failed to fetch my schedules"));
    }
});


// =====================================
// GET /schedule/:scheduleId
// Get selected schedule details
// =====================================

router.get("/:scheduleId", authMiddleware, async (req, res) => {
    try {
        const scheduleId = req.params.scheduleId;
        const userId = req.user.user_id;
        const role = req.user.role.toUpperCase();

        if (role !== "ADMIN" && role !== "STAFF") {
            return res.status(403).json(error("Access denied"));
        }

        let sql = `
            SELECT s.*, c.course_name, m.module_name,
                   u.user_id AS staff_id, u.name AS staff_name,
                   u.email AS staff_email, u.designation
            FROM schedules s
            JOIN courses c ON s.course_id = c.course_id
            JOIN modules m ON s.module_id = m.module_id
            LEFT JOIN schedule_staff ss ON s.schedule_id = ss.schedule_id
            LEFT JOIN users u ON ss.staff_id = u.user_id
            WHERE s.schedule_id = ?
        `;

        let values = [scheduleId];

        if (role === "STAFF") {
            sql += " AND ss.staff_id = ?";
            values.push(userId);
        }

        const [rows] = await db.execute(sql, values);

        if (rows.length === 0) {
            return res.status(404).json(error("Schedule not found or access denied"));
        }

        const schedule = {
            scheduleId: rows[0].schedule_id,
            courseName: rows[0].course_name,
            moduleName: rows[0].module_name,
            scheduleDate: rows[0].schedule_date,
            startTime: rows[0].start_time,
            endTime: rows[0].end_time,
            sessionType: rows[0].session_type,
            topic: rows[0].topic,
            status: rows[0].status,
            assignedStaff: rows
                .filter(row => row.staff_id)
                .map(row => ({
                    staffId: row.staff_id,
                    name: row.staff_name,
                    email: row.staff_email,
                    designation: row.designation
                }))
        };

        res.json(success(schedule));

    } catch (err) {
        console.log(err);
        res.status(500).json(error("Failed to fetch schedule details"));
    }
});


// =====================================
// PUT /schedule/:scheduleId
// Update Daily Schedule (Admin Only)
// =====================================

router.put("/:scheduleId", authMiddleware, async (req, res) => {
    let connection;

    try {
        const scheduleId = req.params.scheduleId;
        const role = req.user.role.toUpperCase();

        if (role !== "ADMIN") {
            return res.status(403).json(error("Only admin can update schedule"));
        }

        const {
            courseId,
            moduleId,
            scheduleDate,
            startTime,
            endTime,
            sessionType,
            topic,
            status
        } = req.body;

        const staffIds = getStaffIds(req.body);

        if (!courseId || !moduleId || !scheduleDate ||
            !startTime || !endTime || !sessionType ||
            !status || !staffIds) {
            return res.status(400).json(error("Please fill all required fields"));
        }

        if (!validTypes.includes(String(sessionType).toUpperCase())) {
            return res.status(400).json(error("Invalid session type"));
        }

        if (!validStatus.includes(String(status).toUpperCase())) {
            return res.status(400).json(error("Invalid schedule status"));
        }

        if (!validateDateTime(scheduleDate, startTime, endTime)) {
            return res.status(400).json(error("Invalid date or time"));
        }

        connection = await db.getConnection();
        await connection.beginTransaction();

        const [existing] = await connection.execute(
            "SELECT schedule_id FROM schedules WHERE schedule_id = ? FOR UPDATE",
            [scheduleId]
        );

        if (existing.length === 0) {
            await connection.rollback();
            return res.status(404).json(error("Schedule not found"));
        }

        // Schedule with teaching logs cannot be changed
        if (await hasTeachingLogs(connection, scheduleId)) {
            await connection.rollback();
            return res.status(409).json(error("Schedule with teaching logs cannot be changed"));
        }

        const staffError = await validateStaff(connection, staffIds);

        if (staffError) {
            await connection.rollback();
            return res.status(400).json(error(staffError));
        }

        if (status.toUpperCase() !== "CANCELLED" &&
            await checkOverlap(connection, staffIds, scheduleDate, startTime, endTime, scheduleId)) {
            await connection.rollback();
            return res.status(409).json(error("Staff already has an overlapping session"));
        }

        await connection.execute(`
            UPDATE schedules
            SET course_id = ?,
                module_id = ?,
                schedule_date = ?,
                start_time = ?,
                end_time = ?,
                session_type = ?,
                topic = ?,
                status = ?
            WHERE schedule_id = ?
        `, [
            courseId,
            moduleId,
            scheduleDate,
            startTime,
            endTime,
            sessionType.toUpperCase(),
            topic || null,
            status.toUpperCase(),
            scheduleId
        ]);

        await connection.execute(
            "DELETE FROM schedule_staff WHERE schedule_id = ?",
            [scheduleId]
        );

        for (const staffId of staffIds) {
            await connection.execute(`
                INSERT INTO schedule_staff (schedule_id, staff_id)
                VALUES (?, ?)
            `, [scheduleId, Number(staffId)]);
        }

        await connection.commit();

        res.json(success({
            message: "Daily schedule updated successfully",
            scheduleId
        }));

    } catch (err) {
        if (connection) await connection.rollback();

        console.log(err);
        res.status(500).json(error("Failed to update daily schedule"));

    } finally {
        if (connection) connection.release();
    }
});


// =====================================
// DELETE /schedule/:scheduleId
// Delete Daily Schedule (Admin Only)
// =====================================

router.delete("/:scheduleId", authMiddleware, async (req, res) => {
    let connection;

    try {
        const scheduleId = req.params.scheduleId;
        const role = req.user.role.toUpperCase();

        if (role !== "ADMIN") {
            return res.status(403).json(error("Only admin can delete schedule"));
        }

        connection = await db.getConnection();
        await connection.beginTransaction();

        const [rows] = await connection.execute(
            "SELECT schedule_id FROM schedules WHERE schedule_id = ? FOR UPDATE",
            [scheduleId]
        );

        if (rows.length === 0) {
            await connection.rollback();
            return res.status(404).json(error("Schedule not found"));
        }

        // Schedule with teaching logs cannot be deleted
        if (await hasTeachingLogs(connection, scheduleId)) {
            await connection.rollback();
            return res.status(409).json(error("Schedule with teaching logs cannot be deleted"));
        }

        await connection.execute(
            "DELETE FROM schedule_staff WHERE schedule_id = ?",
            [scheduleId]
        );

        await connection.execute(
            "DELETE FROM schedules WHERE schedule_id = ?",
            [scheduleId]
        );

        await connection.commit();

        res.json(success("Daily schedule deleted successfully"));

    } catch (err) {
        if (connection) await connection.rollback();

        console.log(err);
        res.status(500).json(error("Failed to delete daily schedule"));

    } finally {
        if (connection) connection.release();
    }
});

module.exports = router;
