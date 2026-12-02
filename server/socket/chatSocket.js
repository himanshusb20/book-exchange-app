const { Server } = require("socket.io");
const { verifyAuthToken } = require("../middleware/authMiddleware");
const {
  formatConversation,
  getAuthorizedConversation,
  isValidObjectId,
  markConversationRead,
  persistMessage,
} = require("../utils/chatService");

const getTrustedOrigins = () => {
  const configured = process.env.CLIENT_URL || "http://localhost:5173";
  const origins = configured
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  return origins.length === 1 ? origins[0] : origins;
};

const conversationRoom = (conversationId) => `conversation:${conversationId}`;
const userRoom = (userId) => `user:${userId}`;

const emitMessageEvents = (io, { message, conversation }) => {
  const convId = conversation._id.toString();
  io.to(conversationRoom(convId)).emit("chat:new_message", { message });

  for (const participant of conversation.participants || []) {
    const participantId = (participant._id || participant).toString();
    io.to(userRoom(participantId)).emit("chat:conversation_updated", {
      conversation: formatConversation(conversation, participantId),
      lastMessage: message,
    });
  }
};

const initChatSocket = (httpServer) => {
  const io = new Server(httpServer, {
    cors: {
      origin: getTrustedOrigins(),
      methods: ["GET", "POST", "PATCH"],
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    const rawToken =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization ||
      "";

    const result = await verifyAuthToken(rawToken, "_id name profilePhotoUrl");
    if (!result.user) {
      return next(new Error(result.message || "Authentication failed"));
    }

    socket.user = {
      _id: result.user._id,
      id: result.user._id.toString(),
      name: result.user.name,
      profilePhotoUrl: result.user.profilePhotoUrl || "",
    };
    return next();
  });

  io.on("connection", (socket) => {
    if (!socket.user?.id) {
      socket.disconnect(true);
      return;
    }

    socket.join(userRoom(socket.user.id));

    socket.on("chat:join_conversation", async (payload = {}, ack) => {
      try {
        const conversationId = payload?.conversationId;
        const access = await getAuthorizedConversation(conversationId, socket.user._id);
        if (access.error) {
          ack?.({ ok: false, message: access.error, status: access.status });
          return;
        }

        await socket.join(conversationRoom(conversationId));
        ack?.({ ok: true, conversationId });
      } catch (error) {
        console.error("Socket join conversation failed:", error.code || error.name || "UNKNOWN");
        ack?.({ ok: false, message: "Unable to join conversation" });
      }
    });

    socket.on("chat:leave_conversation", async (payload = {}, ack) => {
      try {
        const conversationId = payload?.conversationId;
        if (!isValidObjectId(conversationId)) {
          ack?.({ ok: false, message: "A valid conversation ID is required" });
          return;
        }
        await socket.leave(conversationRoom(conversationId));
        ack?.({ ok: true, conversationId });
      } catch (error) {
        console.error("Socket leave conversation failed:", error.code || error.name || "UNKNOWN");
        ack?.({ ok: false, message: "Unable to leave conversation" });
      }
    });

    socket.on("chat:send_message", async (payload = {}, ack) => {
      try {
        const conversationId = payload?.conversationId;
        const result = await persistMessage({
          conversationId,
          senderId: socket.user._id,
          rawContent: payload?.content,
        });

        if (result.error) {
          ack?.({ ok: false, message: result.error, status: result.status });
          return;
        }

        emitMessageEvents(io, result);
        ack?.({ ok: true, message: result.message });
      } catch (error) {
        console.error("Socket send message failed:", error.code || error.name || "UNKNOWN");
        ack?.({ ok: false, message: "Unable to send message" });
      }
    });

    socket.on("chat:typing", async (payload = {}) => {
      try {
        const conversationId = payload?.conversationId;
        if (!isValidObjectId(conversationId)) return;

        const room = conversationRoom(conversationId);
        if (!socket.rooms.has(room)) {
          const access = await getAuthorizedConversation(conversationId, socket.user._id);
          if (access.error) return;
        }

        socket.to(room).emit("chat:user_typing", {
          conversationId,
          userId: socket.user.id,
          name: socket.user.name,
          isTyping: Boolean(payload?.isTyping),
        });
      } catch (error) {
        console.error("Socket typing event failed:", error.code || error.name || "UNKNOWN");
      }
    });

    socket.on("chat:mark_read", async (payload = {}, ack) => {
      try {
        const conversationId = payload?.conversationId;
        const result = await markConversationRead({
          conversationId,
          userId: socket.user._id,
        });

        if (result.error) {
          ack?.({ ok: false, message: result.error, status: result.status });
          return;
        }

        if (result.modifiedCount > 0) {
          io.to(conversationRoom(conversationId)).emit("chat:messages_read", {
            conversationId,
            readByUserId: socket.user.id,
          });
        }

        ack?.({ ok: true, modifiedCount: result.modifiedCount });
      } catch (error) {
        console.error("Socket mark read failed:", error.code || error.name || "UNKNOWN");
        ack?.({ ok: false, message: "Unable to mark messages as read" });
      }
    });
  });

  return io;
};

module.exports = {
  emitMessageEvents,
  getTrustedOrigins,
  initChatSocket,
};
