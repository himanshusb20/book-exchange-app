const express = require("express");
const Book = require("../models/Book");
const Request = require("../models/Request");
const Notification = require("../models/Notification");
const requireAuth = require("../middleware/authMiddleware");

const router = express.Router();

const createNotification = async (data) => {
  try {
    await Notification.create(data);
  } catch (error) {
    console.error("Notification creation failed:", error.code || error.name || "UNKNOWN");
  }
};

const refreshBookAvailability = async (bookId) => {
  const pendingRequest = await Request.exists({ book: bookId, status: "pending" });
  if (!pendingRequest) {
    await Book.updateOne({ _id: bookId, status: "Requested" }, { $set: { status: "Available" } });
    const requestCreatedDuringRefresh = await Request.exists({ book: bookId, status: "pending" });
    if (requestCreatedDuringRefresh) {
      await Book.updateOne({ _id: bookId, status: "Available" }, { $set: { status: "Requested" } });
    }
  }
};

router.post("/", requireAuth, async (request, response) => {
  const bookId = request.body?.bookId;
  if (typeof bookId !== "string" || !/^[a-f\d]{24}$/i.test(bookId)) {
    return response.status(400).json({ message: "A valid book ID is required" });
  }

  try {
    const book = await Book.findById(bookId);
    if (!book) return response.status(404).json({ message: "Book not found" });
    if (book.owner.toString() === request.user._id.toString()) {
      return response.status(400).json({ message: "You cannot request your own book" });
    }
    if (!["Available", "Requested"].includes(book.status)) {
      return response.status(409).json({ message: "This book is no longer available for requests" });
    }

    let bookRequest;
    try {
      bookRequest = await Request.create({
        book: book._id,
        requester: request.user._id,
        owner: book.owner,
      });
    } catch (error) {
      if (error.code === 11000) {
        return response.status(409).json({ message: "You already have a pending request for this book" });
      }
      throw error;
    }

    const updatedBook = await Book.findOneAndUpdate(
      { _id: book._id, status: { $in: ["Available", "Requested"] } },
      { $set: { status: "Requested" } },
      { returnDocument: "after" }
    );
    if (!updatedBook) {
      await bookRequest.deleteOne();
      return response.status(409).json({ message: "This book is no longer available for requests" });
    }

    await createNotification({
      recipient: book.owner,
      actor: request.user._id,
      book: book._id,
      request: bookRequest._id,
      type: "book_request",
    });

    return response.status(201).json({ message: "Book request sent", request: bookRequest });
  } catch (error) {
    console.error("Book request creation failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to send the book request" });
  }
});

router.get("/transactions", requireAuth, async (request, response) => {
  try {
    const requests = await Request.find({
      $or: [{ requester: request.user._id }, { owner: request.user._id }],
    })
      .populate("book", "title author price image status exchangeOption")
      .populate("requester", "name email phone")
      .populate("owner", "name email phone")
      .sort({ createdAt: -1 });

    const transactions = requests.map((item) => {
      const bookStatus = item.book?.status;
      const isAcceptedOrCompleted = item.status === "accepted";
      const isCompleted = isAcceptedOrCompleted && ["Sold", "Exchanged"].includes(bookStatus);

      const formatParticipant = (participant) => {
        if (!participant) return { name: "Former member" };
        const info = { name: participant.name || "Former member" };
        if (isAcceptedOrCompleted) {
          info.email = participant.email || "";
          info.phone = participant.phone || "";
        }
        return info;
      };

      return {
        id: item._id,
        date: item.createdAt,
        status: isCompleted ? "completed" : item.status,
        transactionType: item.book?.exchangeOption === "Sell"
          ? "Sale"
          : item.book?.exchangeOption === "Exchange"
            ? "Exchange"
            : "Sale or exchange",
        role: item.requester?._id?.toString() === request.user._id.toString() ? "requester" : "owner",
        book: {
          id: item.book?._id || null,
          title: item.book?.title || "Book listing unavailable",
          author: item.book?.author || "",
          price: item.book?.price ?? null,
          image: item.book?.image || "",
        },
        requester: formatParticipant(item.requester),
        owner: formatParticipant(item.owner),
      };
    });

    return response.status(200).json({ transactions });
  } catch (error) {
    console.error("Transaction history fetch failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to fetch transaction history" });
  }
});

router.get("/sent", requireAuth, async (request, response) => {
  try {
    const requests = await Request.find({ requester: request.user._id })
      .populate("book", "title author image status")
      .populate("owner", "name")
      .sort({ createdAt: -1 });
    return response.status(200).json({ requests });
  } catch (error) {
    console.error("Sent request fetch failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to fetch sent requests" });
  }
});

router.get("/received", requireAuth, async (request, response) => {
  try {
    const requests = await Request.find({ owner: request.user._id })
      .populate("book", "title author image status")
      .populate("requester", "name")
      .sort({ createdAt: -1 });
    return response.status(200).json({ requests });
  } catch (error) {
    console.error("Received request fetch failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to fetch received requests" });
  }
});

router.patch("/:id", requireAuth, async (request, response) => {
  const { status } = request.body || {};
  if (!["accepted", "rejected"].includes(status)) {
    return response.status(400).json({ message: "Status must be accepted or rejected" });
  }

  try {
    const pendingRequest = await Request.findById(request.params.id);
    if (!pendingRequest) return response.status(404).json({ message: "Request not found" });
    if (pendingRequest.owner.toString() !== request.user._id.toString()) {
      return response.status(403).json({ message: "Only the book owner can decide this request" });
    }
    if (pendingRequest.status !== "pending") {
      return response.status(409).json({ message: "This request has already been processed" });
    }

    if (status === "accepted") {
      const reservedBook = await Book.findOneAndUpdate(
        { _id: pendingRequest.book, status: "Requested" },
        { $set: { status: "Reserved" } },
        { returnDocument: "after" }
      );
      if (!reservedBook) {
        return response.status(409).json({ message: "This book has already been reserved or is unavailable" });
      }

      const acceptedRequest = await Request.findOneAndUpdate(
        { _id: pendingRequest._id, owner: request.user._id, status: "pending" },
        { $set: { status: "accepted" } },
        { returnDocument: "after" }
      );
      if (!acceptedRequest) {
        await Book.updateOne({ _id: reservedBook._id, status: "Reserved" }, { $set: { status: "Requested" } });
        await refreshBookAvailability(reservedBook._id);
        return response.status(409).json({ message: "This request has already been processed" });
      }

      const otherPendingRequests = await Request.find({
        _id: { $ne: acceptedRequest._id },
        book: acceptedRequest.book,
        status: "pending",
      }).select("_id requester");
      for (const otherRequest of otherPendingRequests) {
        const rejectedRequest = await Request.findOneAndUpdate(
          { _id: otherRequest._id, status: "pending" },
          { $set: { status: "rejected" } },
          { returnDocument: "after" }
        );
        if (rejectedRequest) {
          await createNotification({
            recipient: rejectedRequest.requester,
            actor: request.user._id,
            book: acceptedRequest.book,
            request: rejectedRequest._id,
            type: "request_rejected",
          });
        }
      }

      await createNotification({
        recipient: acceptedRequest.requester,
        actor: request.user._id,
        book: acceptedRequest.book,
        request: acceptedRequest._id,
        type: "request_accepted",
      });
      return response.status(200).json({ message: "Request accepted and book reserved", request: acceptedRequest });
    }

    const rejectedRequest = await Request.findOneAndUpdate(
      { _id: pendingRequest._id, owner: request.user._id, status: "pending" },
      { $set: { status: "rejected" } },
      { returnDocument: "after" }
    );
    if (!rejectedRequest) return response.status(409).json({ message: "This request has already been processed" });

    await refreshBookAvailability(rejectedRequest.book);
    await createNotification({
      recipient: rejectedRequest.requester,
      actor: request.user._id,
      book: rejectedRequest.book,
      request: rejectedRequest._id,
      type: "request_rejected",
    });
    return response.status(200).json({ message: "Request rejected", request: rejectedRequest });
  } catch (error) {
    if (error.name === "CastError") return response.status(400).json({ message: "Invalid request ID" });
    console.error("Request decision failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to update this request" });
  }
});

router.delete("/:id", requireAuth, async (request, response) => {
  try {
    const pendingRequest = await Request.findById(request.params.id);
    if (!pendingRequest) return response.status(404).json({ message: "Request not found" });
    if (pendingRequest.requester.toString() !== request.user._id.toString()) {
      return response.status(403).json({ message: "Only the requester can cancel this request" });
    }

    const cancelledRequest = await Request.findOneAndUpdate(
      { _id: pendingRequest._id, requester: request.user._id, status: "pending" },
      { $set: { status: "cancelled" } },
      { returnDocument: "after" }
    );
    if (!cancelledRequest) return response.status(409).json({ message: "Only pending requests can be cancelled" });

    await refreshBookAvailability(cancelledRequest.book);
    return response.status(200).json({ message: "Request cancelled", request: cancelledRequest });
  } catch (error) {
    if (error.name === "CastError") return response.status(400).json({ message: "Invalid request ID" });
    console.error("Request cancellation failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to cancel this request" });
  }
});

module.exports = router;