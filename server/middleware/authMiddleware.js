const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");

const extractBearerToken = (authorization) => {
  const match = typeof authorization === "string"
    ? authorization.match(/^Bearer\s+(\S+)$/i)
    : null;
  return match ? match[1] : null;
};

const verifyAuthToken = async (rawToken, selectFields = "_id") => {
  const token = extractBearerToken(rawToken) || (typeof rawToken === "string" ? rawToken.trim() : "");
  if (!token) {
    return { status: 401, message: "Authentication is required" };
  }

  if (!process.env.JWT_SECRET) {
    console.error("JWT authentication is unavailable: server configuration is incomplete");
    return { status: 500, message: "Unable to authenticate this request" };
  }

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return { status: 401, message: "Invalid or expired authentication token" };
  }

  if (typeof payload !== "object" || typeof payload.id !== "string" || !mongoose.isValidObjectId(payload.id)) {
    return { status: 401, message: "Invalid or expired authentication token" };
  }

  try {
    const user = await User.findById(payload.id).select(selectFields);
    if (!user) {
      return { status: 401, message: "Invalid or expired authentication token" };
    }
    return { user };
  } catch (error) {
    console.error("JWT user lookup failed:", error.code || error.name || "UNKNOWN");
    return { status: 500, message: "Unable to authenticate this request" };
  }
};

const requireAuth = async (request, response, next) => {
  const token = extractBearerToken(request.get("Authorization"));
  if (!token) {
    return response.status(401).json({ message: "Authentication is required" });
  }

  const result = await verifyAuthToken(token, "_id");
  if (!result.user) {
    return response.status(result.status).json({ message: result.message });
  }

  request.user = result.user;
  return next();
};

requireAuth.verifyAuthToken = verifyAuthToken;

module.exports = requireAuth;
