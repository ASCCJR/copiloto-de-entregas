import OpenAI from "openai";
import { ChatProviderError } from "./chat-provider";
import type { ChatToolRequest, ChatToolResult } from "./chat-provider";

export async function selectOpenAITool(request: ChatToolRequest): Promise<ChatToolResult> {
  const client = new OpenAI({
    apiKey: request.apiKey, maxRetries: 0, timeout: 25_000,
    ...(request.budgeted ? { baseURL: "https://api.openai.com/v1" } : {}),
  });
  try {
    const result = await client.responses.create({
      model: request.model,
      instructions: request.instructions,
      input: JSON.stringify(request.input),
      tools: request.tools.map((tool) => ({ type: "function", strict: true, ...tool })),
      tool_choice: "required",
      parallel_tool_calls: false,
      reasoning: { effort: "low" },
      max_output_tokens: request.maxOutputTokens,
      service_tier: "default",
      store: false,
    });
    const usage = result.usage
      ? { inputTokens: result.usage.input_tokens, outputTokens: result.usage.output_tokens }
      : undefined;
    const call = result.output.find((item) => item.type === "function_call");
    if (!call) return { call: null, usage };
    let args: unknown;
    try {
      args = JSON.parse(call.arguments);
    } catch {
      return { call: null, usage };
    }
    if (typeof args !== "object" || args === null || Array.isArray(args)) return { call: null, usage };
    return { call: { name: call.name, args: args as Record<string, unknown> }, usage };
  } catch (error) {
    if (error instanceof OpenAI.APIError) {
      throw new ChatProviderError(error.status ?? 502, error.code ?? undefined);
    }
    throw error;
  }
}
