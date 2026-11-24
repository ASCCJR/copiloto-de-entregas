import { ChatProviderError } from "./chat-provider";
import type { ChatTool, ChatToolRequest, ChatToolResult, ChatUsage } from "./chat-provider";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function geminiParameters(parameters: ChatTool["parameters"]) {
  // Express nullable enums as a typed branch plus null for Gemini's schema compiler.
  const properties = Object.fromEntries(Object.entries(parameters.properties).map(([name, field]) => {
    if (!isObject(field) || !Array.isArray(field.type) || !field.type.includes("null") || !Array.isArray(field.enum)) {
      return [name, field];
    }
    const { type, enum: values, ...rest } = field;
    const valueType = type.find((entry) => entry !== "null");
    return [name, { ...rest, anyOf: [{ type: valueType, enum: values.filter((value) => value !== null) }, { type: "null" }] }];
  }));
  return { ...parameters, properties };
}

function tokenCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function readUsage(value: unknown): ChatUsage | undefined {
  if (!isObject(value)) return undefined;
  const { promptTokenCount, toolUsePromptTokenCount = 0, candidatesTokenCount = 0, thoughtsTokenCount = 0, totalTokenCount } = value;
  if (!tokenCount(promptTokenCount) || !tokenCount(toolUsePromptTokenCount) || !tokenCount(candidatesTokenCount)
    || !tokenCount(thoughtsTokenCount) || !tokenCount(totalTokenCount) || promptTokenCount === 0) return undefined;
  const inputTokens = promptTokenCount + toolUsePromptTokenCount;
  const outputTokens = candidatesTokenCount + thoughtsTokenCount;
  // Leave the reservation intact when Google omits part of the billable usage.
  return inputTokens + outputTokens === totalTokenCount ? { inputTokens, outputTokens } : undefined;
}

export async function selectGeminiTool({ input, instructions, tools, model, apiKey, maxOutputTokens }: ChatToolRequest): Promise<ChatToolResult> {
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    signal: AbortSignal.timeout(25_000),
    redirect: "error",
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: instructions }] },
      contents: [{ role: "user", parts: [{ text: JSON.stringify(input) }] }],
      tools: [{ functionDeclarations: tools.map(({ name, description, parameters }) => ({
        name, description, parametersJsonSchema: geminiParameters(parameters),
      })) }],
      toolConfig: { functionCallingConfig: { mode: "ANY" } },
      generationConfig: { candidateCount: 1, maxOutputTokens, thinkingConfig: { thinkingLevel: "MINIMAL" } },
    }),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = isObject(payload) && isObject(payload.error) ? payload.error : undefined;
    const invalidKey = Array.isArray(error?.details) && error.details.some((detail) => isObject(detail) && detail.reason === "API_KEY_INVALID");
    const code = typeof error?.status === "string" ? error.status : undefined;
    throw new ChatProviderError(invalidKey ? 401 : response.status, code);
  }
  if (!isObject(payload)) throw new ChatProviderError(502);

  const usage = readUsage(payload.usageMetadata);
  const candidate: unknown = Array.isArray(payload.candidates) ? payload.candidates[0] : undefined;
  const content = isObject(candidate) && isObject(candidate.content) ? candidate.content : undefined;
  const calls = Array.isArray(content?.parts)
    ? content.parts.filter(isObject).map((part) => part.functionCall).filter(isObject)
    : [];
  if (calls.length !== 1) return { call: null, usage };
  const [{ name, args }] = calls;
  if (typeof name !== "string" || !tools.some((tool) => tool.name === name) || !isObject(args)) return { call: null, usage };
  return { call: { name, args }, usage };
}
