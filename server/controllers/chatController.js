const Conversation = require("../models/Conversation");
const Message = require("../models/Message");
const { emitMessageEvents } = require("../socket/chatSocket");
const {
  createOrGetConversation,
  formatConversation,
  formatMessage,
  getAuthorizedConversation,
  isValidObjectId,
  markConversationRead,
  persistMessage,
  populateConversationQuery,
} = require("../utils/chatService");

const openConversation = async (request, response) => {
  try {
    const { requestId, bookId } = request.body || {};
    const result = await createOrGetConversation({
      userId: request.user._id,
      requestId,
      bookId,
    });

    if (result.error) {
      return response.status(result.status).json({ message: result.error });
    }

    const unreadCount = await Message.countDocuments({
      conversation: result.conversation._id,
      sender: { $ne: request.user._id },
      readBy: { $ne: request.user._id },
    });

    return response.status(result.created ? 201 : 200).json({
      conversation: formatConversation(result.conversation, request.user._id, unreadCount),
    });
  } catch (error) {
    console.error("Open conversation failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to open this conversation" });
  }
};

const getConversations = async (request, response) => {
  try {
    const userId = request.user._id;
    const conversations = await populateConversationQuery(
      Conversation.find({ participants: userId }).sort({ lastMessageAt: -1, updatedAt: -1 })
    );

    const conversationIds = conversations.map((conv) => conv._id);
    const unreadAggregation = conversationIds.length
      ? await Message.aggregate([
          {
            $match: {
              conversation: { $in: conversationIds },
              sender: { $ne: userId },
              readBy: { $ne: userId },
            },
          },
          { $group: { _id: "$conversation", count: { $sum: 1 } } },
        ])
      : [];

    const unreadMap = new Map(unreadAggregation.map((item) => [item._id.toString(), item.count]));

    return response.status(200).json({
      conversations: conversations.map((conv) =>
        formatConversation(conv, userId, unreadMap.get(conv._id.toString()) || 0)
      ),
    });
  } catch (error) {
    console.error("Fetch conversations failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to fetch conversations" });
  }
};

const getMessages = async (request, response) => {
  try {
    const { conversationId } = request.params;
    const access = await getAuthorizedConversation(conversationId, request.user._id);
    if (access.error) {
      return response.status(access.status).json({ message: access.error });
    }

    const parsedLimit = Number(request.query.limit);
    const limit = Number.isInteger(parsedLimit) && parsedLimit >= 1 ? Math.min(parsedLimit, 50) : 30;
    const parsedPage = Number(request.query.page);
    const page = Number.isInteger(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

    const filter = { conversation: access.conversation._id };
    const before = typeof request.query.before === "string" ? request.query.before.trim() : "";

    if (before) {
      if (isValidObjectId(before)) {
        const cursorMessage = await Message.findOne({
          _id: before,
          conversation: access.conversation._id,
        }).select("_id createdAt");
        if (!cursorMessage) {
          return response.status(400).json({ message: "Invalid pagination cursor" });
        }
        filter.$or = [
          { createdAt: { $lt: cursorMessage.createdAt } },
          { createdAt: cursorMessage.createdAt, _id: { $lt: cursorMessage._id } },
        ];
      } else {
        const cursorDate = new Date(before);
        if (Number.isNaN(cursorDate.getTime())) {
          return response.status(400).json({ message: "Invalid pagination cursor" });
        }
        filter.createdAt = { $lt: cursorDate };
      }
    }

    const skip = before ? 0 : (page - 1) * limit;
    const docs = await Message.find(filter)
      .populate("sender", "name profilePhotoUrl")
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit + 1);

    const hasMore = docs.length > limit;
    const sliced = hasMore ? docs.slice(0, limit) : docs;
    const messages = sliced.reverse().map(formatMessage);

    return response.status(200).json({
      messages,
      hasMore,
      nextCursor: hasMore && messages.length ? messages[0].id : null,
    });
  } catch (error) {
    console.error("Fetch messages failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to load messages" });
  }
};

const sendMessage = async (request, response) => {
  try {
    const { conversationId } = request.params;
    const result = await persistMessage({
      conversationId,
      senderId: request.user._id,
      rawContent: request.body?.content,
    });

    if (result.error) {
      return response.status(result.status).json({ message: result.error });
    }

    const io = request.app.get("io");
    if (io) {
      emitMessageEvents(io, result);
    }

    return response.status(201).json({ message: result.message });
  } catch (error) {
    console.error("Send message failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to send message" });
  }
};

const markRead = async (request, response) => {
  try {
    const { conversationId } = request.params;
    const result = await markConversationRead({
      conversationId,
      userId: request.user._id,
    });

    if (result.error) {
      return response.status(result.status).json({ message: result.error });
    }

    const io = request.app.get("io");
    if (io && result.modifiedCount > 0) {
      io.to(`conversation:${conversationId}`).emit("chat:messages_read", {
        conversationId,
        readByUserId: request.user._id.toString(),
      });
    }

    return response.status(200).json({ modifiedCount: result.modifiedCount });
  } catch (error) {
    console.error("Mark messages read failed:", error.code || error.name || "UNKNOWN");
    return response.status(500).json({ message: "Unable to update read status" });
  }
};

module.exports = {
  getConversations,
  getMessages,
  markRead,
  openConversation,
  sendMessage,
};
