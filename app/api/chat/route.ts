import { blobBudgetStore, BudgetUnavailable, monthlyBudgetKey, reserveChatBudget } from "../../../lib/budget";
import { ChatProviderError } from "../../../lib/chat-provider";
import { getChatConfiguration } from "../../../lib/chat-settings";
import { answerHistoricalQuestion, parseHistoricalChatRequest } from "../../../lib/historical-chat";
import { answerManagementQuestion, parseManagementChatRequest } from "../../../lib/management-chat";

const monthlyLimitMessage = "O chat atingiu seu limite mensal de uso. Você ainda pode explorar os filtros e pedidos no painel.";

export function GET() {
  return Response.json({ configured: Boolean(getChatConfiguration()) });
}

export async function POST(request: Request) {
  const config = getChatConfiguration();
  if (!config) return Response.json({ error: "O chat está indisponível no momento." }, { status: 503 });
  const raw = await request.text();
  if (raw.length > 6_000) return Response.json({ error: "A pergunta excede o tamanho aceito." }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Pergunta inválida." }, { status: 400 });
  }
  // Historical clients still identify their scope by delivery month and destination state.
  const input = parseManagementChatRequest(body) ?? parseHistoricalChatRequest(body);
  if (!input) return Response.json({ error: "Revise a pergunta e os filtros do painel." }, { status: 400 });
  try {
    const budgetScope = process.env.VERCEL_ENV === "preview" ? "preview" : "production";
    const settle = config.budgeted
      ? await reserveChatBudget(blobBudgetStore(), monthlyBudgetKey(budgetScope), config.model.pricing)
      : undefined;
    if (settle === null) return Response.json({ error: monthlyLimitMessage }, { status: 429 });
    const answer = "minVolume" in input
      ? await answerManagementQuestion(input, config, settle)
      : await answerHistoricalQuestion(input, config, settle);
    return Response.json(answer);
  } catch (error) {
    if (error instanceof BudgetUnavailable) {
      return Response.json({ error: "O chat está indisponível no momento. Os filtros e pedidos continuam funcionando." }, { status: 503 });
    }
    if (error instanceof ChatProviderError) {
      if (error.code === "project_spend_limit_exceeded" || error.code === "organization_spend_limit_exceeded") {
        return Response.json({ error: monthlyLimitMessage }, { status: 429 });
      }
      if (error.status === 401 || error.status === 403) {
        return Response.json({ error: `O provedor ${config.providerName} recusou a credencial ou a permissão. Confira a chave do projeto.` }, { status: 502 });
      }
      if (error.status === 429) {
        return Response.json({ error: `O provedor ${config.providerName} atingiu um limite. Confira o saldo e os limites do projeto.` }, { status: 429 });
      }
    }
    return Response.json({ error: `Não foi possível consultar o provedor ${config.providerName} agora. Tente novamente.` }, { status: 502 });
  }
}
