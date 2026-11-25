const express = require("express");
const Book = require("../models/Book");
const Wishlist = require("../models/Wishlist");
const requireAuth = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/", requireAuth, async (request, response) => {
  try {
    const items = await Wishlist.find({ user: request.user._id })
      .populate({
        path: "book",
        select: "title author category condition price image status exchangeOption owner",
        populate: { path: "owner", select: "name" },
      })
      .sort({ createdAt: -1 });

    return response.status(200).json({
      wishlist: items
        .filter((item) => item.book)
        .map((item) => ({
          id: item._id,
          addedAt: item.createdAt,
          book: item.book,
        })),
    });
  } catch (error) {
    console.error("Wishlist fetch failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to load your wishlist" });
  }
});

router.post("/", requireAuth, async (request, response) => {
  const bookId = request.body?.bookId;
  if (typeof bookId !== "string" || !/^[a-f\d]{24}$/i.test(bookId)) {
    return response.status(400).json({ message: "A valid book ID is required" });
  }

  try {
    const book = await Book.findById(bookId).select("_id owner");
    if (!book) return response.status(404).json({ message: "Book not found" });
    if (book.owner.toString() === request.user._id.toString()) {
      return response.status(400).json({ message: "You cannot save your own listing" });
    }

    const item = await Wishlist.create({ user: request.user._id, book: book._id });
    return response.status(201).json({ message: "Book saved to your wishlist", wishlistItem: { id: item._id, bookId: book._id } });
  } catch (error) {
    if (error.code === 11000) {
      return response.status(409).json({ message: "This book is already in your wishlist" });
    }
    console.error("Wishlist create failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to save this book" });
  }
});

router.delete("/:bookId", requireAuth, async (request, response) => {
  if (!/^[a-f\d]{24}$/i.test(request.params.bookId || "")) {
    return response.status(400).json({ message: "A valid book ID is required" });
  }

  try {
    const item = await Wishlist.findOneAndDelete({ user: request.user._id, book: request.params.bookId });
    if (!item) return response.status(404).json({ message: "This book is not in your wishlist" });
    return response.status(200).json({ message: "Book removed from your wishlist" });
  } catch (error) {
    console.error("Wishlist delete failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to update your wishlist" });
  }
});

module.exports = router;
