export type ChatTool = {
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, unknown>;
    required: string[];
    additionalProperties: false;
  };
};

export type ChatToolRequest = {
  input: object;
  instructions: string;
  tools: ChatTool[];
  model: string;
  apiKey: string;
  maxOutputTokens: number;
  budgeted: boolean;
};

export type ChatUsage = { inputTokens: number; outputTokens: number };

export type ChatToolResult = {
  call: { name: string; args: Record<string, unknown> } | null;
  usage?: ChatUsage;
};

export class ChatProviderError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, code?: string) {
    super("Chat provider request failed");
    this.status = status;
    this.code = code;
  }
}
