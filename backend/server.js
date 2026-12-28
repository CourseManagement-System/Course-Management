const express = require('express')
const dotenv=require("dotenv")
dotenv.config()
const app = express()

const staffRouter = require('./routes/staff')
const logsRouter=require("./routes/teaching_logs")

app.use(express.json())

app.use('/staff', staffRouter)
app.use("/logs",logsRouter)
app.listen(process.env.PORT, (error) => {
    console.log(`Server started on port ${process.env.PORT}`)
})