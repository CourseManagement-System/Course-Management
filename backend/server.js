const express = require('express')
const dotenv = require("dotenv")
dotenv.config()

const app = express()

const authRouter = require("./routes/auth");
const staffRouter = require('./routes/staff')
const courseRouter=require('./routes/courses')
const logsRouter = require("./routes/teaching_logs")
const moduleRouter = require("./routes/modules")

app.use(express.json())

app.use('/staff', staffRouter)

app.use("/logs", logsRouter)
app.use("/auth", authRouter)
app.use("/modules", moduleRouter)


app.use("/courses",courseRouter)

app.listen(process.env.PORT, (error) => {
    console.log(`Server started on port ${process.env.PORT}`)
})