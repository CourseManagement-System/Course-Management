
const express = require("express");
const dotenv = require("dotenv");
dotenv.config();

const bcrypt = require("bcryptjs");
const db = require("../utils/dbConnection");
const { success, error } = require("../utils/apiresponse");
const { authenticate, authorize } = require("../middleware/auth");

const router = express.Router();

router.post("/add", authenticate, authorize("ADMIN"), async (req, res) => {
    const sql = `INSERT INTO users
        (name, email, password, phone, designation, role, status)
        VALUES (?, ?, ?, ?, ?, 'STAFF', 'ACTIVE')`;

    const { name, email, password, phone, designation } = req.body;

    // Hash password before storing in database
    const hashedPassword = await bcrypt.hash(password, 10);

    const [result] = await db.execute(sql, [
        name,
        email,
        hashedPassword,
        phone,
        designation,
    ]);

    if (result.affectedRows === 1) {
        res.json(
            success({
                staff_id: result.insertId,
                name,
                email,
                phone,
                designation,
                role: "STAFF",
                status: "ACTIVE",
            })
        );
    } else {
        res.json(error("staff not added"));
    }
});

router.get("/all", authenticate, authorize("ADMIN"), async (req, res) => {
    const sql = `SELECT user_id, name, email, phone, designation, role, status
                 FROM users
                 WHERE role = 'STAFF'`;

    const [rows] = await db.execute(sql);

    if (rows.length > 0) {
        res.json(success(rows));
    } else {
        res.json(error("No Staff Members Found"));
    }
});

router.get("/:staffId", authenticate, authorize("ADMIN"), async (req, res) => {
    const sql = `SELECT user_id, name, email, phone, designation, role, status
                 FROM users
                 WHERE user_id = ? AND role = 'STAFF'`;

    const [rows] = await db.execute(sql, [req.params.staffId]);

    if (rows[0]) {
        res.json(success(rows[0]));
    } else {
        res.json(error(" Staff Not Found"));
    }
});

router.put("/update/:staffId", authenticate, authorize("ADMIN"), async (req, res) => {
    const sql = `UPDATE users
                 SET name = ?, email = ?, phone = ?, designation = ?
                 WHERE user_id = ? AND role = 'STAFF'`;

    const { name, email, phone, designation } = req.body;

    const [result] = await db.execute(sql, [
        name,
        email,
        phone,
        designation,
        req.params.staffId
    ]);

    if (result.affectedRows === 1) {
        res.json(
            success({
                message: "Staff Updated Successfully",
                staff_id: req.params.staffId,
                name,
                email,
                phone,
                designation
            })
        );
    } else {
        res.json(error("Staff Not Found or Not Updated"));
    }
});

router.delete("/deactivate/:staffId", authenticate, authorize("ADMIN"), async (req, res) => {
    const sql = `UPDATE users
                 SET status = 'INACTIVE'
                 WHERE user_id = ? AND role = 'STAFF'`;

    const [result] = await db.execute(sql, [req.params.staffId]);

    if (result.affectedRows === 1) {
        res.json(
            success({
                message: "Staff Deactivated Successfully",
                staff_id: req.params.staffId
            })
        );
    } else {
        res.json(error("Staff Not Found"));
    }
});

router.put("/activate/:staffId", authenticate, authorize("ADMIN"), async (req, res) => {
    const sql = `UPDATE users
                 SET status = 'ACTIVE'
                 WHERE user_id = ? AND role = 'STAFF'`;

    const [result] = await db.execute(sql, [req.params.staffId]);

    if (result.affectedRows === 1) {
        res.json(
            success({
                message: "Staff Reactivated Successfully",
                staff_id: req.params.staffId
            })
        );
    } else {
        res.json(error("Staff Not Found"));
    }
});

module.exports = router;
