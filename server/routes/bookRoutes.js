const express = require("express");
const requireAuth = require("../middleware/authMiddleware");
const { parseBookImage, verifyBookImage } = require("../middleware/bookImageUpload");
const {
	createBook,
	deleteBook,
	getBookById,
	getBooks,
	getMyBooks,
	updateBook,
	updateBookStatus,
} = require("../controllers/bookController");

const router = express.Router();

router.get("/", getBooks);
router.get("/mine", requireAuth, getMyBooks);
router.post("/", requireAuth, parseBookImage, verifyBookImage, createBook);
router.get("/:id", getBookById);
router.put("/:id", requireAuth, parseBookImage, verifyBookImage, updateBook);
router.patch("/:id/status", requireAuth, updateBookStatus);
router.delete("/:id", requireAuth, deleteBook);

module.exports = router;
