
const express = require("express");
const db = require("../utils/dbConnection");
const { success, error } = require("../utils/apiresponse");
const { authenticate, authorize } = require("../middleware/auth");
const router = express.Router();
router.use(authenticate);
// 1. ADD MODULE
router.post("/add", authenticate, authorize("ADMIN"),async (req, res) => {
    try {

        const { courseId, moduleName, description, plannedHours, status } = req.body;

        // Check required fields
        if (!courseId || !moduleName || plannedHours === undefined || !status) {
            return res.json(error("Please provide all required fields"));
        }

        const moduleStatus = status.toUpperCase();

        if (!["UPCOMING", "ONGOING", "COMPLETED"].includes(moduleStatus)) {
            return res.json(error("Invalid Module Status"));
        }

        const sql = "INSERT INTO modules (course_id, module_name, description, planned_hours, status) VALUES (?, ?, ?, ?, ?)";

        const checkCourse = "SELECT course_id FROM courses WHERE course_id=?";
        const [courseRows] = await db.execute(checkCourse, [courseId]);

        if (courseRows.length === 0) {
            return res.json(error("Course Not Found"));
        }

        const [result] = await db.execute(sql, [
            courseId,
            moduleName,
            description ?? null,
            plannedHours,
            moduleStatus
        ]);

        if (result.affectedRows === 1) {
            res.json(success({
                module_id: result.insertId,
                course_id: courseId,
                module_name: moduleName,
                description,
                planned_hours: plannedHours,
                status: moduleStatus,
                message: "Module created successfully"
            }));
        } else {
            res.json(error("Module Not Saved"));
        }

    } catch (err) {
        res.json(error(err.message));
    }
});

//2. GET MODULES BY COURSE ID
router.get("/courses/:courseId", authenticate, authorize("ADMIN", "STAFF"), async (req, res) => {
    try {
        const sql = "SELECT * FROM modules WHERE course_id=?";

        const [rows] = await db.execute(sql, [req.params.courseId]);

        res.json(success(rows));
    } catch (err) {
        res.json(error(err.message));
    }
});


// 3. GET MODULE BY MODULE ID
router.get("/:moduleId",authenticate, authorize("ADMIN", "STAFF"), async (req, res) => {
    try {
        const sql = "SELECT * FROM modules WHERE module_id=?";

        const [rows] = await db.execute(sql, [req.params.moduleId]);

        if (rows[0]) {
            res.json(success(rows[0]));
        } else {
            res.json(error("Module Not Found"));
        }
    } catch (err) {
        res.json(error(err.message));
    }
});


// 4. UPDATE MODULE
router.put("/:moduleId",authenticate, authorize("ADMIN"), async (req, res) => {
    try {
        const sql = "UPDATE modules SET module_name=?, description=?, planned_hours=?, status=? WHERE module_id=?";

        const { moduleName, description, plannedHours, status } = req.body;

        const moduleStatus = status.toUpperCase();

        if (!["UPCOMING", "ONGOING", "COMPLETED"].includes(moduleStatus)) {
            return res.json(error("Invalid Module Status"));
        }

        if (Number(plannedHours) <= 0) {
            return res.json(error("Planned Hours Must Be Greater Than Zero"));
        }

        const checkSql = "SELECT module_id FROM modules WHERE module_id=?";
        const [rows] = await db.execute(checkSql, [req.params.moduleId]);

        if (rows.length === 0) {
            return res.json(error("Module Not Found"));
        }

        const [result] = await db.execute(sql, [
            moduleName,
            description || null,
            plannedHours,
            moduleStatus,
            req.params.moduleId
        ]);

        res.json(success({
            count: result.affectedRows,
            message: "Module updated successfully"
        }));
    } catch (err) {
        res.json(error(err.message));
    }
});


// 5. DELETE MODULE
router.delete("/:moduleId",authenticate, authorize("ADMIN"),  async (req, res) => {
    try {
        const moduleId = req.params.moduleId;

        const checkSql = "SELECT module_id FROM modules WHERE module_id=?";
        const [rows] = await db.execute(checkSql, [moduleId]);

        if (rows.length === 0) {
            return res.json(error("Module Not Found"));
        }

        // Check daily schedules
        const scheduleSql = "SELECT schedule_id FROM schedules WHERE module_id=?";
        const [scheduleRows] = await db.execute(scheduleSql, [moduleId]);

        if (scheduleRows.length > 0) {
            return res.json(error("Cannot delete module. Daily schedules exist."));
        }

        // Check weekly schedules
        const weeklySql = "SELECT weekly_schedule_id FROM weekly_schedules WHERE module_id=?";
        const [weeklyRows] = await db.execute(weeklySql, [moduleId]);

        if (weeklyRows.length > 0) {
            return res.json(error("Cannot delete module. Weekly schedules exist."));
        }

        const sql = "DELETE FROM modules WHERE module_id=?";
        const [result] = await db.execute(sql, [moduleId]);

        if (result.affectedRows === 1) {
            res.json(success({ message: "Module deleted successfully" }));
        } else {
            res.json(error("Module Not Deleted"));
        }
    } catch (err) {
        res.json(error(err.message));
    }
});

module.exports = router;
