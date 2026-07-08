import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { ChatState, Message } from "./src/types";

// In-memory data store
const chats: Record<string, ChatState> = {};
const sseClients: Record<string, express.Response[]> = {};

function broadcastChatState(code: string) {
  const state = chats[code];
  const clients = sseClients[code] || [];
  if (!state) return;

  const payload = JSON.stringify(state);
  clients.forEach((res) => {
    try {
      if (!res.writableEnded) {
        res.write(`data: ${payload}\n\n`);
      }
    } catch (err) {
      console.warn("Could not write to SSE client:", err);
    }
  });
}

function generateUniqueCode(): string {
  let code = "";
  do {
    code = Math.floor(100000 + Math.random() * 900000).toString();
  } while (chats[code]);
  return code;
}

async function startServer() {
  const app = express();
  app.use(express.json());

  // API: Create a new chat room
  app.post("/api/chat/create", (req, res) => {
    const { username, avatar } = req.body;
    if (!username || typeof username !== "string" || !username.trim()) {
      return res.status(400).json({ error: "Username is required." });
    }

    const code = generateUniqueCode();
    const cleanUsername = username.trim();

    chats[code] = {
      code,
      users: [cleanUsername],
      messages: [
        {
          id: "sys-init",
          sender: "System",
          text: `SECURE NEURAL NODE ${code} ESTABLISHED.`,
          timestamp: new Date().toLocaleTimeString("uk-UA", { hour12: false }),
          isMagenta: false,
        }
      ],
      avatars: {
        [cleanUsername]: avatar || "avatar1"
      }
    };

    return res.json({ code, username: cleanUsername });
  });

  // API: Join an existing chat room
  app.post("/api/chat/join", (req, res) => {
    const { code, username, avatar } = req.body;
    if (!code || typeof code !== "string" || !code.trim() || code.length !== 6) {
      return res.status(400).json({ error: "A valid 6-digit access code is required." });
    }
    if (!username || typeof username !== "string" || !username.trim()) {
      return res.status(400).json({ error: "Username is required to join." });
    }

    const cleanCode = code.trim();
    const cleanUsername = username.trim();
    const chat = chats[cleanCode];

    if (!chat) {
      return res.status(404).json({ error: "Access code not found or invalid." });
    }

    // Check if user is already in the list
    if (chat.users.includes(cleanUsername)) {
      if (!chat.avatars) {
        chat.avatars = {};
      }
      chat.avatars[cleanUsername] = avatar || "avatar1";
      return res.json({ code: cleanCode, username: cleanUsername });
    }

    // Enforce 5 user maximum limit
    if (chat.users.length >= 5) {
      return res.status(400).json({ error: "Room limit reached. Maximum of 5 users allowed." });
    }

    if (!chat.avatars) {
      chat.avatars = {};
    }
    chat.avatars[cleanUsername] = avatar || "avatar1";

    chat.users.push(cleanUsername);
    chat.messages.push({
      id: `sys-join-${Date.now()}`,
      sender: "System",
      text: `${cleanUsername} HAS CONNECTED TO THE NODE.`,
      timestamp: new Date().toLocaleTimeString("uk-UA", { hour12: false }),
      isMagenta: chat.users.length % 2 === 0,
    });

    broadcastChatState(cleanCode);
    return res.json({ code: cleanCode, username: cleanUsername });
  });

  // API: Leave a chat room
  app.post("/api/chat/:code/leave", (req, res) => {
    const { code } = req.params;
    const { username } = req.body;

    const chat = chats[code];
    if (chat && username) {
      const cleanUsername = username.trim();
      chat.users = chat.users.filter((u) => u !== cleanUsername);
      chat.messages.push({
        id: `sys-leave-${Date.now()}`,
        sender: "System",
        text: `${cleanUsername} DISCONNECTED.`,
        timestamp: new Date().toLocaleTimeString("uk-UA", { hour12: false }),
        isMagenta: false,
      });
      broadcastChatState(code);
    }
    return res.json({ status: "ok" });
  });

  // API: Post a message to a chat room
  app.post("/api/chat/:code/message", (req, res) => {
    const { code } = req.params;
    const { sender, text } = req.body;

    const chat = chats[code];
    if (!chat) {
      return res.status(404).json({ error: "Chat not found." });
    }

    if (!sender || typeof sender !== "string" || !sender.trim()) {
      return res.status(400).json({ error: "Sender is required." });
    }
    if (!text || typeof text !== "string" || !text.trim()) {
      return res.status(400).json({ error: "Message content is required." });
    }

    const cleanSender = sender.trim();
    const cleanText = text.trim();

    // Toggle color based on user index to recreate the stylish pink & cyan look of screenshots
    const userIndex = chat.users.indexOf(cleanSender);
    const isMagenta = userIndex !== -1 ? userIndex % 2 === 1 : false;

    const newMessage: Message = {
      id: `msg-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      sender: cleanSender,
      text: cleanText,
      timestamp: new Date().toLocaleTimeString("uk-UA", { hour12: false }),
      isMagenta,
    };

    chat.messages.push(newMessage);
    broadcastChatState(code);

    return res.json({ status: "ok", message: newMessage });
  });

  // SSE Real-Time Sync endpoint
  app.get("/api/chat/:code/stream", (req, res) => {
    const { code } = req.params;

    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    });

    res.write("retry: 3000\n\n");
    res.write(": ok\n\n");

    // Initialize list for this code if missing
    if (!sseClients[code]) {
      sseClients[code] = [];
    }

    // Push initial state if chat exists
    const chat = chats[code];
    if (chat) {
      res.write(`data: ${JSON.stringify(chat)}\n\n`);
    } else {
      res.write(`data: ${JSON.stringify({ error: "Chat not found." })}\n\n`);
    }

    sseClients[code].push(res);

    // Setup an individual client heartbeat to keep the TCP link open
    const heartbeatTimer = setInterval(() => {
      try {
        res.write(": keepalive\n\n");
      } catch (err) {
        // Safe fail
      }
    }, 15000);

    req.on("close", () => {
      clearInterval(heartbeatTimer);
      sseClients[code] = sseClients[code].filter((client) => client !== res);
      if (sseClients[code].length === 0) {
        delete sseClients[code];
      }
    });
  });

  // Serve static UI using Vite in dev, Express.static in prod
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const PORT = 3000;
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT} with environment ${process.env.NODE_ENV || "development"}`);
  });
}

startServer();
