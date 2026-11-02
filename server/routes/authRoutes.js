const express = require("express");
const User = require("../models/User");

const router = express.Router();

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
