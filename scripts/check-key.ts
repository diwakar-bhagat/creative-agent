/**
 * Free check that FAL_KEY works with the Agent API. Runs no generation:
 * creates an empty conversation, lists agent models, deletes the conversation.
 * Run: npm run check-key
 */
import { createFalClient } from "@fal-ai/client";

const key = process.env.FAL_KEY;
if (!key) {
  console.error("FAL_KEY is not set (put it in .env.local)");
  process.exit(1);
}
const agent = createFalClient({ credentials: key }).agent;

try {
  const conv = await agent.conversations.create({ title: "key check" });
  console.log("conversation:", conv.id);
  const models = await agent.models.listAgentModels();
  console.log("agent models:", models.length, models.map((m) => m.id).join(", "));
  const prefs = await agent.preferences.retrieve();
  console.log("safetyCapUsd now:", prefs.cost.safetyCapUsd);
  await agent.conversations.delete(conv.id);
  console.log("deleted:", conv.id);
} catch (e) {
  const err = e as { status?: number; message?: string };
  console.error("key check failed:", err.status ?? "", err.message ?? e);
  process.exit(1);
}
