const express = require("express");
const User = require("../models/User");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { randomBytes, createHash } = require("node:crypto");
const emailService = require("../utils/emailService");
const requireAuth = require("../middleware/authMiddleware");
const Book = require("../models/Book");
const Request = require("../models/Request");
const { parseProfilePhoto, verifyProfilePhoto } = require("../middleware/bookImageUpload");
const { deleteProfilePhoto, uploadProfilePhoto } = require("../utils/bookImageService");

const router = express.Router();
const passwordResetResponse = {
  message: "If that email belongs to an account, password reset instructions will be sent.",
};

const toPublicProfile = (user, stats) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone || "",
  profilePhotoUrl: user.profilePhotoUrl || "",
  createdAt: user.createdAt,
  stats,
});

router.get("/profile", requireAuth, async (request, response) => {
  try {
    const [user, booksCount, sentRequestsCount, receivedRequestsCount] = await Promise.all([
      User.findById(request.user._id).select("name email phone profilePhotoUrl createdAt"),
      Book.countDocuments({ owner: request.user._id }),
      Request.countDocuments({ requester: request.user._id }),
      Request.countDocuments({ owner: request.user._id }),
    ]);

    if (!user) {
      return response.status(401).json({ message: "Your account is no longer available. Please log in again." });
    }

    return response.status(200).json({
      profile: toPublicProfile(user, { booksCount, sentRequestsCount, receivedRequestsCount }),
    });
  } catch (error) {
    console.error("Profile fetch failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to load your profile" });
  }
});

const validatePhone = (rawPhone) => {
  if (typeof rawPhone !== "string") {
    return { error: "Phone number must be text" };
  }
  const phone = rawPhone.trim();
  if (phone && (!/^\+?[\d\s().-]+$/.test(phone) || phone.replace(/\D/g, "").length < 7 || phone.replace(/\D/g, "").length > 15)) {
    return { error: "Enter a valid phone number with 7 to 15 digits" };
  }
  return { phone };
};

router.put("/profile", requireAuth, async (request, response) => {
  const body = request.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return response.status(400).json({ message: "Provide profile information to update" });
  }

  const allowedFields = new Set(["name", "phone"]);
  const unsupportedField = Object.keys(body).find((field) => !allowedFields.has(field));
  if (unsupportedField) {
    return response.status(400).json({ message: "Only your name and phone number can be updated here" });
  }

  const updates = {};
  if (Object.hasOwn(body, "name")) {
    if (typeof body.name !== "string" || !body.name.trim()) {
      return response.status(400).json({ message: "Name is required" });
    }
    if (body.name.trim().length > 100) {
      return response.status(400).json({ message: "Name must be 100 characters or fewer" });
    }
    updates.name = body.name.trim();
  }

  if (Object.hasOwn(body, "phone")) {
    const phoneResult = validatePhone(body.phone);
    if (phoneResult.error) {
      return response.status(400).json({ message: phoneResult.error });
    }
    updates.phone = phoneResult.phone;
  }

  if (!Object.keys(updates).length) {
    return response.status(400).json({ message: "Provide a name or phone number to update" });
  }

  try {
    const user = await User.findByIdAndUpdate(
      request.user._id,
      { $set: updates },
      { returnDocument: "after", runValidators: true, select: "name email phone profilePhotoUrl createdAt" }
    );

    if (!user) {
      return response.status(401).json({ message: "Your account is no longer available. Please log in again." });
    }

    const [booksCount, sentRequestsCount, receivedRequestsCount] = await Promise.all([
      Book.countDocuments({ owner: user._id }),
      Request.countDocuments({ requester: user._id }),
      Request.countDocuments({ owner: user._id }),
    ]);

    return response.status(200).json({
      message: "Profile updated successfully",
      profile: toPublicProfile(user, { booksCount, sentRequestsCount, receivedRequestsCount }),
    });
  } catch (error) {
    if (error.name === "ValidationError") {
      const message = Object.values(error.errors)[0]?.message || "Invalid profile information";
      return response.status(400).json({ message });
    }
    console.error("Profile update failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to update your profile" });
  }
});

router.post("/profile/photo", requireAuth, parseProfilePhoto, verifyProfilePhoto, async (request, response) => {
  let uploadedPhoto;
  try {
    uploadedPhoto = await uploadProfilePhoto(request.file);
  } catch (error) {
    console.error("Profile photo upload failed:", error.code || error.name || "UNKNOWN");
    return response.status(502).json({ message: "Unable to upload your profile photo. Please try again." });
  }

  try {
    const user = await User.findById(request.user._id).select("+profilePhotoPublicId");
    if (!user) {
      try {
        await deleteProfilePhoto(uploadedPhoto.publicId);
      } catch (cleanupError) {
        console.error("Unattached profile photo cleanup failed:", cleanupError.code || cleanupError.name || "UNKNOWN");
      }
      return response.status(401).json({ message: "Your account is no longer available. Please log in again." });
    }

    const previousPhotoPublicId = user.profilePhotoPublicId;
    user.profilePhotoUrl = uploadedPhoto.secureUrl;
    user.profilePhotoPublicId = uploadedPhoto.publicId;
    await user.save();

    if (previousPhotoPublicId) {
      try {
        await deleteProfilePhoto(previousPhotoPublicId);
      } catch (cleanupError) {
        console.error("Previous profile photo cleanup failed:", cleanupError.code || cleanupError.name || "UNKNOWN");
      }
    }

    return response.status(200).json({
      message: "Profile photo updated successfully",
      profilePhotoUrl: user.profilePhotoUrl,
    });
  } catch (error) {
    try {
      await deleteProfilePhoto(uploadedPhoto.publicId);
    } catch (cleanupError) {
      console.error("Unattached profile photo cleanup failed:", cleanupError.code || cleanupError.name || "UNKNOWN");
    }
    console.error("Profile photo update failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to save your profile photo. Your existing photo was not changed." });
  }
});

router.delete("/profile/photo", requireAuth, async (request, response) => {
  try {
    const user = await User.findById(request.user._id).select("+profilePhotoPublicId");
    if (!user) {
      return response.status(401).json({ message: "Your account is no longer available. Please log in again." });
    }

    const previousPhotoPublicId = user.profilePhotoPublicId;
    user.profilePhotoUrl = "";
    user.profilePhotoPublicId = null;
    await user.save();

    if (previousPhotoPublicId) {
      try {
        await deleteProfilePhoto(previousPhotoPublicId);
      } catch (cleanupError) {
        console.error("Removed profile photo cleanup failed:", cleanupError.code || cleanupError.name || "UNKNOWN");
      }
    }

    return response.status(200).json({ message: "Profile photo removed successfully", profilePhotoUrl: "" });
  } catch (error) {
    console.error("Profile photo removal failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to remove your profile photo" });
  }
});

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
      const errorCode = typeof error.code === "string" && /^[A-Z0-9_]+$/i.test(error.code)
        ? error.code
        : "UNKNOWN";
      const command = typeof error.command === "string" && /^[A-Z0-9_ ]+$/i.test(error.command)
        ? error.command
        : undefined;
      const responseCode = Number.isInteger(error.responseCode) ? error.responseCode : undefined;
      console.error("Password reset email delivery failed", {
        code: errorCode,
        command,
        responseCode,
      });

      try {
        await User.updateOne(
          { _id: user._id, passwordResetTokenHash: resetTokenHash },
          { $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1 } }
        );
      } catch (cleanupError) {
        console.error(
          "Password reset token cleanup failed:",
          cleanupError.code || cleanupError.name || "UNKNOWN"
        );
      }

      return response.status(503).json({
        message: "Unable to send a password reset email right now. Please try again later.",
      });
    }

    return response.status(200).json(passwordResetResponse);
  } catch (error) {
    console.error("Forgot password request failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({
      message: "Unable to process the password reset request. Please try again later.",
    });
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
        phone: user.phone || "",
      },
    });
  } catch (error) {
    console.error("Login error:", error);
    return response.status(500).json({ message: "Unable to log in" });
  }
});

router.post("/register", async (request, response) => {
  try {
    const { name, email, password, phone } = request.body || {};

    if (typeof name !== "string" || !name.trim()) {
      return response.status(400).json({ message: "Name is required" });
    }

    if (name.trim().length > 100) {
      return response.status(400).json({ message: "Name must be 100 characters or fewer" });
    }

    if (typeof email !== "string" || !email.trim()) {
      return response.status(400).json({ message: "Email is required" });
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
      return response.status(400).json({ message: "Please enter a valid email address" });
    }

    let validatedPhone = "";
    if (phone !== undefined && phone !== null && phone !== "") {
      const phoneResult = validatePhone(phone);
      if (phoneResult.error) {
        return response.status(400).json({ message: phoneResult.error });
      }
      validatedPhone = phoneResult.phone;
    }

    if (typeof password !== "string" || password.length < 6) {
      return response.status(400).json({ message: "Password must be at least 6 characters" });
    }

    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return response.status(409).json({ message: "An account with this email already exists" });
    }

    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      phone: validatedPhone,
      password,
    });

    return response.status(201).json({
      message: "User registered successfully",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone || "",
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
