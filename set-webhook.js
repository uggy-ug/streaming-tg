import dotenv from "dotenv";
dotenv.config();
// Helper to set webhook URL for your bot
// Usage: WEBHOOK_URL=https://your-domain.com BOT_TOKEN=xxx node set-webhook.js
const BOT_TOKEN = process.env.BOT_TOKEN;
const WEBHOOK_URL = process.env.WEBHOOK_URL;

if (!BOT_TOKEN || !WEBHOOK_URL) {
  console.error("Both BOT_TOKEN and WEBHOOK_URL env vars are required");
  process.exit(1);
}

async function setWebhook() {
  const url = `https://api.telegram.org/bot${BOT_TOKEN}/setWebhook`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url: `${WEBHOOK_URL}/webhook`,
      allowed_updates: ["message"],
    }),
  });

  console.log(await res.json());
}

setWebhook();
