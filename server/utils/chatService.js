const Conversation = require("../models/Conversation");
const Message = require("../models/Message");
const Request = require("../models/Request");

const ACTIVE_REQUEST_STATUSES = new Set(["pending", "accepted"]);
const MAX_MESSAGE_LENGTH = 2000;

const isValidObjectId = (value) => typeof value === "string" && /^[a-f\d]{24}$/i.test(value);

const validateMessageContent = (rawContent) => {
  if (typeof rawContent !== "string") {
    return { error: "Message content must be text" };
  }
  const content = rawContent.trim();
  if (!content) {
    return { error: "Message cannot be empty" };
  }
  if (content.length > MAX_MESSAGE_LENGTH) {
    return { error: `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer` };
  }
  return { content };
};

const toPublicParticipant = (participant) => {
  if (!participant) {
    return { id: null, name: "BookSwap member", profilePhotoUrl: "" };
  }
  return {
    id: (participant._id || participant).toString(),
    name: participant.name || "BookSwap member",
    profilePhotoUrl: participant.profilePhotoUrl || "",
  };
};

const formatConversation = (conversation, currentUserId, unreadCount = 0) => {
  const currentId = currentUserId.toString();
  const participants = (conversation.participants || []).map(toPublicParticipant);
  const otherParticipant = participants.find((item) => item.id && item.id !== currentId) || null;

  return {
    id: conversation._id.toString(),
    book: conversation.book
      ? {
          id: (conversation.book._id || conversation.book).toString(),
          title: conversation.book.title || "Book listing unavailable",
          author: conversation.book.author || "",
          price: conversation.book.price ?? null,
          image: conversation.book.image || "",
          status: conversation.book.status || "Available",
          exchangeOption: conversation.book.exchangeOption || "",
        }
      : null,
    request: conversation.request
      ? {
          id: (conversation.request._id || conversation.request).toString(),
          status: conversation.request.status || "pending",
        }
      : null,
    participants,
    otherParticipant,
    requesterId: conversation.requester?.toString(),
    ownerId: conversation.owner?.toString(),
    lastMessageText: conversation.lastMessageText || "",
    lastMessageSenderId: conversation.lastMessageSender ? conversation.lastMessageSender.toString() : null,
    lastMessageAt: conversation.lastMessageAt || null,
    unreadCount,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
  };
};

const formatMessage = (message) => ({
  id: message._id.toString(),
  conversationId: (message.conversation?._id || message.conversation).toString(),
  sender: toPublicParticipant(message.sender),
  content: message.content,
  readBy: (message.readBy || []).map((id) => id.toString()),
  createdAt: message.createdAt,
  updatedAt: message.updatedAt,
});

const populateConversationQuery = (query) =>
  query
    .populate("participants", "name profilePhotoUrl")
    .populate("book", "title author price image status exchangeOption")
    .populate("request", "status");

const findLatestActiveRequestForPair = async ({ bookId, requesterId, ownerId }) =>
  Request.findOne({
    book: bookId,
    requester: requesterId,
    owner: ownerId,
    status: { $in: [...ACTIVE_REQUEST_STATUSES] },
  }).sort({ createdAt: -1 });

const getAuthorizedConversation = async (conversationId, userId, { requireActiveRequest = false } = {}) => {
  if (!isValidObjectId(conversationId)) {
    return { status: 400, error: "A valid conversation ID is required" };
  }

  const conversation = await populateConversationQuery(Conversation.findById(conversationId));
  if (!conversation) {
    return { status: 404, error: "Conversation not found" };
  }

  const isParticipant = conversation.participants.some(
    (participant) => (participant._id || participant).toString() === userId.toString()
  );
  if (!isParticipant) {
    return { status: 403, error: "You do not have access to this conversation" };
  }

  if (requireActiveRequest) {
    let activeRequestStatus = conversation.request?.status;
    if (!ACTIVE_REQUEST_STATUSES.has(activeRequestStatus)) {
      const latestActive = await findLatestActiveRequestForPair({
        bookId: conversation.book?._id || conversation.book,
        requesterId: conversation.requester,
        ownerId: conversation.owner,
      });
      if (latestActive) {
        conversation.request = latestActive;
        await Conversation.updateOne({ _id: conversation._id }, { $set: { request: latestActive._id } });
        activeRequestStatus = latestActive.status;
      }
    }

    if (!ACTIVE_REQUEST_STATUSES.has(activeRequestStatus)) {
      return {
        status: 403,
        error: "Messages can only be sent while the related book request is pending or accepted",
      };
    }
  }

  return { conversation };
};

const createOrGetConversation = async ({ userId, requestId, bookId }) => {
  let targetRequest = null;

  if (requestId !== undefined && requestId !== null && requestId !== "") {
    if (!isValidObjectId(requestId)) {
      return { status: 400, error: "A valid request ID is required" };
    }
    targetRequest = await Request.findById(requestId);
    if (!targetRequest) {
      return { status: 404, error: "Book request not found" };
    }
    const isParty =
      targetRequest.requester.toString() === userId.toString() ||
      targetRequest.owner.toString() === userId.toString();
    if (!isParty) {
      return { status: 403, error: "You can only start a chat for your own book requests" };
    }
    if (!ACTIVE_REQUEST_STATUSES.has(targetRequest.status)) {
      return { status: 409, error: "Chat is only available for pending or accepted book requests" };
    }
  } else if (bookId !== undefined && bookId !== null && bookId !== "") {
    if (!isValidObjectId(bookId)) {
      return { status: 400, error: "A valid book ID is required" };
    }
    targetRequest = await Request.findOne({
      book: bookId,
      $or: [{ requester: userId }, { owner: userId }],
      status: { $in: [...ACTIVE_REQUEST_STATUSES] },
    }).sort({ createdAt: -1 });

    if (!targetRequest) {
      return {
        status: 403,
        error: "An active (pending or accepted) book request is required to start a chat",
      };
    }
  } else {
    return { status: 400, error: "A valid requestId or bookId is required" };
  }

  const filter = {
    book: targetRequest.book,
    requester: targetRequest.requester,
    owner: targetRequest.owner,
  };

  let conversation = await populateConversationQuery(Conversation.findOne(filter));
  if (conversation) {
    if ((conversation.request?._id || conversation.request)?.toString() !== targetRequest._id.toString()) {
      await Conversation.updateOne({ _id: conversation._id }, { $set: { request: targetRequest._id } });
      conversation = await populateConversationQuery(Conversation.findById(conversation._id));
    }
    return { conversation, created: false };
  }

  try {
    const created = await Conversation.create({
      participants: [targetRequest.requester, targetRequest.owner],
      book: targetRequest.book,
      request: targetRequest._id,
      requester: targetRequest.requester,
      owner: targetRequest.owner,
    });
    conversation = await populateConversationQuery(Conversation.findById(created._id));
    return { conversation, created: true };
  } catch (error) {
    if (error.code === 11000) {
      conversation = await populateConversationQuery(Conversation.findOne(filter));
      if (conversation) {
        return { conversation, created: false };
      }
    }
    throw error;
  }
};

const persistMessage = async ({ conversationId, senderId, rawContent }) => {
  const validated = validateMessageContent(rawContent);
  if (validated.error) {
    return { status: 400, error: validated.error };
  }

  const access = await getAuthorizedConversation(conversationId, senderId, {
    requireActiveRequest: true,
  });
  if (access.error) {
    return access;
  }

  const message = await Message.create({
    conversation: access.conversation._id,
    sender: senderId,
    content: validated.content,
    readBy: [senderId],
  });

  await Conversation.updateOne(
    { _id: access.conversation._id },
    {
      $set: {
        lastMessageText: validated.content,
        lastMessageSender: senderId,
        lastMessageAt: message.createdAt,
      },
    }
  );

  await message.populate("sender", "name profilePhotoUrl");

  const updatedConversation = await populateConversationQuery(
    Conversation.findById(access.conversation._id)
  );

  return {
    message: formatMessage(message),
    conversation: updatedConversation || access.conversation,
  };
};

const markConversationRead = async ({ conversationId, userId }) => {
  const access = await getAuthorizedConversation(conversationId, userId);
  if (access.error) {
    return access;
  }

  const result = await Message.updateMany(
    {
      conversation: access.conversation._id,
      sender: { $ne: userId },
      readBy: { $ne: userId },
    },
    { $addToSet: { readBy: userId } }
  );

  return {
    modifiedCount: result.modifiedCount || 0,
    conversation: access.conversation,
  };
};

module.exports = {
  ACTIVE_REQUEST_STATUSES,
  MAX_MESSAGE_LENGTH,
  createOrGetConversation,
  formatConversation,
  formatMessage,
  getAuthorizedConversation,
  isValidObjectId,
  markConversationRead,
  persistMessage,
  populateConversationQuery,
  validateMessageContent,
};
