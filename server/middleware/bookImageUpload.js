const multer = require("multer");

const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
  },
});

const parseBookImage = (request, response, next) => {
  upload.single("image")(request, response, (error) => {
    if (!error) {
      return next();
    }

    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      return response.status(413).json({ message: "Book image must be 5 MB or smaller" });
    }

    return response.status(400).json({ message: "Unable to read the uploaded book image" });
  });
};

const verifyBookImage = async (request, response, next) => {
  if (!request.file) {
    return next();
  }

  try {
    const { fileTypeFromBuffer } = await import("file-type");
    const detectedType = await fileTypeFromBuffer(request.file.buffer);

    if (!detectedType || !allowedImageTypes.has(detectedType.mime)) {
      return response.status(400).json({ message: "Upload a valid JPEG, PNG, or WebP book image" });
    }

    request.file.detectedMime = detectedType.mime;
    return next();
  } catch (error) {
    console.error("Book image validation failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to validate the uploaded book image" });
  }
};

module.exports = { parseBookImage, verifyBookImage };
