// CHANGE PASSWORD API
const express = require("express");
const db = require("../utils/dbConnection");
const router = express.Router();
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
require("dotenv").config();

const { success, error } = require("../utils/apiresponse");
const { authenticate } = require("../middleware/auth");

// LOGIN API
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.json(error("Email and password are required"));
    }

    const sql = "SELECT * FROM users WHERE email = ?";
    const [rows] = await db.execute(sql, [email]);

    if (rows.length === 0) {
      return res.json(error("Invalid email or password"));
    }

    const user = rows[0];

    if (user.status !== "ACTIVE") {
      return res.json(error("Account is inactive"));
    }
const isMatched = await bcrypt.compare(password, user.password);


if (!isMatched) {
  return res.json(error("Invalid email or password"));
}
    const token = jwt.sign(
      {
        user_id: user.user_id,
        role: user.role,
      },
      process.env.JWT_SECRET,
      { expiresIn: "1d" },
    );

    return res.json(
      success({
        message: "Login successful",
        token,
        user: {
          user_id: user.user_id,
          name: user.name,
          email: user.email,
          role: user.role,
        },
      }),
    );
  } catch (err) {
    return res.json(error(err.message));
  }
});
// CHANGE PASSWORD API
router.patch("/change-password", authenticate, async (req, res) => {
  try {
    const { newPassword } = req.body;

    if (!newPassword) {
      return res.json(error("New password is required"));
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    const sql = "UPDATE users SET password = ? WHERE user_id = ?";

    const [result] = await db.execute(sql, [hashedPassword, req.user.user_id]);

    return res.json(success(`Password changed: ${result.affectedRows}`));
  } catch (err) {
    return res.json(error(err.message));
  }
});

module.exports = router;
