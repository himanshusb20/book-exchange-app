const { after, before, test } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

if (!process.env.MONGO_URI) throw new Error("MONGO_URI is required to run API tests");

const testDatabase = `bookswap_requests_test_${process.pid}`;
const testMongoUrl = new URL(process.env.MONGO_URI);
testMongoUrl.pathname = `/${testDatabase}`;
process.env.MONGO_URI = testMongoUrl.toString();
process.env.JWT_SECRET ||= "bookswap-request-test-secret-not-for-production";

const { app } = require("../server");

let server;
let baseUrl;
let ownerToken;
let buyerToken;
let secondBuyerToken;
let reservedBookId;
let cancellableBookId;
let acceptedRequestId;
let secondRequestId;
let cancellableRequestId;
let cancelledRequestId;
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
  return { status: response.status, body: await response.json() };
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

const createBook = async (token, title) => {
  const result = await send("/api/books", {
    method: "POST",
    token,
    body: {
      title,
      author: "Workflow Test Author",
      category: "Testing",
      condition: "Good",
      price: 20,
      description: "A book for the isolated request workflow tests.",
      exchangeOption: "Both",
    },
  });
  assert.equal(result.status, 201);
  return result.body.book._id;
};

before(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  ownerToken = await registerAndLogin("Request Owner", `owner-${suffix}@example.test`);
  buyerToken = await registerAndLogin("Request Buyer", `buyer-${suffix}@example.test`);
  secondBuyerToken = await registerAndLogin("Second Buyer", `second-${suffix}@example.test`);
  reservedBookId = await createBook(ownerToken, "Request Reservation Book");
  cancellableBookId = await createBook(ownerToken, "Request Cancellation Book");
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  if (mongoose.connection.readyState) {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});

test("prevents unauthenticated, self, malformed, and duplicate requests", async () => {
  const noToken = await send("/api/requests", { method: "POST", body: { bookId: reservedBookId } });
  assert.equal(noToken.status, 401);

  const selfRequest = await send("/api/requests", {
    method: "POST",
    token: ownerToken,
    body: { bookId: reservedBookId },
  });
  assert.equal(selfRequest.status, 400);

  const malformed = await send("/api/requests", {
    method: "POST",
    token: buyerToken,
    body: { bookId: "not-an-object-id" },
  });
  assert.equal(malformed.status, 400);

  const first = await send("/api/requests", {
    method: "POST",
    token: buyerToken,
    body: { bookId: reservedBookId },
  });
  assert.equal(first.status, 201);
  assert.equal(first.body.request.status, "pending");
  acceptedRequestId = first.body.request._id;

  const duplicate = await send("/api/requests", {
    method: "POST",
    token: buyerToken,
    body: { bookId: reservedBookId },
  });
  assert.equal(duplicate.status, 409);

  const second = await send("/api/requests", {
    method: "POST",
    token: secondBuyerToken,
    body: { bookId: reservedBookId },
  });
  assert.equal(second.status, 201);
  secondRequestId = second.body.request._id;
});

test("lists sent and received requests only for the authenticated user", async () => {
  const sent = await send("/api/requests/sent", { token: buyerToken });
  assert.equal(sent.status, 200);
  assert.ok(sent.body.requests.some((item) => item._id === acceptedRequestId));

  const received = await send("/api/requests/received", { token: ownerToken });
  assert.equal(received.status, 200);
  assert.ok(received.body.requests.some((item) => item._id === acceptedRequestId));
});

test("concurrent owner decisions allow only one reservation", async () => {
  const unauthorized = await send(`/api/requests/${acceptedRequestId}`, {
    method: "PATCH",
    token: buyerToken,
    body: { status: "accepted" },
  });
  assert.equal(unauthorized.status, 403);

  const decisions = await Promise.all([acceptedRequestId, secondRequestId].map((id) => send(`/api/requests/${id}`, {
    method: "PATCH",
    token: ownerToken,
    body: { status: "accepted" },
  })));
  assert.deepEqual(decisions.map((item) => item.status).sort(), [200, 409]);
  const accepted = decisions.find((item) => item.status === 200);
  assert.equal(accepted.body.request.status, "accepted");
  acceptedRequestId = accepted.body.request._id;

  const book = await send(`/api/books/${reservedBookId}`);
  assert.equal(book.body.book.status, "Reserved");
  const completedBook = await send(`/api/books/${reservedBookId}/status`, {
    method: "PATCH",
    token: ownerToken,
    body: { status: "Sold" },
  });
  assert.equal(completedBook.status, 200);
  const received = await send("/api/requests/received", { token: ownerToken });
  assert.equal(received.body.requests.filter((item) => item.book._id === reservedBookId && item.status === "accepted").length, 1);
});

test("rejecting notifies the buyer; requesters can cancel pending requests", async () => {
  const request = await send("/api/requests", {
    method: "POST",
    token: buyerToken,
    body: { bookId: cancellableBookId },
  });
  assert.equal(request.status, 201);
  cancellableRequestId = request.body.request._id;

  const rejected = await send(`/api/requests/${cancellableRequestId}`, {
    method: "PATCH",
    token: ownerToken,
    body: { status: "rejected" },
  });
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.request.status, "rejected");

  const notifications = await send("/api/notifications", { token: buyerToken });
  assert.equal(notifications.status, 200);
  assert.ok(notifications.body.notifications.some((item) => item.type === "request_rejected"));
  assert.ok(notifications.body.unreadCount > 0);

  const markRead = await send(`/api/notifications/${notifications.body.notifications[0]._id}/read`, {
    method: "PATCH",
    token: buyerToken,
  });
  assert.equal(markRead.status, 200);

  const pendingBookId = await createBook(ownerToken, "Request Cancellation Only Book");
  const pending = await send("/api/requests", {
    method: "POST",
    token: buyerToken,
    body: { bookId: pendingBookId },
  });
  const cancellation = await send(`/api/requests/${pending.body.request._id}`, {
    method: "DELETE",
    token: buyerToken,
  });
  assert.equal(cancellation.status, 200);
  assert.equal(cancellation.body.request.status, "cancelled");
  cancelledRequestId = pending.body.request._id;

  const bookAfterCancel = await send(`/api/books/${pendingBookId}`);
  assert.equal(bookAfterCancel.body.book.status, "Available");

  const deleteAfterHistory = await send(`/api/books/${pendingBookId}`, {
    method: "DELETE",
    token: ownerToken,
  });
  assert.equal(deleteAfterHistory.status, 409);
});

test("transaction history is authenticated, scoped to the user, and includes request outcomes", async () => {
  const unauthenticated = await send("/api/requests/transactions");
  assert.equal(unauthenticated.status, 401);

  const pendingBookId = await createBook(ownerToken, "Transaction Pending Book");
  const pending = await send("/api/requests", {
    method: "POST",
    token: secondBuyerToken,
    body: { bookId: pendingBookId },
  });
  assert.equal(pending.status, 201);

  const buyerHistory = await send("/api/requests/transactions", { token: buyerToken });
  assert.equal(buyerHistory.status, 200);
  const ownerHistory = await send("/api/requests/transactions", { token: ownerToken });
  assert.equal(ownerHistory.status, 200);
  const completed = ownerHistory.body.transactions.find((item) => item.id === acceptedRequestId);
  assert.ok(completed);
  assert.equal(completed.status, "completed");
  assert.equal(completed.transactionType, "Sale or exchange");
  assert.equal(completed.book.title, "Request Reservation Book");
  assert.ok(["Request Buyer", "Second Buyer"].includes(completed.requester.name));
  assert.equal(completed.owner.name, "Request Owner");
  assert.equal(completed.role, "owner");

  const ownerTransactions = ownerHistory.body.transactions;
  assert.ok(ownerTransactions.some((item) => item.id === acceptedRequestId && item.role === "owner"));
  assert.ok(ownerTransactions.some((item) => item.id === secondRequestId && item.status === "rejected"));
  assert.ok(ownerTransactions.some((item) => item.id === cancelledRequestId && item.status === "cancelled"));
  assert.ok(ownerTransactions.some((item) => item.id === pending.body.request._id && item.status === "pending"));

  const buyerIds = buyerHistory.body.transactions.map((item) => item.id);
  const secondBuyerHistory = await send("/api/requests/transactions", { token: secondBuyerToken });
  assert.equal(secondBuyerHistory.status, 200);
  assert.ok(secondBuyerHistory.body.transactions.every((item) => item.requester.name === "Second Buyer" || item.owner.name === "Second Buyer"));
  assert.ok(buyerIds.every((id) => !secondBuyerHistory.body.transactions.some((item) => item.id === id)));

  assert.ok(buyerHistory.body.transactions.every((item) => item.requester.name === "Request Buyer" || item.owner.name === "Request Buyer"));
  assert.ok(!buyerIds.includes(pending.body.request._id));
});