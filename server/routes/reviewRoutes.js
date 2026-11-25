const express = require("express");
const Book = require("../models/Book");
const Request = require("../models/Request");
const Review = require("../models/Review");
const requireAuth = require("../middleware/authMiddleware");

const router = express.Router();

const toPublicReview = (review) => ({
  id: review._id,
  rating: review.rating,
  comment: review.comment,
  createdAt: review.createdAt,
  updatedAt: review.updatedAt,
  reviewer: {
    id: review.reviewer?._id || review.reviewer,
    name: review.reviewer?.name || "BookSwap member",
  },
});

const validateReviewInput = (body) => {
  const rating = Number(body?.rating);
  const comment = typeof body?.comment === "string" ? body.comment.trim() : "";
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { error: "Rating must be a whole number from 1 to 5" };
  }
  if (!comment || comment.length > 1000) {
    return { error: "Comment is required and must be 1,000 characters or fewer" };
  }
  return { rating, comment };
};

router.get("/book/:bookId", async (request, response) => {
  if (!/^[a-f\d]{24}$/i.test(request.params.bookId || "")) {
    return response.status(400).json({ message: "A valid book ID is required" });
  }

  try {
    const reviews = await Review.find({ book: request.params.bookId })
      .populate("reviewer", "name")
      .sort({ createdAt: -1 });
    const averageRating = reviews.length
      ? Math.round((reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length) * 10) / 10
      : 0;
    return response.status(200).json({
      reviews: reviews.map(toPublicReview),
      averageRating,
      reviewCount: reviews.length,
    });
  } catch (error) {
    console.error("Review list failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to load reviews" });
  }
});

router.get("/seller/:sellerId", async (request, response) => {
  if (!/^[a-f\d]{24}$/i.test(request.params.sellerId || "")) {
    return response.status(400).json({ message: "A valid seller ID is required" });
  }

  try {
    const reviews = await Review.find({ seller: request.params.sellerId })
      .populate("reviewer", "name")
      .populate("book", "title")
      .sort({ createdAt: -1 });
    const averageRating = reviews.length
      ? Math.round((reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length) * 10) / 10
      : 0;

    return response.status(200).json({
      reviews: reviews.map((review) => ({
        ...toPublicReview(review),
        book: review.book ? { id: review.book._id, title: review.book.title } : null,
      })),
      averageRating,
      reviewCount: reviews.length,
    });
  } catch (error) {
    console.error("Seller review list failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to load seller reviews" });
  }
});

router.post("/", requireAuth, async (request, response) => {
  const bookId = request.body?.bookId;
  if (typeof bookId !== "string" || !/^[a-f\d]{24}$/i.test(bookId)) {
    return response.status(400).json({ message: "A valid book ID is required" });
  }
  const validated = validateReviewInput(request.body);
  if (validated.error) return response.status(400).json({ message: validated.error });

  try {
    const book = await Book.findById(bookId).select("_id owner");
    if (!book) return response.status(404).json({ message: "Book not found" });
    if (book.owner.toString() === request.user._id.toString()) {
      return response.status(400).json({ message: "You cannot review your own listing" });
    }

    const acceptedRequest = await Request.findOne({
      book: book._id,
      requester: request.user._id,
      status: "accepted",
    }).select("_id");
    if (!acceptedRequest) {
      return response.status(403).json({ message: "You can review this book after the owner accepts your request" });
    }

    const review = await Review.create({
      book: book._id,
      reviewer: request.user._id,
      seller: book.owner,
      rating: validated.rating,
      comment: validated.comment,
    });
    await review.populate("reviewer", "name");
    return response.status(201).json({ message: "Review published", review: toPublicReview(review) });
  } catch (error) {
    if (error.code === 11000) {
      return response.status(409).json({ message: "You have already reviewed this book" });
    }
    console.error("Review create failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to publish your review" });
  }
});

router.patch("/:id", requireAuth, async (request, response) => {
  const validated = validateReviewInput(request.body);
  if (validated.error) return response.status(400).json({ message: validated.error });

  try {
    const review = await Review.findById(request.params.id);
    if (!review) return response.status(404).json({ message: "Review not found" });
    if (review.reviewer.toString() !== request.user._id.toString()) {
      return response.status(403).json({ message: "You can only edit your own review" });
    }

    review.rating = validated.rating;
    review.comment = validated.comment;
    await review.save();
    await review.populate("reviewer", "name");
    return response.status(200).json({ message: "Review updated", review: toPublicReview(review) });
  } catch (error) {
    if (error.name === "CastError") return response.status(400).json({ message: "Invalid review ID" });
    console.error("Review update failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to update your review" });
  }
});

router.delete("/:id", requireAuth, async (request, response) => {
  try {
    const review = await Review.findById(request.params.id);
    if (!review) return response.status(404).json({ message: "Review not found" });
    if (review.reviewer.toString() !== request.user._id.toString()) {
      return response.status(403).json({ message: "You can only delete your own review" });
    }
    await review.deleteOne();
    return response.status(200).json({ message: "Review deleted" });
  } catch (error) {
    if (error.name === "CastError") return response.status(400).json({ message: "Invalid review ID" });
    console.error("Review delete failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to delete your review" });
  }
});

module.exports = router;
