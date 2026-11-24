const PROVIDERS = {
  openai: { name: "OpenAI", apiKeyVariable: "OPENAI_API_KEY" },
  gemini: { name: "Google", apiKeyVariable: "GEMINI_API_KEY" },
} as const;

export type ChatPricing = {
  maxInputTokens: number;
  maxOutputTokens: number;
  inputNanodollarsPerToken: number;
  outputNanodollarsPerToken: number;
};

type ChatModel = {
  provider: keyof typeof PROVIDERS;
  id: string;
  name: string;
  pricing: ChatPricing;
};

// Prices use standard text rates without cache discounts, in USD billionths per token.
// https://developers.openai.com/api/docs/models/gpt-5.4-mini
const DEFAULT_CHAT_MODEL = {
  provider: "openai",
  id: "gpt-5.4-mini-2026-03-17",
  name: "GPT-5.4 mini",
  pricing: {
    maxInputTokens: 400_000,
    maxOutputTokens: 900,
    inputNanodollarsPerToken: 750,
    outputNanodollarsPerToken: 4_500,
  },
} as const satisfies ChatModel;

// https://aistudio.google.com/docs/models/gemini-3.5-flash-lite
const CHAT_MODELS: readonly ChatModel[] = [
  DEFAULT_CHAT_MODEL,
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
  let model = selected ? CHAT_MODELS.find(({ id }) => id === selected) : DEFAULT_CHAT_MODEL;
  if (!model) return null;

  // Preserve the legacy OpenAI override for local, unmetered experiments.
  const localModel = !selected && !production && !budgeted && process.env.OPENAI_MODEL?.trim();
  if (localModel && localModel !== DEFAULT_CHAT_MODEL.id) {
    const match = /^gpt-(\d+(?:\.\d+)?)(?:-(mini|nano|pro))?(?:-\d{4}-\d{2}-\d{2})?$/.exec(localModel);
    const name = match ? `GPT-${match[1]}${match[2] ? ` ${match[2]}` : ""}` : localModel;
    model = { ...DEFAULT_CHAT_MODEL, id: localModel, name };
  }

  const provider = PROVIDERS[model.provider];
  const apiKey = process.env[provider.apiKeyVariable]?.trim();
  return apiKey ? { model, providerName: provider.name, apiKey, budgeted } : null;
}

export function getChatModelAttribution() {
  const config = getChatConfiguration();
  return config ? `${config.model.name} · ${config.providerName}` : null;
}
