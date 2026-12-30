
const express = require("express");
const db = require("../utils/dbConnection");
const { success, error } = require("../utils/apiresponse");
const { authenticate, authorize } = require("../middleware/auth");

const router = express.Router();

// 1. STAFF DASHBOARD

router.get("/staff", authenticate, authorize("STAFF"), async (req, res) => {
    try {
        const staffId = req.user.user_id;

        const sql = `
            SELECT
                (SELECT COUNT(*)
                 FROM schedule_staff
                 WHERE staff_id = ?) AS totalSchedules,

                (SELECT COUNT(*)
                 FROM schedule_staff ss
                 JOIN schedules s ON ss.schedule_id = s.schedule_id
                 WHERE ss.staff_id = ?
                 AND s.status = 'SCHEDULED'
                 AND s.schedule_date >= CURDATE()) AS upcomingSchedules,

                (SELECT COUNT(*)
                 FROM schedule_staff ss
                 JOIN schedules s ON ss.schedule_id = s.schedule_id
                 WHERE ss.staff_id = ?
                 AND s.status = 'COMPLETED') AS completedSchedules,

                (SELECT COUNT(*)
                 FROM schedule_staff ss
                 JOIN schedules s ON ss.schedule_id = s.schedule_id
                 WHERE ss.staff_id = ?
                 AND s.status = 'MISSED') AS missedSchedules,

                (SELECT COUNT(*)
                 FROM teaching_logs
                 WHERE staff_id = ?) AS totalTeachingLogs,

                (SELECT COUNT(*)
                 FROM teaching_logs
                 WHERE staff_id = ?
                 AND status = 'PENDING') AS pendingLogs,

                (SELECT COUNT(*)
                 FROM teaching_logs
                 WHERE staff_id = ?
                 AND status = 'APPROVED') AS approvedLogs,

                (SELECT COUNT(*)
                 FROM teaching_logs
                 WHERE staff_id = ?
                 AND status = 'REJECTED') AS rejectedLogs,

                (SELECT COALESCE(SUM(hours_completed), 0)
                 FROM teaching_logs
                 WHERE staff_id = ?
                 AND status = 'APPROVED') AS totalApprovedHours
        `;

        const [rows] = await db.execute(sql, [
            staffId,
            staffId,
            staffId,
            staffId,
            staffId,
            staffId,
            staffId,
            staffId,
            staffId
        ]);

        return res.json(success(rows[0]));

    } catch (err) {
        return res.json(error(err.message));
    }
});

module.exports = router;
