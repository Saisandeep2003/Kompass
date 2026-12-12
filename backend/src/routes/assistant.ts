import { desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { getDb } from "../db/client";
import { chatMessages } from "../db/schema";
import { jsonBody } from "../http/errors";
import { rateLimit, requireUser, type AppEnv } from "../http/middleware";
import { aiEnabled, anthropic, MODEL } from "../services/ai";
import { SYSTEM_PROMPT, buildContext, offlineAnswer } from "../services/assistant";
import { chatHistory, loadWorkspace } from "../services/workspace";

const Ask = z.object({ message: z.string().trim().min(1).max(4000) });

/** AI assistant: GET history, POST a message (streamed plain-text reply), DELETE clears the chat. */
export const assistant = new Hono<AppEnv>();
assistant.use("*", requireUser);

assistant.get("/", async (c) => c.json({ messages: await chatHistory(c.get("user").id), ai: aiEnabled() }));

assistant.post("/", async (c) => {
  const user = c.get("user");
  rateLimit(`chat:${user.id}`, 40, 60 * 60 * 1000);
  const { message } = Ask.parse(await jsonBody(c));
  const db = await getDb();
  const ws = await loadWorkspace(user.id);
  const history = (await db.select().from(chatMessages).where(eq(chatMessages.userId, user.id)).orderBy(desc(chatMessages.createdAt)).limit(12)).reverse();
  await db.insert(chatMessages).values({ userId: user.id, role: "user", content: message });
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let full = "";
      const push = (t: string) => {
        full += t;
        controller.enqueue(enc.encode(t));
      };
      try {
        if (!aiEnabled()) push(offlineAnswer(message, ws));
        else {
          const s = anthropic().messages.stream({
            model: MODEL(),
            max_tokens: 1200,
            system: `${SYSTEM_PROMPT}\n\n${buildContext(ws, user.name)}`,
            messages: [...history.map((m) => ({ role: m.role, content: m.content })), { role: "user" as const, content: message }],
          });
          for await (const ev of s) if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") push(ev.delta.text);
        }
      } catch (e) {
        console.error("[assistant]", e);
        push(full ? "\n\n_(The response was interrupted.)_" : "Sorry — the assistant is unavailable right now. Please try again in a minute.");
      } finally {
        if (full) await db.insert(chatMessages).values({ userId: user.id, role: "assistant", content: full });
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
});

assistant.delete("/", async (c) => {
  const db = await getDb();
  await db.delete(chatMessages).where(eq(chatMessages.userId, c.get("user").id));
  return c.json({ ok: true });
});
