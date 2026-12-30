const express=require("express")
const dotenv=require("dotenv")
dotenv.config()
const {success,error}=require("../utils/apiresponse")
const db = require("../utils/dbConnection");
const{authenticate,authorize}=require("../middleware/auth")
const router=express.Router();



// 1. ADMIN DASHBOARD

router.get("/admin", authenticate, authorize("ADMIN"), async (req, res) => {
    try {
        const sql = `
            SELECT
                (SELECT COUNT(*)
                 FROM users
                 WHERE role = 'STAFF'
                 AND status = 'ACTIVE') AS activeStaff,

                (SELECT COUNT(*)
                 FROM courses) AS totalCourses,

                (SELECT COUNT(*)
                 FROM courses
                 WHERE status = 'ONGOING') AS ongoingCourses,

                (SELECT COUNT(*)
                 FROM courses
                 WHERE status = 'UPCOMING') AS upcomingCourses,

                (SELECT COUNT(*)
                 FROM schedules) AS totalSchedules,

                (SELECT COUNT(*)
                 FROM schedules
                 WHERE status = 'COMPLETED') AS completedSchedules,

                (SELECT COUNT(*)
                 FROM teaching_logs) AS totalTeachingLogs,

                (SELECT COUNT(*)
                 FROM teaching_logs
                 WHERE status = 'PENDING') AS pendingLogs,

                (SELECT COUNT(*)
                 FROM teaching_logs
                 WHERE status = 'APPROVED') AS approvedLogs,

                (SELECT COUNT(*)
                 FROM teaching_logs
                 WHERE status = 'REJECTED') AS rejectedLogs,

                (SELECT COALESCE(SUM(hours_completed), 0)
                 FROM teaching_logs
                 WHERE status = 'APPROVED') AS totalApprovedHours
        `;

        const [rows] = await db.execute(sql);

        res.json(success(rows[0]));

    } catch (err) {
        res.json(error(err.message));
    }
});

module.exports = router;
