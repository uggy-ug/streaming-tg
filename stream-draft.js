/**
 * Approach 1: sendMessageDraft
 *
 * Uses the Bot API 9.3 sendMessageDraft method to show a live typing
 * preview in the chat input area. Only works in PRIVATE chat topics.
 *
 * UX: text appears as a "typing preview" — no message bubble until final send.
 */

import "dotenv/config";
import express from "express";
import OpenAI from "openai";

const BOT_TOKEN = process.env.BOT_TOKEN;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const PORT = process.env.PORT || 3000;
const API = `https://api.telegram.org/bot${BOT_TOKEN}`;

if (!BOT_TOKEN) { console.error("BOT_TOKEN required"); process.exit(1); }
if (!OPENAI_API_KEY) { console.error("OPENAI_API_KEY required"); process.exit(1); }

const openai = new OpenAI({ apiKey: OPENAI_API_KEY });
const app = express();
app.use(express.json());

// ── Helpers ─────────────────────────────────────────────
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TG_MAX = 4096;

async function tg(method, body) {
  const res = await fetch(`${API}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!data.ok) {
    if (data.error_code === 429 && data.parameters?.retry_after) {
      console.log(`TG ${method}: rate-limited ${data.parameters.retry_after}s`);
      await sleep(data.parameters.retry_after * 1000);
      return tg(method, body);
    }
    console.error(`TG ${method}:`, data.description);
  }
  return data;
}

function splitText(text, max) {
  const parts = [];
  while (text.length > 0) {
    if (text.length <= max) { parts.push(text); break; }
    let i = text.lastIndexOf("\n", max);
    if (i < max / 2) i = max;
    parts.push(text.slice(0, i));
    text = text.slice(i).trimStart();
  }
  return parts;
}

// ── Streaming via sendMessageDraft ──────────────────────
async function streamWithDraft(chatId, threadId, userMessage) {
  const draftId = Date.now();
  let text = "";
  let lastSent = 0;
  const THROTTLE = 1000;

  console.log(`[draft] streaming to chat=${chatId} thread=${threadId}`);

  const stream = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [
      { role: "system", content: "You are a helpful assistant." },
      { role: "user", content: userMessage },
    ],
    stream: true,
  });

  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta?.content;
    if (!delta) continue;
    text += delta;

    if (text.length > TG_MAX - 100) continue;

    const now = Date.now();
    if (now - lastSent < THROTTLE) continue;
    lastSent = now;

    await tg("sendMessageDraft", {
      chat_id: chatId,
      message_thread_id: threadId,
      draft_id: draftId,
      text,
    });
  }

  // Final draft
  await tg("sendMessageDraft", {
    chat_id: chatId,
    message_thread_id: threadId,
    draft_id: draftId,
    text: text.slice(0, TG_MAX),
  });

  await sleep(200);

  // Permanent message(s)
  for (const part of splitText(text, TG_MAX)) {
    await tg("sendMessage", {
      chat_id: chatId,
      message_thread_id: threadId,
      text: part,
    });
  }

  console.log(`[draft] done (${text.length} chars)`);
}

// ── Webhook ─────────────────────────────────────────────
app.post("/webhook", (req, res) => {
  res.sendStatus(200);
  const msg = req.body?.message;
  if (!msg?.text || msg.text.startsWith("/")) return;

  const chatId = msg.chat.id;
  const threadId = msg.message_thread_id;
  const isPrivate = msg.chat.type === "private";

  console.log(`[webhook] ${msg.from?.username}: "${msg.text}"`);

  if (isPrivate && threadId) {
    streamWithDraft(chatId, threadId, msg.text).catch(console.error);
  } else if (isPrivate) {
    tg("sendMessage", { chat_id: chatId, text: "Send your message inside a topic to see streaming." });
  }
});

app.get("/", (_req, res) => res.send("ok — sendMessageDraft mode"));
app.listen(PORT, () => console.log(`[draft] server on :${PORT}`));
