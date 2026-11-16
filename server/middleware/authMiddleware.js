const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");

const requireAuth = async (request, response, next) => {
  const authorization = request.get("Authorization");
  const match = typeof authorization === "string"
    ? authorization.match(/^Bearer\s+(\S+)$/i)
    : null;

  if (!match) {
    return response.status(401).json({ message: "Authentication is required" });
  }

  if (!process.env.JWT_SECRET) {
    console.error("JWT authentication is unavailable: server configuration is incomplete");
    return response.status(500).json({ message: "Unable to authenticate this request" });
  }

  let payload;
  try {
    payload = jwt.verify(match[1], process.env.JWT_SECRET);
  } catch {
    return response.status(401).json({ message: "Invalid or expired authentication token" });
  }

  if (typeof payload !== "object" || typeof payload.id !== "string" || !mongoose.isValidObjectId(payload.id)) {
    return response.status(401).json({ message: "Invalid or expired authentication token" });
  }

  try {
    const user = await User.findById(payload.id).select("_id");
    if (!user) {
      return response.status(401).json({ message: "Invalid or expired authentication token" });
    }

    request.user = user;
    return next();
  } catch (error) {
    console.error("JWT user lookup failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to authenticate this request" });
  }
};

module.exports = requireAuth;
