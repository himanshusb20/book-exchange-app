const Book = require("../models/Book");
const { deleteBookImage, uploadBookImage } = require("../utils/bookImageService");

const allowedConditions = new Set(["Like New", "Good", "Used"]);
const allowedExchangeOptions = new Set(["Sell", "Exchange", "Both"]);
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

  return { errors, fields };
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

    const safeBook = book.toObject();
    delete safeBook.imagePublicId;
    return response.status(201).json({
      message: "Book listed successfully",
      book: safeBook,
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

module.exports = { createBook };
