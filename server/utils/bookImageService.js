const { randomUUID } = require("node:crypto");
const cloudinary = require("cloudinary").v2;

const getCloudinary = () => {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error("Cloudinary configuration is incomplete");
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });

  return cloudinary;
};

const uploadBookImage = (file) => new Promise((resolve, reject) => {
  const service = getCloudinary();
  const stream = service.uploader.upload_stream(
    {
      folder: "bookswap/books",
      public_id: randomUUID(),
      resource_type: "image",
      allowed_formats: ["jpg", "jpeg", "png", "webp"],
      transformation: [{ width: 1600, height: 1600, crop: "limit" }],
    },
    (error, result) => {
      if (error) {
        return reject(error);
      }

      if (!result?.secure_url || !result?.public_id) {
        return reject(new Error("Cloudinary did not return a valid image result"));
      }

      return resolve({ secureUrl: result.secure_url, publicId: result.public_id });
    }
  );

  stream.end(file.buffer);
});

const deleteBookImage = async (publicId) => {
  const service = getCloudinary();
  const result = await service.uploader.destroy(publicId, { resource_type: "image" });
  if (result.result !== "ok" && result.result !== "not found") {
    throw new Error("Cloudinary image cleanup failed");
  }
};

module.exports = { uploadBookImage, deleteBookImage };
