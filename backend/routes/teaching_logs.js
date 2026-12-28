
const express = require("express");
const db = require("../utils/dbConnection");
const { success, error } = require("../utils/apiresponse.js");

const router = express.Router();

// 1. ADD Teaching Log

router.post("/add", async (req, res) => {
    try {
        const {
            scheduleId,
            staff_id,
            topicsCovered,
            actualStartTime,
            actualEndTime,
            hoursCompleted,
            remarks = null
        } = req.body;

        // Check whether staff is assigned to the schedule
        const [rows] = await db.execute(
            "SELECT * FROM schedule_staff WHERE schedule_id=? AND staff_id=?",
            [scheduleId, staff_id]
        );

        if (rows.length === 0)
            return res.json(error("Staff is not assigned to this schedule"));

        // Insert teaching log
        const sql = `INSERT INTO teaching_logs
        (schedule_id, staff_id, topics_covered, actual_start_time,
        actual_end_time, hours_completed, remarks)
        VALUES (?, ?, ?, ?, ?, ?, ?)`;

        const [result] = await db.execute(sql, [
            scheduleId,
            staff_id,
            topicsCovered,
            actualStartTime,
            actualEndTime,
            hoursCompleted,
            remarks
        ]);

        if (result.affectedRows === 1)
            res.json(success({
                message: "Teaching log submitted successfully",
                logId: result.insertId
            }));
        else
            res.json(error("Teaching Log Not Submitted"));

    } catch (err) {
        res.json(error(err.message));
    }
});


// 2. GET My Teaching Logs

router.get("/my/:staff_id", async (req, res) => {
    try {
        const sql = "SELECT * FROM teaching_logs WHERE staff_id=?";

        const [rows] = await db.execute(sql, [req.params.staff_id]);

        if (rows.length > 0)
            res.json(success(rows));
        else
            res.json(error("No teaching logs found"));

    } catch (err) {
        res.json(error(err.message));
    }
});


// 3. GET All Teaching Logs

router.get("/all", async (req, res) => {
    try {
        const sql = "SELECT * FROM teaching_logs";

        const [rows] = await db.execute(sql);

        if (rows.length > 0)
            res.json(success(rows));
        else
            res.json(error("No Teaching Logs Found"));

    } catch (err) {
        res.json(error(err.message));
    }
});


// 4. GET Teaching Log By ID

router.get("/:log_id", async (req, res) => {
    try {
        const sql = "SELECT * FROM teaching_logs WHERE log_id=?";

        const [rows] = await db.execute(sql, [req.params.log_id]);

        if (rows.length > 0)
            res.json(success(rows[0]));
        else
            res.json(error("No teaching log found"));

    } catch (err) {
        res.json(error(err.message));
    }
});


// 5. UPDATE Teaching Log


router.put("/:log_id", async (req, res) => {
    try {
        const {
            staff_id,
            topicsCovered,
            actualStartTime,
            actualEndTime,
            hoursCompleted,
            remarks
        } = req.body;

        const sql = `UPDATE teaching_logs
        SET topics_covered=?,
            actual_start_time=?,
            actual_end_time=?,
            hours_completed=?,
            remarks=?,
            status='PENDING',
            rejection_reason=NULL,
            reviewed_by=NULL,
            reviewed_at=NULL
        WHERE log_id=?
        AND staff_id=?
        AND status IN ('PENDING', 'REJECTED')`;

        const [result] = await db.execute(sql, [
            topicsCovered,
            actualStartTime,
            actualEndTime,
            hoursCompleted,
            remarks || null,
            req.params.log_id,
            staff_id
        ]);

        if (result.affectedRows === 1)
            res.json(success("Teaching log updated successfully and set to pending"));
        else
            res.json(error("Log not found, not owned by staff, or cannot be updated"));

    } catch (err) {
        res.json(error(err.message));
    }
});



// 6. DELETE Teaching Log
// DELETE Teaching Log

router.delete("/:log_id", async (req, res) => {

    const sql = `DELETE FROM teaching_logs
    WHERE log_id=?
    AND status IN ('PENDING', 'REJECTED')`;

    const [result] = await db.execute(sql, [
        req.params.log_id
    ]);

    if (result.affectedRows === 1)
        res.json(success("Teaching log deleted successfully"));
    else
        res.json(error("Teaching log not found or cannot be deleted"));
});

// 7. REVIEW Teaching Log (Admin)

router.put("/:log_id/review", async (req, res) => {
    try {
        const { status, rejectionReason } = req.body;

        if (status !== "approved" && status !== "rejected")
            return res.json(error("Invalid status"));

        if (status === "rejected" && !rejectionReason)
            return res.json(error("Rejection reason is required"));

        const sql = `UPDATE teaching_logs
        SET status=?,
            rejection_reason=?,
            reviewed_at=CURRENT_TIMESTAMP
        WHERE log_id=? AND status='PENDING'`;

        const [result] = await db.execute(sql, [
            status.toUpperCase(),
            status === "rejected" ? rejectionReason : null,
            req.params.log_id
        ]);

        if (result.affectedRows === 0)
            return res.json(error("Teaching Log Not Found or Already Reviewed"));

        // Check session completion only after approval
        if (status === "approved") {

            // Get schedule ID
            const [rows] = await db.execute(
                "SELECT schedule_id FROM teaching_logs WHERE log_id=?",
                [req.params.log_id]
            );

            const scheduleId = rows[0].schedule_id;

            // Count assigned staff
            const [staff] = await db.execute(
                "SELECT COUNT(*) AS total FROM schedule_staff WHERE schedule_id=?",
                [scheduleId]
            );

            // Count approved logs of assigned staff
            const [logs] = await db.execute(
                `SELECT COUNT(*) AS total
                FROM teaching_logs
                WHERE schedule_id=?
                AND status='APPROVED'
                AND staff_id IN (
                    SELECT staff_id
                    FROM schedule_staff
                    WHERE schedule_id=?
                )`,
                [scheduleId, scheduleId]
            );

            // Mark schedule completed when all assigned staff logs are approved
            if (staff[0].total > 0 && staff[0].total === logs[0].total) {
                await db.execute(
                    "UPDATE schedules SET status='COMPLETED' WHERE schedule_id=?",
                    [scheduleId]
                );
            }
        }

        res.json(success({
            message: `Teaching log ${status} successfully`
        }));

    } catch (err) {
        res.json(error(err.message));
    }
});


module.exports = router;
