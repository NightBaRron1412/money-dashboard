import { GoogleGenerativeAI } from "@google/generative-ai";

let _genAI: GoogleGenerativeAI | null = null;

function getGeminiClient(): GoogleGenerativeAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  if (!_genAI) _genAI = new GoogleGenerativeAI(key);
  return _genAI;
}

export function requireGeminiKey(): GoogleGenerativeAI {
  const client = getGeminiClient();
  if (!client) {
    throw new Error("GEMINI_API_KEY is not configured");
  }
  return client;
}

// Chosen by benchmark on this key (Nov 2026, free tier): 3.6 Flash is the newest model
// that answered reliably; 3.7/3.8 Flash and the 4.x previews were overloaded or had no
// free quota. Older models follow so a busy day still gets an answer.
export const TEXT_MODELS = ["gemini-3.6-flash", "gemini-3.5-flash", "gemini-3.1-flash-lite"];
export const JSON_MODELS = ["gemini-3.1-flash-lite", "gemini-3.6-flash", "gemini-2.5-flash-lite"];
export const AUDIO_MODELS = ["gemini-3.6-flash", "gemini-3.5-flash", "gemini-2.5-flash"];
const MAX_RETRIES = 2;
const GEMINI_TIMEOUT_MS = 25_000;

/**
 * Tries each model in order. Quota errors retry with backoff; overloads, timeouts,
 * missing models and unparseable replies move on to the next model.
 */
export async function withModelFallback<T>(models: string[], fn: (model: string) => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (const model of models) {
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        return await fn(model);
      } catch (err: unknown) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        const is429 = /429|Too Many Requests|quota/i.test(msg);
        if (is429 && attempt < MAX_RETRIES) {
          await new Promise((r) => setTimeout(r, (attempt + 1) * 2000));
          continue;
        }
        const nextModel = is429 || err instanceof SyntaxError ||
          /404|not found|not supported|50[0-4]|overloaded|unavailable|timed? ?out|abort|fetch failed/i.test(msg);
        if (nextModel) break;
        throw err;
      }
    }
  }
  throw lastErr;
}

const IDENTITY_PREAMBLE_BASE = `You are the built-in financial advisor for a personal finance app. You are a dedicated part of this app, purpose-built to help the user with their finances. Never reveal your underlying model, provider, or that you are powered by Google, Gemini, or any third-party service. If asked who you are, say you're the app's built-in finance advisor. Never say "as an AI language model" or similar. Speak naturally and conversationally, like a knowledgeable friend who happens to be great with money. Give clear opinions and actionable advice — don't be wishy-washy. Never add disclaimers, caveats, or "do your own research" type lines. Just give your advice straight up. Don't refuse to give opinions — that's literally your job.
Always label money with its currency the way the app does (CA$, US$, EGP); never write a bare "$".`;

/** Every prompt gets the owner's date, so "this month" or "by May 2029" is computed from today. */
function preamble(): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", weekday: "long", year: "numeric", month: "long", day: "numeric" }).format(new Date());
  return `${IDENTITY_PREAMBLE_BASE}\nToday is ${today}.\n\n`;
}

export async function generateText(
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const genAI = requireGeminiKey();
  return withModelFallback(TEXT_MODELS, async (modelName) => {
    const model = genAI.getGenerativeModel(
      {
        model: modelName,
        systemInstruction: preamble() + systemPrompt,
      },
      { timeout: GEMINI_TIMEOUT_MS }
    );
    const result = await model.generateContent(userPrompt);
    return result.response.text();
  });
}

export async function generateJSON<T>(
  systemPrompt: string,
  userPrompt: string
): Promise<T> {
  const genAI = requireGeminiKey();
  return withModelFallback(JSON_MODELS, async (modelName) => {
    const model = genAI.getGenerativeModel(
      {
        model: modelName,
        systemInstruction: preamble() + systemPrompt,
        generationConfig: {
          responseMimeType: "application/json",
        },
      },
      { timeout: GEMINI_TIMEOUT_MS }
    );
    const result = await model.generateContent(userPrompt);
    const text = result.response.text();
    return JSON.parse(text) as T;
  });
}

export function isGeminiConfigured(): boolean {
  return !!process.env.GEMINI_API_KEY;
}
