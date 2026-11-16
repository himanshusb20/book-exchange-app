const express = require("express");
const User = require("../models/User");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { randomBytes, createHash } = require("node:crypto");
const emailService = require("../utils/emailService");

const router = express.Router();
const passwordResetResponse = {
  message: "If an account exists for that email, a password reset link will be sent.",
};

router.post("/forgot-password", async (request, response) => {
  const email = request.body?.email;
  if (typeof email !== "string" || !/^\S+@\S+\.\S+$/.test(email.trim())) {
    return response.status(400).json({ message: "Please enter a valid email address" });
  }

  try {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select("+passwordResetTokenHash");
    if (!user) {
      return response.status(200).json(passwordResetResponse);
    }

    const resetToken = randomBytes(32).toString("hex");
    const resetTokenHash = createHash("sha256").update(resetToken).digest("hex");
    const resetExpiresAt = new Date(Date.now() + 15 * 60 * 1000);

    user.passwordResetTokenHash = resetTokenHash;
    user.passwordResetExpiresAt = resetExpiresAt;
    await user.save();

    try {
      await emailService.sendPasswordResetEmail(user.email, resetToken);
    } catch (error) {
      await User.updateOne(
        { _id: user._id, passwordResetTokenHash: resetTokenHash },
        { $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1 } }
      );
      console.error("Password reset email delivery failed:", error.code || "UNKNOWN");
    }

    return response.status(200).json(passwordResetResponse);
  } catch (error) {
    console.error("Forgot password request failed:", error.code || error.name || "UNKNOWN");
    return response.status(200).json(passwordResetResponse);
  }
});

router.post("/reset-password/:token", async (request, response) => {
  const { token } = request.params;
  const { password, confirmPassword } = request.body || {};

  if (typeof token !== "string" || !/^[a-f\d]{64}$/i.test(token)) {
    return response.status(400).json({ message: "This password reset link is invalid or has expired." });
  }
  if (typeof password !== "string" || password.length < 6) {
    return response.status(400).json({ message: "Password must be at least 6 characters" });
  }
  if (password !== confirmPassword) {
    return response.status(400).json({ message: "Passwords do not match" });
  }

  try {
    const resetTokenHash = createHash("sha256").update(token).digest("hex");
    const user = await User.findOneAndUpdate(
      {
        passwordResetTokenHash: resetTokenHash,
        passwordResetExpiresAt: { $gt: new Date() },
      },
      {
        $unset: {
          passwordResetTokenHash: 1,
          passwordResetExpiresAt: 1,
        },
      },
      { returnDocument: "after" }
    );

    if (!user) {
      return response.status(400).json({ message: "This password reset link is invalid or has expired." });
    }

    user.password = password;
    await user.save();

    return response.status(200).json({ message: "Password reset successful. You can now log in." });
  } catch (error) {
    console.error("Password reset failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to reset password. Please try again." });
  }
});

router.post("/login", async (request, response) => {
  try {
    const { email, password } = request.body || {};

    if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
      return response.status(401).json({ message: "Invalid email or password" });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return response.status(401).json({ message: "Invalid email or password" });
    }

    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is missing from the server environment");
    }

    const tokenPayload = { id: user._id.toString() };
    const tokenOptions = process.env.JWT_EXPIRES_IN
      ? { expiresIn: process.env.JWT_EXPIRES_IN }
      : {};
    const token = jwt.sign(tokenPayload, process.env.JWT_SECRET, tokenOptions);

    return response.status(200).json({
      message: "Login successful",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    console.error("Login error:", error);
    return response.status(500).json({ message: "Unable to log in" });
  }
});

router.post("/register", async (request, response) => {
  try {
    const { name, email, password } = request.body;

    if (!name || !name.trim()) {
      return response.status(400).json({ message: "Name is required" });
    }

    if (!email || !email.trim()) {
      return response.status(400).json({ message: "Email is required" });
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
      return response.status(400).json({ message: "Please enter a valid email address" });
    }

    if (!password || password.length < 6) {
      return response.status(400).json({ message: "Password must be at least 6 characters" });
    }

    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return response.status(409).json({ message: "An account with this email already exists" });
    }

    const user = await User.create({ name: name.trim(), email: normalizedEmail, password });

    return response.status(201).json({
      message: "User registered successfully",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      return response.status(409).json({ message: "An account with this email already exists" });
    }

    if (error.name === "ValidationError") {
      const messages = Object.values(error.errors).map((item) => item.message);
      return response.status(400).json({ message: messages[0] || "Invalid user data" });
    }

    console.error("Registration error:", error);
    return response.status(500).json({ message: "Unable to register user" });
  }
});

module.exports = router;
