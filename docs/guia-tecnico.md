# Guia técnico do Copiloto de Entregas

## Execução local

Use Node.js 24, pnpm e Python. A partir da raiz do repositório, gere as bases e inicie o painel.

```sh
python scripts/prepare_data.py
pnpm install --frozen-lockfile
pnpm dev
```

Abra `http://localhost:3000/copiloto`. Sem argumentos, o script baixa o ZIP da Olist. Para usar uma cópia local, execute `python scripts/prepare_data.py --archive data/raw/olist.zip`. Também é possível executar os comandos Python com `uv run python`.

## Preparação dos dados e reprodução da EDA

O [script de preparação](../scripts/prepare_data.py) cruza pedidos e clientes por `customer_id` e mantém uma linha por pedido entregue com UF do comprador e datas efetiva e prometida preenchidas. A diferença entre essas datas, em dias corridos, define a situação da entrega. A taxa divide os atrasos pelo total de entregas elegíveis do recorte. Sem entregas elegíveis, a taxa é nula.

- `data/deliveries.json` alimenta a consulta histórica por UF do comprador e mês da entrega efetiva.
- `data/management.json` mantém a mesma população e acrescenta data de compra, data de coleta, origem do vendedor e nota da avaliação, quando disponível. O painel compara a janela de compra selecionada com a janela imediatamente anterior, de igual duração e com datas inclusivas. Pedidos com vendedores em mais de uma UF recebem origem `MULTI`. Sem UF de vendedor identificada, a origem é `UNKNOWN`.

Os dois arquivos são gerados localmente e ficam fora do Git. Consulte a fonte e a licença. [Brazilian E-Commerce Public Dataset by Olist](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce) · [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.pt-br)

Para reproduzir a análise, salve o ZIP original em `data/raw/olist.zip` e rode os comandos na raiz com o uv.

```sh
uv sync --locked --python 3.12
uv run --locked python -m jupytext --from py:percent --to notebook --set-kernel python3 --execute notebooks/eda_entregas.py
```

Edite a [fonte Python](../notebooks/eda_entregas.py) para atualizar o [notebook executado](../notebooks/eda_entregas.ipynb). A execução registra o SHA-256 do ZIP e reconcilia, pedido a pedido, os resultados com o script de preparação.

## APIs do painel

| Rota | Recorte e resposta |
| --- | --- |
| `GET /api/gestao?start=2018-01-04&end=2018-01-31&minVolume=30` | Comparação entre janelas de compra, série semanal, ranking de rotas e diagnóstico quando o recorte identifica uma rota. `origin` e `destination` filtram as UFs de vendedor e comprador. `minVolume` é o mínimo de entregas por rota em cada janela. |
| `GET /api/pedidos-gestao?start=2018-01-04&end=2018-01-31&status=late&page=1` | Pedidos e paginação na visão de gestão, com os mesmos filtros de rota. |
| `GET /api/indicadores?state=MA&month=2018-08` | Indicadores, gravidade dos atrasos e série por mês da entrega efetiva. `timeline=true` inclui a série histórica da UF. |
| `GET /api/pedidos?state=MA&month=2018-08&status=early&page=1` | Pedidos e paginação na visão histórica. `state` e `month` vazios abrangem todos os valores da dimensão. |
| `GET /api/chat` e `POST /api/chat` | O GET informa se o chat está configurado. O POST recebe a pergunta e o recorte e pode retornar amostra de pedidos junto com a resposta. |

Nas rotas de pedidos, `status` aceita `all`, `early`, `onDate`, `byDate` ou `late`. Use `sort=delay` para ordenar pelo maior atraso e `minDelay` para definir um mínimo inclusivo de dias corridos.

## Configuração e testes do chat

O [arquivo de configuração](../lib/chat-settings.ts) define o provedor, o identificador e o nome exibido do modelo, os limites e o preço por token. O padrão é `gpt-5.4-mini-2026-03-17`. Configure `OPENAI_API_KEY` no ambiente ou em `.env.local` e reinicie o servidor. Para desenvolver com Gemini, defina `COPILOTO_CHAT_MODEL=gemini-3.5-flash-lite` e `GEMINI_API_KEY`. Em ambiente local sem medição de orçamento, `OPENAI_MODEL` permite testar outro modelo OpenAI quando `COPILOTO_CHAT_MODEL` estiver ausente.

```sh
pnpm check
node --experimental-strip-types --test tests/*.test.mjs
```

Os testes cobrem as métricas de gestão, a seleção do provedor e o contador de gastos. Gere os dois arquivos de dados para incluir a verificação do caso da demo com a Olist.

O [roteiro de avaliação do chat histórico](../scripts/evaluate_chat.py) calcula o gabarito a partir das datas em `data/deliveries.json`, independentemente das respostas da API. Verifica texto, recorte, total e amostra de pedidos, além de cobertura e ambiguidade. A execução sem `--url` apenas imprime o gabarito. Com `--url` e o chat configurado, envia oito perguntas e aguarda 62 segundos entre dois grupos de quatro.

```sh
python scripts/evaluate_chat.py
python scripts/evaluate_chat.py --url http://127.0.0.1:3000
```

### Avaliação do chat de gestão

O [roteiro de avaliação](../scripts/evaluate_management_chat.py) calcula o gabarito a partir das datas em `data/management.json`. Usa o recorte inicial da demo para testar a variação da taxa geral, a rota com maior alta entre as que tiveram pelo menos 30 entregas em cada período e a mediana das etapas de SP → CE.

```sh
python scripts/evaluate_management_chat.py
python scripts/evaluate_management_chat.py --url http://127.0.0.1:3000
```

Sem `--url`, o script imprime o gabarito. Com a URL, faz três chamadas ao chat e confere os números, os filtros e a amostra. Em seguida, consulta a API da tabela com o recorte devolvido pelo chat e compara o total e os três primeiros pedidos com o gabarito. [Registro da rodada na demo pública](avaliacao-chat-gestao.json)

## Extensão local com RAG

O [script da extensão](../scripts/copiloto_rag.py) usa embeddings da OpenAI para recuperar definições do [glossário](glossario-entregas.md) e consulta `/api/indicadores` para obter números históricos. O modelo recebe os resultados das ferramentas antes de formular a resposta. A saída inclui as seções citadas, o recorte do indicador e a sequência de consultas.

Com o painel local em execução, use Python 3.10 ou superior e configure `OPENAI_API_KEY` para os scripts. Estes comandos fazem chamadas à API da OpenAI.

```sh
python scripts/copiloto_rag.py "O que conta como atraso e quantas entregas atrasaram em Goiás em junho de 2018?"
python scripts/evaluate_copiloto_rag.py --output avaliacao-local.json
```

Use `--url` para trocar a URL base da API. No primeiro comando, `--uf` e `--mes` definem o recorte inicial. Ao salvar nova avaliação, indique um caminho que ainda não existe. O [registro da avaliação](avaliacao-copiloto-rag.json) documenta seis casos aprovados em 16/11/2026, incluindo consulta ao glossário e à API, pedidos de esclarecimento, limites da base e indisponibilidade.

## Publicação e orçamento

Gere as bases antes do deploy. O [arquivo de exclusões do deploy](../.vercelignore) inclui os dois JSONs derivados e exclui o ZIP original. No primeiro uso, autentique-se na CLI e vincule a pasta ao projeto existente.

```sh
pnpm dlx vercel link --project portfolio-antonio-sergio
pnpm dlx vercel deploy --prod --skip-domain
pnpm dlx vercel promote <id-do-deploy>
```

Promova o deploy depois de conferi-lo. As credenciais ficam nas variáveis sensíveis da Vercel. O chat de produção requer `COPILOTO_PUBLIC_CHAT=enabled`, chave do provedor e Blob privada com acesso configurado. O contador indisponível bloqueia novas chamadas ao provedor.

- O teto do servidor é de **US$ 5 por mês civil em UTC**. Cada chamada reserva o custo máximo antes de consultar o modelo. Quando a API retorna o uso, o servidor ajusta a reserva ao custo contabilizado. Uma resposta incerta conserva a reserva. Uma troca de provedor preserva o saldo do mês. [Escrita condicional no Vercel Blob](https://vercel.com/docs/vercel-blob#conditional-writes)
- A regra de firewall de produção limita `POST /api/chat` a cinco requisições por IP em uma janela fixa de 60 segundos, com resposta `429` acima do limite. [Rate limiting na Vercel](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)
