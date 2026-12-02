const express = require("express");
const requireAuth = require("../middleware/authMiddleware");
const {
  getConversations,
  getMessages,
  markRead,
  openConversation,
  sendMessage,
} = require("../controllers/chatController");

const router = express.Router();

router.use(requireAuth);

router.get("/conversations", getConversations);
router.post("/conversations", openConversation);
router.get("/conversations/:conversationId/messages", getMessages);
router.post("/conversations/:conversationId/messages", sendMessage);
router.patch("/conversations/:conversationId/read", markRead);

module.exports = router;
