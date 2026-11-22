const { randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");

const uploadDirectory = path.resolve(__dirname, "..", "uploads");
const imageExtensions = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

const uploadImage = async (file, folder) => {
  const extension = imageExtensions.get(file.detectedMime);
  if (!extension) {
    throw new Error("Unsupported image format");
  }

  const filename = `${randomUUID()}.${extension}`;
  const folderPath = path.join(uploadDirectory, folder);
  await fs.mkdir(folderPath, { recursive: true });
  await fs.writeFile(path.join(folderPath, filename), file.buffer, { flag: "wx" });

  return {
    secureUrl: `/uploads/${folder}/${filename}`,
    publicId: `local:${folder}/${filename}`,
  };
};

const uploadBookImage = (file) => uploadImage(file, "books");
const uploadProfilePhoto = (file) => uploadImage(file, "profiles");

const deleteBookImage = async (publicId) => {
  const match = /^local:(books|profiles)\/([a-f\d-]+\.(?:jpg|jpeg|png|webp))$/i.exec(publicId || "");
  if (!match) return;

  const imagePath = path.resolve(uploadDirectory, match[1], match[2]);
  const relativePath = path.relative(uploadDirectory, imagePath);
  if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    throw new Error("Invalid local image reference");
  }

  try {
    await fs.unlink(imagePath);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
};

const deleteProfilePhoto = deleteBookImage;

module.exports = {
  deleteBookImage,
  deleteProfilePhoto,
  uploadBookImage,
  uploadProfilePhoto,
  uploadDirectory,
};
