const { after, before, test } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

if (!process.env.MONGO_URI) throw new Error("MONGO_URI is required to run API tests");

const testDatabase = `bookswap_test_${process.pid}`;
const testMongoUrl = new URL(process.env.MONGO_URI);
testMongoUrl.pathname = `/${testDatabase}`;
process.env.MONGO_URI = testMongoUrl.toString();
process.env.JWT_SECRET ||= "bookswap-test-secret-not-for-production";

const { app } = require("../server");

let server;
let baseUrl;
let ownerToken;
let otherUserToken;
let availableBookId;
let completedBookId;
const suffix = `${Date.now()}-${process.pid}`;
const password = "TestPass123!";

const send = async (route, { method = "GET", token, body } = {}) => {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const responseBody = await response.json();
  return { status: response.status, body: responseBody };
};

const registerAndLogin = async (name, email) => {
  const registration = await send("/api/auth/register", {
    method: "POST",
    body: { name, email, password },
  });
  assert.equal(registration.status, 201);
  const login = await send("/api/auth/login", {
    method: "POST",
    body: { email, password },
  });
  assert.equal(login.status, 200);
  return login.body.token;
};

const validBook = (title) => ({
  title,
  author: "API Test Author",
  category: "Testing",
  condition: "Good",
  price: 12.5,
  description: "A book listing created by the isolated API test suite.",
  exchangeOption: "Both",
});

before(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  ownerToken = await registerAndLogin("Test Owner", `owner-${suffix}@example.test`);
  otherUserToken = await registerAndLogin("Other User", `other-${suffix}@example.test`);
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  if (mongoose.connection.readyState) {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});

test("registration and login continue to work", async () => {
  assert.ok(ownerToken);
  assert.ok(otherUserToken);
});

test("book creation requires authentication and assigns the owner", async () => {
  const unauthorized = await send("/api/books", { method: "POST", body: validBook("Unauthorized") });
  assert.equal(unauthorized.status, 401);

  const created = await send("/api/books", {
    method: "POST",
    token: ownerToken,
    body: validBook("Available API Book"),
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.book.status, "Available");
  assert.equal(created.body.book.owner.toString(), (await mongoose.connection.collection("users").findOne({ email: `owner-${suffix}@example.test` }))._id.toString());
  assert.equal(Object.hasOwn(created.body.book, "imagePublicId"), false);
  availableBookId = created.body.book._id;
});

test("public list and detail APIs expose books without private image metadata", async () => {
  const listing = await send("/api/books");
  assert.equal(listing.status, 200);
  assert.ok(listing.body.books.some((book) => book._id === availableBookId));

  const detail = await send(`/api/books/${availableBookId}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.book.title, "Available API Book");
  assert.equal(Object.hasOwn(detail.body.book, "imagePublicId"), false);
});

test("my-books is protected and only returns the signed-in owner's listings", async () => {
  const unauthorized = await send("/api/books/mine");
  assert.equal(unauthorized.status, 401);

  const mine = await send("/api/books/mine", { token: ownerToken });
  assert.equal(mine.status, 200);
  assert.ok(mine.body.books.some((book) => book._id === availableBookId));

  const otherUserBooks = await send("/api/books/mine", { token: otherUserToken });
  assert.equal(otherUserBooks.status, 200);
  assert.equal(otherUserBooks.body.books.some((book) => book._id === availableBookId), false);
});

test("owners can update their own listing but other users cannot", async () => {
  const otherUserUpdate = await send(`/api/books/${availableBookId}`, {
    method: "PUT",
    token: otherUserToken,
    body: validBook("Stolen Update"),
  });
  assert.equal(otherUserUpdate.status, 403);

  const imageForm = new FormData();
  Object.entries(validBook("Unauthorized Image Update")).forEach(([key, value]) => imageForm.append(key, String(value)));
  imageForm.append(
    "image",
    new Blob([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lB8AAAAASUVORK5CYII=", "base64")], { type: "image/png" }),
    "cover.png"
  );
  const cloudinaryKeys = ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"];
  const savedCloudinaryConfig = Object.fromEntries(cloudinaryKeys.map((key) => [key, process.env[key]]));
  cloudinaryKeys.forEach((key) => delete process.env[key]);
  let unauthorizedImageUpdate;
  try {
    const response = await fetch(`${baseUrl}/api/books/${availableBookId}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${otherUserToken}` },
      body: imageForm,
    });
    unauthorizedImageUpdate = { status: response.status, body: await response.json() };
  } finally {
    cloudinaryKeys.forEach((key) => {
      if (savedCloudinaryConfig[key] === undefined) delete process.env[key];
      else process.env[key] = savedCloudinaryConfig[key];
    });
  }
  assert.equal(unauthorizedImageUpdate.status, 403);

  const ownerUpdate = await send(`/api/books/${availableBookId}`, {
    method: "PUT",
    token: ownerToken,
    body: validBook("Updated API Book"),
  });
  assert.equal(ownerUpdate.status, 200);
  assert.equal(ownerUpdate.body.book.title, "Updated API Book");
});

test("owners can complete a listing, but clients cannot set workflow statuses directly", async () => {
  const invalidStatus = await send(`/api/books/${availableBookId}/status`, {
    method: "PATCH",
    token: ownerToken,
    body: { status: "Requested" },
  });
  assert.equal(invalidStatus.status, 400);

  const completed = await send(`/api/books/${availableBookId}/status`, {
    method: "PATCH",
    token: ownerToken,
    body: { status: "Sold" },
  });
  assert.equal(completed.status, 200);
  assert.equal(completed.body.book.status, "Sold");
  completedBookId = availableBookId;
});

test("only one concurrent completion can transition an available book", async () => {
  const created = await send("/api/books", {
    method: "POST",
    token: ownerToken,
    body: validBook("Concurrent Status API Book"),
  });
  assert.equal(created.status, 201);

  const results = await Promise.all(["Sold", "Exchanged"].map((status) => send(`/api/books/${created.body.book._id}/status`, {
    method: "PATCH",
    token: ownerToken,
    body: { status },
  })));
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);

  const finalBook = await send(`/api/books/${created.body.book._id}`);
  assert.ok(["Sold", "Exchanged"].includes(finalBook.body.book.status));
});

test("owners can delete available listings but cannot delete completed listings", async () => {
  const completedDelete = await send(`/api/books/${completedBookId}`, {
    method: "DELETE",
    token: ownerToken,
  });
  assert.equal(completedDelete.status, 409);

  const available = await send("/api/books", {
    method: "POST",
    token: ownerToken,
    body: validBook("Delete Me API Book"),
  });
  assert.equal(available.status, 201);
  const otherDelete = await send(`/api/books/${available.body.book._id}`, {
    method: "DELETE",
    token: otherUserToken,
  });
  assert.equal(otherDelete.status, 403);

  const ownerDelete = await send(`/api/books/${available.body.book._id}`, {
    method: "DELETE",
    token: ownerToken,
  });
  assert.equal(ownerDelete.status, 200);
});