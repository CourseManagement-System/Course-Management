const express = require("express");
const dotenv = require("dotenv");

dotenv.config();

const app = express();

// Import routes
const authRouter = require("./routes/auth");
const staffRouter = require("./routes/staff");
const courseRouter = require("./routes/courses");
const logsRouter = require("./routes/teaching_logs");
const moduleRouter = require("./routes/modules");
const adminDashboardRouter = require("./routes/adminDashboard");
const weeklyScheduleRouter = require("./routes/weekly_schedule");
const dailyScheduleRouter = require("./routes/daily_schedule");
const staffDashboardRouter = require("./routes/staffDashboard");
// Middleware
app.use(express.json());
// Server Health Check API
app.get("/test", (req, res) => {
  res.send("Server started successfully");
});

// Register routes
app.use("/auth", authRouter);
app.use("/staff", staffRouter);
app.use("/logs", logsRouter);
app.use("/modules", moduleRouter);
app.use("/schedule/weekly", weeklyScheduleRouter);
app.use("/daily_schedule", dailyScheduleRouter);
app.use("/courses", courseRouter);
app.use("/dashboard", adminDashboardRouter);
app.use("/dashboard", staffDashboardRouter);

app.listen(process.env.PORT, (error) => {
  console.log(`Server started on port ${process.env.PORT}`);
});
