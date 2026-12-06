import { config, llmConfigured } from "../config.js";
import { ApiError } from "../util/errors.js";

export const LLM_NOT_CONFIGURED =
  "AI answers need a model provider. Add LLM_API_KEY (an OpenAI-compatible key) in the Base44 dashboard's Secrets page, then restart the AI service. Until then, uploads, file tools, folders and the math engine still work.";

function requireKey() {
  if (!llmConfigured()) {
    throw new ApiError(503, LLM_NOT_CONFIGURED, "llm_not_configured");
  }
}

async function providerError(res) {
  const body = await res.text().catch(() => "");
  let detail = body.slice(0, 400);
  try {
    const parsed = JSON.parse(body);
    detail = parsed?.error?.message || detail;
  } catch {
    /* keep raw text */
  }
  return new ApiError(502, `The AI provider returned an error (${res.status}): ${detail}`, "llm_error");
}

export async function chatStream({ messages, temperature = 0.3, maxTokens = 2200, signal }) {
  requireKey();
  const res = await fetch(`${config.llm.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${config.llm.apiKey}`,
    },
    body: JSON.stringify({
      model: config.llm.model,
      messages,
      temperature,
      max_tokens: maxTokens,
      stream: true,
    }),
    signal,
  });
  if (!res.ok) throw await providerError(res);
  return res.body;
}

export async function* sseChunks(webStream) {
  const reader = webStream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n\n");
    buffer = parts.pop() || "";
    for (const part of parts) {
      for (const line of part.split("\n")) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (!data || data === "[DONE]") continue;
        try {
          yield JSON.parse(data);
        } catch {
          /* ignore malformed keep-alive frames */
        }
      }
    }
  }
}

export async function chatComplete({ messages, temperature = 0.2, maxTokens = 2600, json = false }) {
  requireKey();
  const res = await fetch(`${config.llm.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${config.llm.apiKey}`,
    },
    body: JSON.stringify({
      model: config.llm.model,
      messages,
      temperature,
      max_tokens: maxTokens,
      ...(json ? { response_format: { type: "json_object" } } : {}),
    }),
    signal: AbortSignal.timeout(120000),
  });
  if (!res.ok) throw await providerError(res);
  const data = await res.json();
  return data.choices?.[0]?.message?.content || "";
}

export async function chatJSON({ messages, temperature = 0.1, maxTokens = 3200 }) {
  const raw = await chatComplete({ messages, temperature, maxTokens, json: true });
  const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        /* fall through */
      }
    }
    throw new ApiError(502, "The AI returned an unreadable response. Please try again.", "llm_bad_json");
  }
}
