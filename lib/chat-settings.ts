const PROVIDER_NAMES = {
  openai: "OpenAI",
  gemini: "Google",
} as const;

export type ChatPricing = {
  maxInputTokens: number;
  maxOutputTokens: number;
  inputNanodollarsPerToken: number;
  outputNanodollarsPerToken: number;
};

type ChatModel = {
  provider: keyof typeof PROVIDER_NAMES;
  id: string;
  name: string;
  pricing: ChatPricing;
};

// Prices use standard text rates without cache discounts, in USD billionths per token.
const CHAT_MODELS: readonly ChatModel[] = [
  // https://developers.openai.com/api/docs/models/gpt-5.4-mini
  {
    provider: "openai",
    id: "gpt-5.4-mini-2026-03-17",
    name: "GPT-5.4 mini",
    pricing: {
      maxInputTokens: 400_000,
      maxOutputTokens: 900,
      inputNanodollarsPerToken: 750,
      outputNanodollarsPerToken: 4_500,
    },
  },
  // https://aistudio.google.com/docs/models/gemini-3.5-flash-lite
  {
    provider: "gemini",
    id: "gemini-3.5-flash-lite",
    name: "Gemini 3.5 Flash-Lite",
    pricing: {
      maxInputTokens: 1_048_576,
      maxOutputTokens: 900,
      inputNanodollarsPerToken: 300,
      outputNanodollarsPerToken: 2_500,
    },
  },
];

export type ChatConfiguration = {
  model: ChatModel;
  providerName: string;
  apiKey: string;
  budgeted: boolean;
};

export function getChatConfiguration(): ChatConfiguration | null {
  const production = process.env.NODE_ENV === "production";
  const budgeted = Boolean(process.env.BLOB_STORE_ID?.trim() || process.env.BLOB_READ_WRITE_TOKEN?.trim());
  if (production && (process.env.COPILOTO_PUBLIC_CHAT !== "enabled" || !budgeted)) return null;

  const selected = process.env.COPILOTO_CHAT_MODEL?.trim();
  const model = CHAT_MODELS.find(({ id }) => id === selected);
  if (!model) return null;

  // Bind the secret to its provider even if the configured model changes.
  const prefix = `${model.provider}:`;
  const credential = process.env.COPILOTO_CHAT_CREDENTIAL?.trim();
  if (!credential?.startsWith(prefix)) return null;

  const apiKey = credential.slice(prefix.length).trim();
  return apiKey ? { model, providerName: PROVIDER_NAMES[model.provider], apiKey, budgeted } : null;
}

export function getChatModelAttribution() {
  const config = getChatConfiguration();
  return config ? `${config.model.name} · ${config.providerName}` : null;
}
