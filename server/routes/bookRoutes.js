const express = require("express");
const requireAuth = require("../middleware/authMiddleware");
const { parseBookImage, verifyBookImage } = require("../middleware/bookImageUpload");
const { createBook } = require("../controllers/bookController");

const router = express.Router();

router.post("/", requireAuth, parseBookImage, verifyBookImage, createBook);

module.exports = router;
