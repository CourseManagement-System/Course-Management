
const jwt = require("jsonwebtoken");
require("dotenv").config();

const { success, error } = require("../utils/apiresponse");

const authenticate = (req, res, next) => {
    try {
        const token = req.headers.authorization?.split(" ")[1];

        if (!token) {
            return res.json(error("Invalid Token"));
        }

        req.user = jwt.verify(token, process.env.JWT_SECRET);

        console.log("new req:", req.url, "by user", req.user);

        next();

    } catch (err) {
        return res.json(error("Invalid or Expired Token"));
    }
};

const authorize = (...roles) => {
    return (req, res, next) => {

        if (!roles.includes(req.user.role)) {
            return res.json(error("Forbidden"));
        }

        next();
    };
};

module.exports = { authenticate, authorize };
