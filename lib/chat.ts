import type { ChatTool, ChatUsage } from "./chat-provider";
import type { ChatConfiguration } from "./chat-settings";
import { selectGeminiTool } from "./gemini-chat";
import { selectOpenAITool } from "./openai-chat";
import type { DeliveryStatus } from "./types";

const maximumQuestionLength = 500;

export type Fields = Record<string, unknown>;
export type SettleChatBudget = (usage: ChatUsage | undefined) => Promise<void>;

export function isRecord(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readQuestion(value: unknown) {
  return typeof value === "string" && value.length <= maximumQuestionLength ? value.trim() || null : null;
}

export function chatHistory(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.length <= maximumQuestionLength).slice(-3)
    : [];
}

export const resultLabels: Record<DeliveryStatus, string> = {
  all: "entregas analisadas", early: "entregas antes da data", onDate: "entregas na data prometida",
  byDate: "entregas até a data prometida", late: "entregas após a data",
};

export function tool(name: string, description: string, properties: Record<string, object>): ChatTool {
  return {
    name, description,
    parameters: { type: "object", properties, required: Object.keys(properties), additionalProperties: false },
  };
}

export async function selectChatTool(
  input: object,
  instructions: string,
  tools: ChatTool[],
  config: ChatConfiguration,
  settleBudget?: SettleChatBudget,
) {
  const select = config.model.provider === "gemini" ? selectGeminiTool : selectOpenAITool;
  const { call, usage } = await select({
    input, instructions, tools,
    model: config.model.id,
    apiKey: config.apiKey,
    maxOutputTokens: config.model.pricing.maxOutputTokens,
    budgeted: config.budgeted,
  });
  // A failed settlement leaves the initial, larger reservation in place.
  await settleBudget?.(usage).catch(() => console.warn("Copiloto: monthly budget reservation retained"));
  return call && tools.some(({ name }) => name === call.name) ? call : null;
}
