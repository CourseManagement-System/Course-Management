const express = require('express')
const app = express()

const staffRouter = require('./routes/staff')

app.use(express.json())

app.use('/staff', staffRouter)

app.listen(4444, () => {
    console.log("Server started on port 4444")
})