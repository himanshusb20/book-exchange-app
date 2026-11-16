const express = require("express");
const Notification = require("../models/Notification");
const requireAuth = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/unread-count", requireAuth, async (request, response) => {
  try {
    const unreadCount = await Notification.countDocuments({ recipient: request.user._id, readAt: null });
    return response.status(200).json({ unreadCount });
  } catch (error) {
    console.error("Unread notification count failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to fetch unread notifications" });
  }
});

router.get("/", requireAuth, async (request, response) => {
  try {
    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ recipient: request.user._id })
        .populate("actor", "name")
        .populate("book", "title")
        .sort({ createdAt: -1 })
        .limit(50),
      Notification.countDocuments({ recipient: request.user._id, readAt: null }),
    ]);
    return response.status(200).json({ notifications, unreadCount });
  } catch (error) {
    console.error("Notification list failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to fetch notifications" });
  }
});

router.patch("/read-all", requireAuth, async (request, response) => {
  try {
    await Notification.updateMany(
      { recipient: request.user._id, readAt: null },
      { $set: { readAt: new Date() } }
    );
    return response.status(200).json({ message: "Notifications marked as read" });
  } catch (error) {
    console.error("Mark-all-read failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to update notifications" });
  }
});

router.patch("/:id/read", requireAuth, async (request, response) => {
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: request.params.id, recipient: request.user._id, readAt: null },
      { $set: { readAt: new Date() } },
      { returnDocument: "after" }
    );
    if (!notification) return response.status(404).json({ message: "Unread notification not found" });
    return response.status(200).json({ message: "Notification marked as read", notification });
  } catch (error) {
    if (error.name === "CastError") return response.status(400).json({ message: "Invalid notification ID" });
    console.error("Mark-notification-read failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to update notification" });
  }
});

module.exports = router;