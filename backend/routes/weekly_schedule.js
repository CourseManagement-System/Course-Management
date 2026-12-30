
const express = require("express");
const router = express.Router();


const db = require("../utils/dbConnection");
const { success, error } = require("../utils/apiresponse");
const { authenticate, authorize } = require("../middleware/auth");


// Get day name from date
function getDayName(date) {
    const days = [
        "sunday", "monday", "tuesday",
        "wednesday", "thursday", "friday", "saturday"
    ];

    return days[new Date(date + "T00:00:00Z").getUTCDay()];
}


// Generate dates between start date and end date
function getDates(startDate, endDate) {
    const dates = [];

    let current = new Date(startDate + "T00:00:00Z");
    const end = new Date(endDate + "T00:00:00Z");

    while (current <= end) {
        dates.push(current.toISOString().split("T")[0]);
        current.setUTCDate(current.getUTCDate() + 1);
    }

    return dates;
}


// Validate weekly schedule data
async function validateData(data, connection) {

    const {
        courseId,
        moduleId,
        startDate,
        endDate,
        workingDays,
        sessions,
        createdBy
    } = data;

    if (!courseId || !moduleId || !startDate || !endDate || !createdBy) {
        throw new Error("courseId, moduleId, startDate, endDate and createdBy are required");
    }

    if (!Array.isArray(workingDays) || workingDays.length === 0) {
        throw new Error("Select at least one working day");
    }

    if (!Array.isArray(sessions) || sessions.length === 0) {
        throw new Error("Add at least one session");
    }


    // Validate dates
    const datePattern = /^\d{4}-\d{2}-\d{2}$/;

    if (!datePattern.test(startDate) || !datePattern.test(endDate)) {
        throw new Error("Date must be in YYYY-MM-DD format");
    }

    const start = new Date(startDate + "T00:00:00Z");
    const end = new Date(endDate + "T00:00:00Z");

    if (
        Number.isNaN(start.getTime()) ||
        Number.isNaN(end.getTime()) ||
        start.toISOString().split("T")[0] !== startDate ||
        end.toISOString().split("T")[0] !== endDate
    ) {
        throw new Error("Invalid date");
    }

    if (end < start) {
        throw new Error("End date cannot be before start date");
    }

    const difference = (end - start) / (1000 * 60 * 60 * 24);

    if (difference > 6) {
        throw new Error("A weekly schedule can cover maximum 7 days");
    }


    // Validate working days
    const allowedDays = [
        "monday", "tuesday", "wednesday",
        "thursday", "friday", "saturday", "sunday"
    ];

    const normalizedDays = workingDays.map(day =>
        String(day).toLowerCase()
    );

    if (
        normalizedDays.some(day => !allowedDays.includes(day)) ||
        new Set(normalizedDays).size !== normalizedDays.length
    ) {
        throw new Error("Invalid or duplicate working days");
    }


    // Check course
    const [courses] = await connection.execute(
        "SELECT course_id FROM courses WHERE course_id = ?",
        [courseId]
    );

    if (courses.length === 0) {
        throw new Error("Course not found");
    }


    // Check module belongs to course
    const [modules] = await connection.execute(
        `SELECT module_id FROM modules
         WHERE module_id = ? AND course_id = ?`,
        [moduleId, courseId]
    );

    if (modules.length === 0) {
        throw new Error("Module does not belong to this course");
    }


    // Check createdBy user
    const [creator] = await connection.execute(
        "SELECT user_id FROM users WHERE user_id = ?",
        [createdBy]
    );

    if (creator.length === 0) {
        throw new Error("createdBy user does not exist");
    }


    // Validate sessions and staff
    for (const session of sessions) {

        const {
            staffIds,
            startTime,
            endTime,
            sessionType
        } = session;

        if (!Array.isArray(staffIds) || staffIds.length === 0) {
            throw new Error("Every session must have at least one staff member");
        }

        if (
            staffIds.some(id => !Number.isInteger(Number(id)) || Number(id) <= 0) ||
            new Set(staffIds.map(Number)).size !== staffIds.length
        ) {
            throw new Error("Invalid or duplicate staff IDs");
        }

        const timePattern = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

        if (
            !timePattern.test(startTime) ||
            !timePattern.test(endTime)
        ) {
            throw new Error("Invalid session time");
        }

        // Convert times into HH:MM:SS before comparing
        const normalizedStart = startTime.length === 5
            ? startTime + ":00"
            : startTime;

        const normalizedEnd = endTime.length === 5
            ? endTime + ":00"
            : endTime;

        if (normalizedStart >= normalizedEnd) {
            throw new Error("End time must be after start time");
        }

        const validTypes = ["THEORY", "LAB", "PRACTICAL"];

        if (!validTypes.includes(String(sessionType).toUpperCase())) {
            throw new Error("Session type must be THEORY, LAB or PRACTICAL");
        }


        // Check staff is active
        for (const staffId of staffIds) {

            const [staff] = await connection.execute(
                `SELECT user_id FROM users
                 WHERE user_id = ?
                 AND role = 'STAFF'
                 AND status = 'ACTIVE'`,
                [staffId]
            );

            if (staff.length === 0) {
                throw new Error(
                    "Staff ID " + staffId + " is invalid or inactive"
                );
            }
        }
    }

    return normalizedDays;
}


// Check staff session overlap
async function checkOverlap(
    connection,
    date,
    startTime,
    endTime,
    staffIds
) {

    for (const staffId of staffIds) {

        const [overlap] = await connection.execute(
            `SELECT s.schedule_id
             FROM schedules s
             JOIN schedule_staff ss
             ON s.schedule_id = ss.schedule_id
             WHERE s.schedule_date = ?
             AND ss.staff_id = ?
             AND s.status != 'CANCELLED'
             AND s.start_time < ?
             AND s.end_time > ?`,
            [date, staffId, endTime, startTime]
        );

        if (overlap.length > 0) {
            throw new Error(
                "Overlapping session found on " + date +
                " for staff ID " + staffId
            );
        }
    }
}


// Create templates and daily schedules
async function generateSessions(
    connection,
    weeklyScheduleId,
    courseId,
    moduleId,
    dates,
    workingDays,
    sessions,
    createdBy
) {

    for (const session of sessions) {

        const startTime = session.startTime.length === 5
            ? session.startTime + ":00"
            : session.startTime;

        const endTime = session.endTime.length === 5
            ? session.endTime + ":00"
            : session.endTime;

        const sessionType = session.sessionType.toUpperCase();


        // Insert session template
        const [templateResult] = await connection.execute(
            `INSERT INTO weekly_schedule_sessions
             (weekly_schedule_id, start_time, end_time, session_type, topic)
             VALUES (?, ?, ?, ?, ?)`,
            [
                weeklyScheduleId,
                startTime,
                endTime,
                sessionType,
                session.topic || null
            ]
        );

        const templateId = templateResult.insertId;


        // Assign staff to template
        for (const staffId of session.staffIds) {

            await connection.execute(
                `INSERT INTO weekly_session_staff
                 (template_id, staff_id)
                 VALUES (?, ?)`,
                [templateId, staffId]
            );
        }


        // Generate daily schedules
        for (const date of dates) {

            if (!workingDays.includes(getDayName(date))) {
                continue;
            }

            await checkOverlap(
                connection,
                date,
                startTime,
                endTime,
                session.staffIds
            );


            const [scheduleResult] = await connection.execute(
                `INSERT INTO schedules
                 (course_id, module_id, schedule_date,
                  start_time, end_time, session_type,
                  topic, status, created_by,
                  weekly_schedule_id, template_id)
                 VALUES (?, ?, ?, ?, ?, ?, ?, 'SCHEDULED', ?, ?, ?)`,
                [
                    courseId,
                    moduleId,
                    date,
                    startTime,
                    endTime,
                    sessionType,
                    session.topic || null,
                    createdBy,
                    weeklyScheduleId,
                    templateId
                ]
            );

            const scheduleId = scheduleResult.insertId;


            // Assign staff to daily schedule
            for (const staffId of session.staffIds) {

                await connection.execute(
                    `INSERT INTO schedule_staff
                     (schedule_id, staff_id)
                     VALUES (?, ?)`,
                    [scheduleId, staffId]
                );
            }
        }
    }
}


// Check whether teaching logs exist
async function hasTeachingLogs(connection, weeklyScheduleId) {

    const [logs] = await connection.execute(
        `SELECT tl.log_id
         FROM teaching_logs tl
         JOIN schedules s ON tl.schedule_id = s.schedule_id
         WHERE s.weekly_schedule_id = ?
         LIMIT 1`,
        [weeklyScheduleId]
    );

    return logs.length > 0;
}


// Delete generated data
async function deleteGeneratedData(connection, weeklyScheduleId) {

    await connection.execute(
        `DELETE ss FROM schedule_staff ss
         JOIN schedules s ON ss.schedule_id = s.schedule_id
         WHERE s.weekly_schedule_id = ?`,
        [weeklyScheduleId]
    );

    await connection.execute(
        `DELETE FROM schedules
         WHERE weekly_schedule_id = ?`,
        [weeklyScheduleId]
    );

    await connection.execute(
        `DELETE wss FROM weekly_session_staff wss
         JOIN weekly_schedule_sessions wssn
         ON wss.template_id = wssn.template_id
         WHERE wssn.weekly_schedule_id = ?`,
        [weeklyScheduleId]
    );

    await connection.execute(
        `DELETE FROM weekly_schedule_sessions
         WHERE weekly_schedule_id = ?`,
        [weeklyScheduleId]
    );
}


// POST: Add weekly schedule
router.post("/add", authenticate, authorize("ADMIN"),async (req, res) => {

    const connection = await db.getConnection();

    try {

        await connection.beginTransaction();

        const workingDays = await validateData(req.body, connection);

        const {
            courseId,
            moduleId,
            startDate,
            endDate,
            sessions,
            createdBy
        } = req.body;

        const dates = getDates(startDate, endDate);


        const [result] = await connection.execute(
            `INSERT INTO weekly_schedules
             (course_id, module_id, start_date, end_date,
              working_days, created_by)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
                courseId,
                moduleId,
                startDate,
                endDate,
                JSON.stringify(workingDays),
                createdBy
            ]
        );

        const weeklyScheduleId = result.insertId;


        await generateSessions(
            connection,
            weeklyScheduleId,
            courseId,
            moduleId,
            dates,
            workingDays,
            sessions,
            createdBy
        );


        await connection.commit();

        res.status(201).json(
            success({
                message: "Weekly schedule created successfully",
                weeklyScheduleId
            })
        );

    } catch (err) {

        await connection.rollback();

        res.status(400).json(error(err.message));

    } finally {

        connection.release();
    }
});


// GET: Get all weekly schedules
router.get("/all", authenticate, authorize("ADMIN", "STAFF"),async (req, res) => {

    try {

        const [rows] = await db.execute(
            `SELECT ws.*,
                    c.course_name,
                    m.module_name
             FROM weekly_schedules ws
             JOIN courses c ON ws.course_id = c.course_id
             JOIN modules m ON ws.module_id = m.module_id
             ORDER BY ws.weekly_schedule_id DESC`
        );

        res.json(success(rows));

    } catch (err) {

        res.status(500).json(error(err.message));
    }
});


// GET: Get one weekly schedule
router.get("/:weeklyScheduleId", authenticate, authorize("ADMIN", "STAFF"), async (req, res) => {

    try {

        const weeklyScheduleId = req.params.weeklyScheduleId;

        const [weeklyRows] = await db.execute(
            `SELECT ws.*,
                    c.course_name,
                    m.module_name
             FROM weekly_schedules ws
             JOIN courses c ON ws.course_id = c.course_id
             JOIN modules m ON ws.module_id = m.module_id
             WHERE ws.weekly_schedule_id = ?`,
            [weeklyScheduleId]
        );

        if (weeklyRows.length === 0) {
            return res.status(404).json(error("Weekly schedule not found"));
        }


        const [sessions] = await db.execute(
            `SELECT *
             FROM weekly_schedule_sessions
             WHERE weekly_schedule_id = ?`,
            [weeklyScheduleId]
        );


        for (const session of sessions) {

            const [staff] = await db.execute(
                `SELECT u.user_id, u.name, u.email
                 FROM weekly_session_staff wss
                 JOIN users u ON wss.staff_id = u.user_id
                 WHERE wss.template_id = ?`,
                [session.template_id]
            );

            session.staff = staff;
        }


        const [dailySchedules] = await db.execute(
            `SELECT *
             FROM schedules
             WHERE weekly_schedule_id = ?
             ORDER BY schedule_date, start_time`,
            [weeklyScheduleId]
        );


        res.json(success({
            ...weeklyRows[0],
            sessions,
            dailySchedules
        }));

    } catch (err) {

        res.status(500).json(error(err.message));
    }
});


// PUT: Update weekly schedule
router.put("/:weeklyScheduleId", authenticate, authorize("ADMIN"), async (req, res) => {

    const connection = await db.getConnection();

    try {

        await connection.beginTransaction();

        const weeklyScheduleId = req.params.weeklyScheduleId;


        const [existing] = await connection.execute(
            `SELECT weekly_schedule_id
             FROM weekly_schedules
             WHERE weekly_schedule_id = ?`,
            [weeklyScheduleId]
        );

        if (existing.length === 0) {
            throw new Error("Weekly schedule not found");
        }


        if (await hasTeachingLogs(connection, weeklyScheduleId)) {
            throw new Error(
                "Cannot update weekly schedule because teaching logs exist"
            );
        }


        const workingDays = await validateData(req.body, connection);

        const {
            courseId,
            moduleId,
            startDate,
            endDate,
            sessions,
            createdBy
        } = req.body;


        // Delete old generated data
        await deleteGeneratedData(connection, weeklyScheduleId);


        // Update weekly schedule
        await connection.execute(
            `UPDATE weekly_schedules
             SET course_id = ?,
                 module_id = ?,
                 start_date = ?,
                 end_date = ?,
                 working_days = ?
             WHERE weekly_schedule_id = ?`,
            [
                courseId,
                moduleId,
                startDate,
                endDate,
                JSON.stringify(workingDays),
                weeklyScheduleId
            ]
        );


        const dates = getDates(startDate, endDate);


        await generateSessions(
            connection,
            weeklyScheduleId,
            courseId,
            moduleId,
            dates,
            workingDays,
            sessions,
            createdBy
        );


        await connection.commit();

        res.json(success("Weekly schedule updated successfully"));

    } catch (err) {

        await connection.rollback();

        res.status(400).json(error(err.message));

    } finally {

        connection.release();
    }
});


// DELETE: Delete weekly schedule
router.delete("/:weeklyScheduleId", authenticate, authorize("ADMIN"),async (req, res) => {

    const connection = await db.getConnection();

    try {

        await connection.beginTransaction();

        const weeklyScheduleId = req.params.weeklyScheduleId;


        const [existing] = await connection.execute(
            `SELECT weekly_schedule_id
             FROM weekly_schedules
             WHERE weekly_schedule_id = ?`,
            [weeklyScheduleId]
        );

        if (existing.length === 0) {
            throw new Error("Weekly schedule not found");
        }


        if (await hasTeachingLogs(connection, weeklyScheduleId)) {
            throw new Error(
                "Cannot delete weekly schedule because teaching logs exist"
            );
        }


        await deleteGeneratedData(connection, weeklyScheduleId);


        await connection.execute(
            `DELETE FROM weekly_schedules
             WHERE weekly_schedule_id = ?`,
            [weeklyScheduleId]
        );


        await connection.commit();

        res.json(success("Weekly schedule deleted successfully"));

    } catch (err) {

        await connection.rollback();

        res.status(400).json(error(err.message));

    } finally {

        connection.release();
    }
});


module.exports = router;
