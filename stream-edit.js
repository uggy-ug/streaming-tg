/**
 * Approach 2: sendMessage + editMessageText
 *
 * Sends an initial message then edits it repeatedly as tokens arrive.
 * Works in ALL chat types: private, groups, supergroups, channels.
 *
 * UX: a message bubble that grows in real-time. Shows "edited" label.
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

// ── Streaming via sendMessage + editMessageText ─────────
async function streamWithEdit(chatId, threadId, userMessage) {
  let text = "";
  let lastSent = 0;
  let lastText = "";
  const THROTTLE = 1000;

  console.log(`[edit] streaming to chat=${chatId} thread=${threadId}`);

  // Send initial placeholder message
  const params = { chat_id: chatId, text: "▍" };
  if (threadId) params.message_thread_id = threadId;

  const sent = await tg("sendMessage", params);
  if (!sent.ok) return;

  const messageId = sent.result.message_id;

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

    // Don't edit beyond message limit
    if (text.length > TG_MAX - 10) continue;

    const now = Date.now();
    if (now - lastSent < THROTTLE) continue;
    lastSent = now;

    // Telegram rejects edits if text hasn't changed
    const display = text + " ▍";
    if (display === lastText) continue;
    lastText = display;

    await tg("editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text: display,
    });
  }

  // Final edit with complete text (no cursor)
  const finalText = text.slice(0, TG_MAX);
  if (finalText !== lastText) {
    await tg("editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text: finalText,
    });
  }

  // If text exceeded the limit, send remaining as new message(s)
  if (text.length > TG_MAX) {
    const overflow = text.slice(TG_MAX);
    for (const part of splitText(overflow, TG_MAX)) {
      const p = { chat_id: chatId, text: part };
      if (threadId) p.message_thread_id = threadId;
      await tg("sendMessage", p);
    }
  }

  console.log(`[edit] done (${text.length} chars)`);
}

// ── Webhook ─────────────────────────────────────────────
app.post("/webhook", (req, res) => {
  res.sendStatus(200);
  const msg = req.body?.message;
  if (!msg?.text || msg.text.startsWith("/")) return;

  const chatId = msg.chat.id;
  const threadId = msg.message_thread_id;

  console.log(`[webhook] ${msg.from?.username}: "${msg.text}"`);

  // Works in any chat type
  streamWithEdit(chatId, threadId, msg.text).catch(console.error);
});

app.get("/", (_req, res) => res.send("ok — editMessageText mode"));
app.listen(PORT, () => console.log(`[edit] server on :${PORT}`));
