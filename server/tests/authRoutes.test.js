const { after, before, test } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

if (!process.env.MONGO_URI) throw new Error("MONGO_URI is required to run API tests");

const testDatabase = `bookswap_auth_test_${process.pid}`;
const testMongoUrl = new URL(process.env.MONGO_URI);
testMongoUrl.pathname = `/${testDatabase}`;
process.env.MONGO_URI = testMongoUrl.toString();

const { app } = require("../server");
const User = require("../models/User");
const Book = require("../models/Book");
const Request = require("../models/Request");
const emailService = require("../utils/emailService");

let server;
let baseUrl;
const email = `forgot-password-${Date.now()}-${process.pid}@example.test`;
const profileEmail = `profile-${Date.now()}-${process.pid}@example.test`;
const otherProfileEmail = `other-profile-${Date.now()}-${process.pid}@example.test`;
const password = "TestPass123!";
const resetEmailMessage = "If that email belongs to an account, password reset instructions will be sent.";
let profileUserId;
let otherProfileUserId;
let profileToken;
let otherProfileToken;

const requestReset = async () => {
  const response = await fetch(`${baseUrl}/api/auth/forgot-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  return { status: response.status, body: await response.json() };
};

const request = async (route, { method = "GET", token, body } = {}) => {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
};

const login = async (userEmail) => {
  const result = await request("/api/auth/login", {
    method: "POST",
    body: { email: userEmail, password },
  });
  assert.equal(result.status, 200);
  return result.body.token;
};

before(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  await User.create({ name: "Password Reset Test", email, password });
  const profileUser = await User.create({ name: "Profile User", email: profileEmail, password });
  const otherProfileUser = await User.create({ name: "Other Profile User", email: otherProfileEmail, password });
  profileUserId = profileUser._id.toString();
  otherProfileUserId = otherProfileUser._id.toString();
  profileToken = await login(profileEmail);
  otherProfileToken = await login(otherProfileEmail);

  const profileBook = await Book.create({
    title: "Profile Test Listing",
    author: "Test Author",
    category: "Testing",
    condition: "Good",
    price: 10,
    description: "Test listing for profile activity counts.",
    exchangeOption: "Sell",
    owner: profileUser._id,
  });
  const otherBook = await Book.create({
    title: "Other Profile Test Listing",
    author: "Test Author",
    category: "Testing",
    condition: "Good",
    price: 12,
    description: "Test listing for profile activity counts.",
    exchangeOption: "Exchange",
    owner: otherProfileUser._id,
  });
  await Request.create({
    book: profileBook._id,
    requester: otherProfileUser._id,
    owner: profileUser._id,
  });
  await Request.create({
    book: otherBook._id,
    requester: profileUser._id,
    owner: otherProfileUser._id,
  });
});

after(async () => {
  emailService.sendPasswordResetEmail = originalSendPasswordResetEmail;
  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
  if (mongoose.connection.readyState) {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});

const originalSendPasswordResetEmail = emailService.sendPasswordResetEmail;

test("forgot-password responds only after the email service succeeds", async () => {
  let emailWasSent = false;
  emailService.sendPasswordResetEmail = async (recipient, token) => {
    assert.equal(recipient, email);
    assert.match(token, /^[a-f\d]{64}$/i);
    await new Promise((resolve) => setTimeout(resolve, 20));
    emailWasSent = true;
  };

  const result = await requestReset();
  assert.equal(emailWasSent, true);
  assert.equal(result.status, 200);
  assert.equal(result.body.message, resetEmailMessage);
});

test("forgot-password returns an error and removes the unusable token when email delivery fails", async () => {
  emailService.sendPasswordResetEmail = async () => {
    const error = new Error("SMTP authentication failed");
    error.code = "EAUTH";
    error.command = "AUTH PLAIN";
    error.responseCode = 535;
    throw error;
  };

  const result = await requestReset();
  assert.equal(result.status, 503);
  assert.equal(
    result.body.message,
    "Unable to send a password reset email right now. Please try again later."
  );

  const user = await User.findOne({ email }).select("+passwordResetTokenHash +passwordResetExpiresAt");
  assert.equal(user.passwordResetTokenHash, null);
  assert.equal(user.passwordResetExpiresAt, null);
});

test("profile endpoints require a valid JWT", async () => {
  assert.equal((await request("/api/auth/profile")).status, 401);
  assert.equal((await request("/api/auth/profile", {
    method: "PUT",
    body: { name: "No Token" },
  })).status, 401);
  assert.equal((await request("/api/auth/profile", { token: "invalid-token" })).status, 401);
});

test("authenticated users can fetch and update only their own profile", async () => {
  const profile = await request("/api/auth/profile", { token: profileToken });
  assert.equal(profile.status, 200);
  assert.equal(profile.body.profile.id, profileUserId);
  assert.equal(profile.body.profile.name, "Profile User");
  assert.equal(profile.body.profile.email, profileEmail);
  assert.equal(profile.body.profile.phone, "");
  assert.equal(profile.body.profile.stats.booksCount, 1);
  assert.equal(profile.body.profile.stats.sentRequestsCount, 1);
  assert.equal(profile.body.profile.stats.receivedRequestsCount, 1);
  assert.equal(Object.hasOwn(profile.body.profile, "password"), false);
  assert.equal(Object.hasOwn(profile.body.profile, "passwordResetTokenHash"), false);

  const nameUpdate = await request("/api/auth/profile", {
    method: "PUT",
    token: profileToken,
    body: { name: "Updated Profile User" },
  });
  assert.equal(nameUpdate.status, 200);
  assert.equal(nameUpdate.body.profile.name, "Updated Profile User");

  const phoneUpdate = await request("/api/auth/profile", {
    method: "PUT",
    token: profileToken,
    body: { phone: "+1 (415) 555-0100" },
  });
  assert.equal(phoneUpdate.status, 200);
  assert.equal(phoneUpdate.body.profile.phone, "+1 (415) 555-0100");

  const otherProfile = await request("/api/auth/profile", { token: otherProfileToken });
  assert.equal(otherProfile.status, 200);
  assert.equal(otherProfile.body.profile.id, otherProfileUserId);
  assert.equal(otherProfile.body.profile.name, "Other Profile User");
  assert.equal(otherProfile.body.profile.stats.booksCount, 1);
  assert.equal(otherProfile.body.profile.stats.sentRequestsCount, 1);
  assert.equal(otherProfile.body.profile.stats.receivedRequestsCount, 1);

  const attemptedIdentityChange = await request("/api/auth/profile", {
    method: "PUT",
    token: otherProfileToken,
    body: { name: "Changed Someone Else", userId: profileUserId },
  });
  assert.equal(attemptedIdentityChange.status, 400);
  const unchangedProfile = await request("/api/auth/profile", { token: profileToken });
  assert.equal(unchangedProfile.body.profile.name, "Updated Profile User");
});

test("profile update rejects invalid, empty, and sensitive fields without changing the user", async () => {
  const invalidName = await request("/api/auth/profile", {
    method: "PUT",
    token: profileToken,
    body: { name: "   " },
  });
  assert.equal(invalidName.status, 400);

  const invalidPhone = await request("/api/auth/profile", {
    method: "PUT",
    token: profileToken,
    body: { phone: "call me maybe" },
  });
  assert.equal(invalidPhone.status, 400);

  const sensitiveField = await request("/api/auth/profile", {
    method: "PUT",
    token: profileToken,
    body: { password: "ChangedPass123!" },
  });
  assert.equal(sensitiveField.status, 400);

  const emptyUpdate = await request("/api/auth/profile", {
    method: "PUT",
    token: profileToken,
    body: {},
  });
  assert.equal(emptyUpdate.status, 400);

  const profile = await request("/api/auth/profile", { token: profileToken });
  assert.equal(profile.body.profile.name, "Updated Profile User");
  assert.equal(profile.body.profile.phone, "+1 (415) 555-0100");
});
