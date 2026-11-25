const Book = require("../models/Book");
const Request = require("../models/Request");
const { deleteBookImage, uploadBookImage } = require("../utils/bookImageService");

const allowedConditions = new Set(["Like New", "Good", "Used"]);
const allowedExchangeOptions = new Set(["Sell", "Exchange", "Both"]);
const allowedAvailabilityStatuses = new Set(["Available", "Requested", "Reserved", "Sold", "Exchanged"]);
const maximumPrice = 1000000;

const validateBookInput = (body) => {
  const errors = [];
  const fields = {};

  const stringFields = [
    ["title", "Title", 160],
    ["author", "Author", 120],
    ["category", "Category", 80],
    ["description", "Description", 2000],
  ];

  for (const [key, label, maximumLength] of stringFields) {
    const value = body[key];
    if (typeof value !== "string" || !value.trim()) {
      errors.push(`${label} is required`);
    } else if (value.trim().length > maximumLength) {
      errors.push(`${label} must be ${maximumLength} characters or fewer`);
    } else {
      fields[key] = value.trim();
    }
  }

  if (!allowedConditions.has(body.condition)) {
    errors.push("Condition must be Like New, Good, or Used");
  } else {
    fields.condition = body.condition;
  }

  if (!allowedExchangeOptions.has(body.exchangeOption)) {
    errors.push("Exchange option must be Sell, Exchange, or Both");
  } else {
    fields.exchangeOption = body.exchangeOption;
  }

  const price = typeof body.price === "number" ? body.price : Number(body.price);
  if (!Number.isFinite(price) || price <= 0 || price > maximumPrice) {
    errors.push(`Price must be greater than zero and no more than ${maximumPrice}`);
  } else {
    fields.price = price;
  }

  if (Object.hasOwn(body, "owner")) {
    errors.push("Owner is assigned from your login and must not be provided");
  }
  if (Object.hasOwn(body, "status")) {
    errors.push("Book availability is managed by BookSwap and cannot be set here");
  }

  return { errors, fields };
};

const toPublicBook = (book) => {
  const result = book.toObject ? book.toObject() : { ...book };
  delete result.imagePublicId;
  return result;
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const getBooks = async (request, response) => {
  try {
    const filter = {};
    if (request.query.status) {
      if (!allowedAvailabilityStatuses.has(request.query.status)) {
        return response.status(400).json({ message: "Invalid book status" });
      }
      filter.status = request.query.status;
    } else {
      filter.status = { $in: ["Available", "Requested"] };
    }

    if (typeof request.query.search === "string" && request.query.search.trim()) {
      const pattern = new RegExp(escapeRegex(request.query.search.trim()), "i");
      filter.$or = [{ title: pattern }, { author: pattern }];
    }

    if (typeof request.query.category === "string" && request.query.category.trim() && request.query.category !== "All") {
      filter.category = request.query.category.trim();
    }

    if (typeof request.query.condition === "string" && request.query.condition.trim() && request.query.condition !== "All") {
      if (!allowedConditions.has(request.query.condition)) {
        return response.status(400).json({ message: "Invalid book condition" });
      }
      filter.condition = request.query.condition;
    }

    if (typeof request.query.exchangeOption === "string" && request.query.exchangeOption.trim() && request.query.exchangeOption !== "All") {
      if (!allowedExchangeOptions.has(request.query.exchangeOption)) {
        return response.status(400).json({ message: "Invalid exchange option" });
      }
      filter.exchangeOption = request.query.exchangeOption;
    }

    const hasMinPrice = request.query.minPrice !== undefined && request.query.minPrice !== "";
    const hasMaxPrice = request.query.maxPrice !== undefined && request.query.maxPrice !== "";
    if (hasMinPrice || hasMaxPrice) {
      const priceFilter = {};
      if (hasMinPrice) {
        const minPrice = Number(request.query.minPrice);
        if (!Number.isFinite(minPrice) || minPrice < 0) {
          return response.status(400).json({ message: "Minimum price must be a non-negative number" });
        }
        priceFilter.$gte = minPrice;
      }
      if (hasMaxPrice) {
        const maxPrice = Number(request.query.maxPrice);
        if (!Number.isFinite(maxPrice) || maxPrice < 0) {
          return response.status(400).json({ message: "Maximum price must be a non-negative number" });
        }
        priceFilter.$lte = maxPrice;
      }
      if (priceFilter.$gte !== undefined && priceFilter.$lte !== undefined && priceFilter.$gte > priceFilter.$lte) {
        return response.status(400).json({ message: "Minimum price cannot exceed maximum price" });
      }
      filter.price = priceFilter;
    }

    let sortOption = { createdAt: -1 };
    if (request.query.sort === "price_asc") {
      sortOption = { price: 1, createdAt: -1 };
    } else if (request.query.sort === "price_desc") {
      sortOption = { price: -1, createdAt: -1 };
    }

    const books = await Book.find(filter)
      .select("-imagePublicId")
      .populate("owner", "name")
      .sort(sortOption);
    return response.status(200).json({ books });
  } catch (error) {
    console.error("Book listing fetch failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to fetch book listings" });
  }
};

const getMyBooks = async (request, response) => {
  try {
    const books = await Book.find({ owner: request.user._id })
      .select("-imagePublicId")
      .sort({ createdAt: -1 });
    return response.status(200).json({ books });
  } catch (error) {
    console.error("Owner book fetch failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to fetch your book listings" });
  }
};

const getBookById = async (request, response) => {
  try {
    const book = await Book.findById(request.params.id)
      .select("-imagePublicId")
      .populate("owner", "name");
    if (!book) return response.status(404).json({ message: "Book not found" });
    return response.status(200).json({ book });
  } catch (error) {
    if (error.name === "CastError") return response.status(400).json({ message: "Invalid book ID" });
    console.error("Book detail fetch failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to fetch this book" });
  }
};

const createBook = async (request, response) => {
  const { errors, fields } = validateBookInput(request.body || {});
  if (errors.length) {
    return response.status(400).json({ message: errors[0], errors });
  }

  let uploadedImage;
  if (request.file) {
    try {
      uploadedImage = await uploadBookImage(request.file);
    } catch (error) {
      console.error("Book image upload failed:", error.code || error.name || "UNKNOWN");
      return response.status(502).json({ message: "Unable to upload the book image. Please try again." });
    }
  }

  try {
    const book = await Book.create({
      ...fields,
      image: uploadedImage?.secureUrl || "",
      imagePublicId: uploadedImage?.publicId || null,
      owner: request.user._id,
    });

    return response.status(201).json({
      message: "Book listed successfully",
      book: toPublicBook(book),
    });
  } catch (error) {
    if (uploadedImage) {
      try {
        await deleteBookImage(uploadedImage.publicId);
      } catch (cleanupError) {
        console.error("Book image cleanup failed:", cleanupError.code || cleanupError.name || "UNKNOWN");
      }
    }

    if (error.name === "ValidationError") {
      const validationErrors = Object.values(error.errors).map((item) => item.message);
      return response.status(400).json({
        message: validationErrors[0] || "Invalid book data",
        errors: validationErrors,
      });
    }

    console.error("Book creation failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to create the book listing" });
  }
};

const updateBook = async (request, response) => {
  const { errors, fields } = validateBookInput(request.body || {});
  if (errors.length) return response.status(400).json({ message: errors[0], errors });

  let book;
  try {
    book = await Book.findById(request.params.id).select("+imagePublicId");
  } catch (error) {
    if (error.name === "CastError") return response.status(400).json({ message: "Invalid book ID" });
    console.error("Book lookup for update failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to update the book listing" });
  }

  if (!book) return response.status(404).json({ message: "Book not found" });
  if (book.owner.toString() !== request.user._id.toString()) {
    return response.status(403).json({ message: "You can only update your own books" });
  }
  if (["Reserved", "Sold", "Exchanged"].includes(book.status)) {
    return response.status(409).json({ message: "Reserved or completed book listings cannot be edited" });
  }

  let uploadedImage;
  if (request.file) {
    try {
      uploadedImage = await uploadBookImage(request.file);
    } catch (error) {
      console.error("Book image upload failed:", error.code || error.name || "UNKNOWN");
      return response.status(502).json({ message: "Unable to upload the book image. Please try again." });
    }
  }

  const previousImagePublicId = book.imagePublicId;
  try {
    Object.assign(book, fields);
    if (uploadedImage) {
      book.image = uploadedImage.secureUrl;
      book.imagePublicId = uploadedImage.publicId;
    }
    await book.save();

    if (uploadedImage && previousImagePublicId) {
      try {
        await deleteBookImage(previousImagePublicId);
      } catch (error) {
        console.error("Previous book image cleanup failed:", error.code || error.name || "UNKNOWN");
      }
    }

    return response.status(200).json({ message: "Book listing updated", book: toPublicBook(book) });
  } catch (error) {
    if (uploadedImage) {
      try {
        await deleteBookImage(uploadedImage.publicId);
      } catch (cleanupError) {
        console.error("Book image cleanup failed:", cleanupError.code || cleanupError.name || "UNKNOWN");
      }
    }
    if (error.name === "CastError") return response.status(400).json({ message: "Invalid book ID" });
    if (error.name === "ValidationError") {
      const validationErrors = Object.values(error.errors).map((item) => item.message);
      return response.status(400).json({ message: validationErrors[0] || "Invalid book data", errors: validationErrors });
    }
    console.error("Book update failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to update the book listing" });
  }
};

const updateBookStatus = async (request, response) => {
  const { status } = request.body || {};
  if (!new Set(["Sold", "Exchanged"]).has(status)) {
    return response.status(400).json({ message: "Status must be Sold or Exchanged" });
  }

  try {
    const book = await Book.findById(request.params.id);
    if (!book) return response.status(404).json({ message: "Book not found" });
    if (book.owner.toString() !== request.user._id.toString()) {
      return response.status(403).json({ message: "You can only update your own books" });
    }
    if (!["Available", "Reserved"].includes(book.status)) {
      return response.status(409).json({ message: "Only available or reserved books can be completed" });
    }

    const updatedBook = await Book.findOneAndUpdate(
      { _id: book._id, owner: request.user._id, status: book.status },
      { $set: { status } },
      { returnDocument: "after", runValidators: true }
    );
    if (!updatedBook) return response.status(409).json({ message: "The book status changed; refresh and try again" });
    return response.status(200).json({ message: `Book marked ${status.toLowerCase()}`, book: toPublicBook(updatedBook) });
  } catch (error) {
    if (error.name === "CastError") return response.status(400).json({ message: "Invalid book ID" });
    console.error("Book status update failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to update book status" });
  }
};

const deleteBook = async (request, response) => {
  try {
    const book = await Book.findById(request.params.id).select("+imagePublicId");
    if (!book) return response.status(404).json({ message: "Book not found" });
    if (book.owner.toString() !== request.user._id.toString()) {
      return response.status(403).json({ message: "You can only delete your own books" });
    }
    if (book.status !== "Available") {
      return response.status(409).json({ message: "Only available book listings can be deleted" });
    }
    if (await Request.exists({ book: book._id })) {
      return response.status(409).json({ message: "Listings with request history cannot be deleted" });
    }

    await book.deleteOne();
    if (book.imagePublicId) {
      try {
        await deleteBookImage(book.imagePublicId);
      } catch (error) {
        console.error("Deleted book image cleanup failed:", error.code || error.name || "UNKNOWN");
      }
    }
    return response.status(200).json({ message: "Book listing deleted" });
  } catch (error) {
    if (error.name === "CastError") return response.status(400).json({ message: "Invalid book ID" });
    console.error("Book deletion failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to delete the book listing" });
  }
};

module.exports = { createBook, deleteBook, getBookById, getBooks, getMyBooks, updateBook, updateBookStatus };
