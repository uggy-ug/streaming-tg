# Telegram Streaming Bot — Two Approaches

A minimal demo comparing two methods for streaming LLM responses in Telegram.

## Approaches Compared

| | `sendMessageDraft` | `sendMessage` + `editMessageText` |
|---|---|---|
| **What the user sees** | Text appears in the input area as a "typing preview" — no message bubble until you send the final `sendMessage` | A real message bubble that keeps updating in-place |
| **Notification** | No notification per draft — only the final message triggers one | First `sendMessage` notifies; edits are silent |
| **Message history** | Clean — only one final message in chat | Clean — one message, but edit history is visible via "edited" label |
| **UX feel** | Looks like the bot is "typing out" text live (similar to ChatGPT's streaming) | Looks like a message that keeps growing/changing |
| **Rate limits** | Stricter — hits 429 faster | More lenient — `editMessageText` allows higher frequency |
| **Scope** | **Private chats only** (with topics enabled) | Works everywhere: private chats, groups, supergroups, channels |
| **API maturity** | New (Bot API 9.3, Dec 2025) | Stable since the beginning |

### Bottom line

`sendMessageDraft` gives a more polished streaming UX (no message bubble flickering, no "edited" tag), but it's restricted to private chat topics and has tighter rate limits. `editMessageText` is the battle-tested approach that works everywhere with fewer restrictions.

## Project Structure

```
├── stream-draft.js    # Approach 1: sendMessageDraft (private topics only)
├── stream-edit.js     # Approach 2: sendMessage + editMessageText (universal)
├── set-webhook.js     # Helper to register webhook URL
├── .env.example       # Environment variable template
└── package.json
```

## Setup

```bash
npm install
cp .env.example .env
# Fill in BOT_TOKEN, OPENAI_API_KEY, WEBHOOK_URL
```

### Prerequisites

- A Telegram bot (create via [@BotFather](https://t.me/BotFather))
- OpenAI API key
- A public URL for webhooks (e.g. [ngrok](https://ngrok.com))

### Bot Configuration for `sendMessageDraft`

The draft streaming feature (`stream-draft.js`) requires a specific bot setting. Without this, `sendMessageDraft` will not work.

1. **Enable Topics in DM** — Open [@BotFather](https://t.me/BotFather), send `/mybots`, select your bot, go to **Bot Settings** → **Topics in Private Chats** → **Enable**.

2. **User opens the bot** — When a user opens the bot's DM, they will see a topic list instead of a single chat. The user sends messages inside a topic, and the bot streams drafts into that topic.

> **Note:** `sendMessageDraft` only works inside **private chat topics**. It does not work in groups, supergroups, or channels. The `chat_id` must be a private chat, and `message_thread_id` must be a valid topic ID within that chat.

### Set Webhook

```bash
npm run webhook:set
```

## Running

**Approach 1 — sendMessageDraft** (private chat topics only):

```bash
npm run draft
# or with auto-reload:
npm run draft:dev
```

**Approach 2 — editMessageText** (works in any chat):

```bash
npm run edit
# or with auto-reload:
npm run edit:dev
```

## How It Works

### `stream-draft.js`

1. Receives a message in a private chat topic
2. Creates an OpenAI streaming completion
3. Sends throttled `sendMessageDraft` calls — text appears as a typing preview
4. Sends a final `sendMessage` to commit the response as a permanent message

### `stream-edit.js`

1. Receives a message in any chat
2. Sends an initial placeholder message (`▍`)
3. Creates an OpenAI streaming completion
4. Edits the message with `editMessageText` as tokens arrive
5. Final edit removes the cursor and shows the complete text

Both implementations include:
- **Rate-limit handling** — automatic retry on 429 responses
- **Message splitting** — splits text over 4096 chars into multiple messages
- **Throttling** — 1 second minimum between API calls
