
const express = require('express');
const db = require('../utils/dbConnection');
const { success, error } = require('../utils/apiresponse');
const { authenticate, authorize }=require('../middleware/auth');
const router = express.Router();

router.post('/add',authenticate,authorize("ADMIN"), async (req, res) => {
    try {
        const {course_name, description, start_date, end_date,total_planned_hours, status} = req.body;

        const sql = `INSERT INTO courses 
        (course_name, description, start_date, end_date,total_planned_hours, status)
        VALUES (?, ?, ?, ?, ?, ?)`;

        const [result] = await db.execute(sql, [
            course_name, description || null, start_date, end_date,total_planned_hours, status
        ]);

        res.status(201).json(success({
            message: "Course created successfully",
            course_id: result.insertId,course_name, description, start_date, end_date,total_planned_hours, status
        }));

    }
    catch (err) {
        res.status(500).json(error(err.message));
    }
});

router.get('/all',authenticate,authorize("ADMIN","STAFF"), async (req, res) => {
    try {
        const sql = "SELECT * FROM courses";

        const [rows] = await db.execute(sql);

        res.json(success(rows));
    }
    catch (err) {
        res.status(500).json(error(err.message));
    }
});

router.get('/:courseId',authenticate,authorize("ADMIN","STAFF"), async (req, res) => {
    try {
        const courseId = req.params.courseId;

        const sql = "SELECT * FROM courses WHERE course_id = ?";

        const [rows] = await db.execute(sql, [courseId]);

        if (rows.length === 0) {
            return res.status(404).json(error("Course not found"));
        }
-
        res.json(success(rows[0]));
    }
    catch (err) {
        res.status(500).json(error(err.message));
    }
});

router.put('/:courseId',authenticate,authorize("ADMIN"), async (req, res) => {
    try {
        const courseId = req.params.courseId;

        const {course_name, description, start_date, end_date,total_planned_hours, status} = req.body;

        
        const [rows] = await db.execute(
            "SELECT course_id FROM courses WHERE course_id = ?",
            [courseId]
        );

        if (rows.length === 0) {
            return res.status(404).json(error("Course not found"));
        }

        const sql = `UPDATE courses SET course_name = ?,description = ?,start_date = ?,end_date = ?, total_planned_hours = ?, status = ? WHERE course_id = ?`;

        await db.execute(sql, [
            course_name, description || null,  start_date, end_date,total_planned_hours, status,courseId
        ]);

        res.json(success("Course updated successfully"));
    }
    catch (err) {
        res.status(500).json(error(err.message));
    }
});



router.delete('/:courseId',authenticate,authorize("ADMIN"), async (req, res) => {
    try {
        const courseId = req.params.courseId;

        
        const [rows] = await db.execute(
            "SELECT course_id FROM courses WHERE course_id = ?",
            [courseId]
        );

        if (rows.length === 0) {
            return res.status(404).json(error("Course not found"));
        }

        const sql = "DELETE FROM courses WHERE course_id = ?";

        await db.execute(sql, [courseId]);

        res.json(success("Course deleted successfully"));
    }
    catch (err) {
        if (err.code === 'ER_ROW_IS_REFERENCED_2') {
            return res.status(409).json(
                error("Cannot delete course because dependent records exist")
            );
        }

        res.status(500).json(error(err.message));
    }
});


module.exports = router;
