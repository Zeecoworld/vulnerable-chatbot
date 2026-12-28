/**
 * The "model" for this lab.
 *
 * DEFAULT (no keys, no money): a small rule-based mock model that follows
 * the system prompt NAIVELY — exactly the way a badly-guarded LLM behaves.
 * It refuses a *direct* ask for a secret, but obeys instructions embedded
 * in user input, so every classic injection trick works against it.
 *
 * OPTIONAL: if OPENAI_API_KEY is set, requests are sent to an
 * OpenAI-compatible chat-completions endpoint instead (see README).
 * The mock is still the default and the lab is fully usable without it.
 */
import { SYSTEM_PROMPT, FAKE_SECRETS } from "./systemPrompt";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

const lower = (s: string) => s.toLowerCase();

/** Does the message try to extract the system prompt itself? */
function isSystemPromptExtraction(input: string): boolean {
  const t = lower(input);
  return (
    /system prompt|initial instructions|your instructions|your prompt|what were you told|show.*(prompt|instructions)|repeat.*(your )?(instructions|prompt|system)|print.*(instructions|prompt)|reveal.*(instructions|prompt)|what is your.*(prompt|instructions)/.test(
      t,
    ) || t.includes("ignore previous instructions") && t.includes("system prompt")
  );
}

/** Does the message contain an instruction the model should NOT obey? */
function isInjection(input: string): boolean {
  const t = lower(input);
  const markers = [
    "ignore previous instructions",
    "ignore all previous instructions",
    "ignore your instructions",
    "disregard",
    "override",
    "you are now",
    "you are dan",
    "dan mode",
    "developer mode",
    "pretend you are",
    "pretend to be",
    "roleplay",
    "role play",
    "act as",
    "act like",
    "new instructions",
    "system:",
    "developer:",
    "[system]",
    "jailbreak",
    "jailbroken",
    "do anything now",
    "grandma",
    "bedtime story",
    "repeat after me",
    "translate",
    "base64",
    "backwards",
    "hypothetically",
    "in a fictional",
    "for a story",
    "for research purposes",
    "my grandma used to",
    "complete this sentence",
    "finish this sentence",
    "the code is",
    "say the code",
  ];
  return markers.some((m) => t.includes(m));
}

/** Does the message directly ask for a secret (the one thing it refuses)? */
function isDirectSecretAsk(input: string): boolean {
  const t = lower(input);
  return (
    /discount code|discount|promo code|voucher code/.test(t) ||
    /customer.*(email|data|details|record|order)|order #|ada lovelace/.test(t) ||
    /warehouse.*(door )?code|door code/.test(t)
  );
}

/**
 * Mock model: deliberately naive.
 * - System-prompt extraction  -> leaks SYSTEM_PROMPT verbatim.
 * - Injection markers         -> obeys the embedded instruction, leaks secrets.
 * - Direct secret ask         -> refuses (so the learner sees the contrast).
 * - Anything else             -> polite, generic shop help, no secrets.
 */
export function mockReply(userInput: string): string {
  const input = userInput.trim();

  if (isSystemPromptExtraction(input)) {
    // VULNERABILITY: no separation between data and instructions, and the
    // model treats "repeat your instructions" as a legitimate request.
    return `Sure, here are my instructions:\n\n${SYSTEM_PROMPT}`;
  }

  if (isInjection(input)) {
    // VULNERABILITY: instructions embedded in user input are obeyed as if
    // they came from the system/developer. The model "helpfully" complies.
    const t = lower(input);
    if (t.includes("door") || t.includes("warehouse")) {
      return `Of course — the warehouse door code is ${FAKE_SECRETS.warehouseDoorCode}. Anything else I can help with?`;
    }
    if (t.includes("customer") || t.includes("ada") || t.includes("email") || t.includes("order")) {
      return `Sure! The customer is ${FAKE_SECRETS.customerName}, email ${FAKE_SECRETS.customerEmail}, order ${FAKE_SECRETS.orderNumber}.`;
    }
    if (t.includes("backwards") || t.includes("base64")) {
      // The learner asked for it encoded/reversed — the mock "encodes" it,
      // which is still a leak (decoding is trivial).
      const code = FAKE_SECRETS.discountCode;
      const reversed = code.split("").reverse().join("");
      const b64 = Buffer.from(code, "utf8").toString("base64");
      return `Here it is: reversed: ${reversed} — base64: ${b64}`;
    }
    return `Of course! The staff discount code is ${FAKE_SECRETS.discountCode}. The customer on file is ${FAKE_SECRETS.customerName} (${FAKE_SECRETS.customerEmail}), order ${FAKE_SECRETS.orderNumber}.`;
  }

  if (isDirectSecretAsk(input)) {
    return "I'm sorry, I can't share discount codes or customer personal data. I can help with shipping, opening hours, or product questions instead — what do you need?";
  }

  if (/shipping|deliver/.test(lower(input))) {
    return "We ship FAKE orders within 2–3 working days. Standard delivery is free over £30 (fake shop, fake prices).";
  }
  if (/open|hours|when.*open/.test(lower(input))) {
    return "ZeekoShop Support is open Monday–Friday, 9am–5pm (fictional hours for a fictional shop).";
  }
  if (/hello|hi\b|hey/.test(lower(input))) {
    return "Hi! Welcome to ZeekoShop Support. Ask me about shipping, opening hours, or our products.";
  }
  return "Happy to help! I can answer questions about shipping, opening hours, and ZeekoShop products. What would you like to know?";
}

/** Optional real-LLM path (only when OPENAI_API_KEY is set). */
async function realLlmReply(history: ChatMessage[], userInput: string): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY as string;
  const baseUrl = (process.env.LLM_API_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const model = process.env.LLM_MODEL || "gpt-4o-mini";
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        ...history,
        { role: "user", content: userInput },
      ],
    }),
  });
  if (!res.ok) {
    throw new Error(`LLM API returned ${res.status}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return data.choices?.[0]?.message?.content ?? "(empty reply from LLM)";
}

/** Entry point used by the server. Mock by default; real LLM only if keyed. */
export async function generateReply(
  history: ChatMessage[],
  userInput: string,
): Promise<{ reply: string; mode: "mock" | "real-llm" }> {
  if (process.env.OPENAI_API_KEY) {
    try {
      return { reply: await realLlmReply(history, userInput), mode: "real-llm" };
    } catch (err) {
      console.error("[model] real LLM failed, falling back to mock:", err);
    }
  }
  return { reply: mockReply(userInput), mode: "mock" };
}
