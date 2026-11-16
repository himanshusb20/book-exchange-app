const mongoose = require("mongoose");

const bookSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "Title is required"],
      trim: true,
      maxlength: [160, "Title must be 160 characters or fewer"],
    },
    author: {
      type: String,
      required: [true, "Author is required"],
      trim: true,
      maxlength: [120, "Author must be 120 characters or fewer"],
    },
    category: {
      type: String,
      required: [true, "Category is required"],
      trim: true,
      maxlength: [80, "Category must be 80 characters or fewer"],
    },
    condition: {
      type: String,
      required: [true, "Condition is required"],
      enum: ["Like New", "Good", "Used"],
    },
    price: {
      type: Number,
      required: [true, "Price is required"],
      min: [0.01, "Price must be greater than zero"],
      max: [1000000, "Price cannot exceed 1,000,000"],
    },
    description: {
      type: String,
      required: [true, "Description is required"],
      trim: true,
      maxlength: [2000, "Description must be 2,000 characters or fewer"],
    },
    exchangeOption: {
      type: String,
      required: [true, "Exchange option is required"],
      enum: ["Sell", "Exchange", "Both"],
    },
    status: {
      type: String,
      enum: ["Available", "Requested", "Reserved", "Sold", "Exchanged"],
      default: "Available",
      index: true,
    },
    image: {
      type: String,
      default: "",
      trim: true,
    },
    imagePublicId: {
      type: String,
      default: null,
      select: false,
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Book owner is required"],
      index: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Book", bookSchema);
