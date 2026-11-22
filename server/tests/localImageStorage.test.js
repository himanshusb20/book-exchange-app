const { after, before, test } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

if (!process.env.MONGO_URI) throw new Error("MONGO_URI is required to run API tests");

const testDatabase = `bookswap_local_images_${process.pid}_${Date.now()}`;
const testMongoUrl = new URL(process.env.MONGO_URI);
testMongoUrl.pathname = `/${testDatabase}`;
process.env.MONGO_URI = testMongoUrl.toString();
process.env.JWT_SECRET ||= "bookswap-local-image-test-secret";

const { app } = require("../server");
const User = require("../models/User");
const Book = require("../models/Book");
const { deleteBookImage, deleteProfilePhoto } = require("../utils/bookImageService");

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGNUyfNmYGBgYgADAApfAOElxOb8AAAAAElFTkSuQmCC",
  "base64"
);
const email = `local-image-${process.pid}-${Date.now()}@example.test`;
let server;
let baseUrl;
let user;
let token;
let bookId;

const uploadImage = async (route, { fields = {}, image = png, mime = "image/png", filename = "test.png" } = {}) => {
  const form = new FormData();
  Object.entries(fields).forEach(([key, value]) => form.append(key, value));
  form.append("image", new Blob([image], { type: mime }), filename);
  const response = await fetch(`${baseUrl}${route}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  return { response, body: await response.json() };
};

before(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  user = await User.create({ name: "Local Image Test", email, password: "TestPass123!" });
  token = require("jsonwebtoken").sign({ id: user._id.toString() }, process.env.JWT_SECRET, { expiresIn: "5m" });
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));

  if (user && mongoose.connection.readyState) {
    const savedUser = await User.findById(user._id).select("+profilePhotoPublicId");
    if (savedUser?.profilePhotoPublicId) await deleteProfilePhoto(savedUser.profilePhotoPublicId);

    const books = await Book.find({ owner: user._id }).select("+imagePublicId");
    for (const book of books) {
      if (book.imagePublicId) await deleteBookImage(book.imagePublicId);
    }

    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});

test("profile photo uploads to local storage, persists, serves, replaces, and removes", async () => {
  const firstUpload = await uploadImage("/api/auth/profile/photo");
  assert.equal(firstUpload.response.status, 200);
  assert.match(firstUpload.body.profilePhotoUrl, /^\/uploads\/profiles\/[a-f\d-]+\.png$/i);

  const firstImage = await fetch(new URL(firstUpload.body.profilePhotoUrl, baseUrl));
  assert.equal(firstImage.status, 200);
  assert.match(firstImage.headers.get("content-type"), /^image\/png/);
  assert.deepEqual(Buffer.from(await firstImage.arrayBuffer()), png);

  const savedUser = await User.findById(user._id).select("+profilePhotoPublicId");
  assert.equal(savedUser.profilePhotoUrl, firstUpload.body.profilePhotoUrl);
  assert.match(savedUser.profilePhotoPublicId, /^local:profiles\//);

  const profileResponse = await fetch(`${baseUrl}/api/auth/profile`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const profileBody = await profileResponse.json();
  assert.equal(profileResponse.status, 200);
  assert.equal(profileBody.profile.profilePhotoUrl, firstUpload.body.profilePhotoUrl);

  const secondUpload = await uploadImage("/api/auth/profile/photo");
  assert.equal(secondUpload.response.status, 200);
  assert.notEqual(secondUpload.body.profilePhotoUrl, firstUpload.body.profilePhotoUrl);
  assert.equal((await fetch(new URL(firstUpload.body.profilePhotoUrl, baseUrl))).status, 404);
  assert.equal((await fetch(new URL(secondUpload.body.profilePhotoUrl, baseUrl))).status, 200);

  const removal = await fetch(`${baseUrl}/api/auth/profile/photo`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(removal.status, 200);
  assert.equal((await fetch(new URL(secondUpload.body.profilePhotoUrl, baseUrl))).status, 404);
});

test("local book cover uploads are served from the Browse Books API URL", async () => {
  const result = await uploadImage("/api/books", {
    fields: {
      title: "Local Storage Book",
      author: "Test Author",
      category: "Testing",
      condition: "Good",
      price: "15",
      description: "A book used to test local image storage.",
      exchangeOption: "Sell",
    },
  });
  assert.equal(result.response.status, 201);
  bookId = result.body.book._id;
  assert.match(result.body.book.image, /^\/uploads\/books\/[a-f\d-]+\.png$/i);
  assert.equal((await fetch(new URL(result.body.book.image, baseUrl))).status, 200);

  const browseResponse = await fetch(`${baseUrl}/api/books`);
  const browseBody = await browseResponse.json();
  assert.equal(browseResponse.status, 200);
  assert.equal(browseBody.books.find((book) => book._id === bookId).image, result.body.book.image);
});

test("local image endpoints reject invalid content and files over 5 MB", async () => {
  const invalid = await uploadImage("/api/auth/profile/photo", {
    image: Buffer.from("not an image"),
    mime: "image/png",
  });
  assert.equal(invalid.response.status, 400);

  const oversized = await uploadImage("/api/auth/profile/photo", {
    image: Buffer.alloc(5 * 1024 * 1024 + 1),
    mime: "image/png",
  });
  assert.equal(oversized.response.status, 413);
});
