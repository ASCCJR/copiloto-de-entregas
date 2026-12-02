# Guia técnico do Copiloto de Entregas

## Execução local

Os arquivos `pnpm-lock.yaml` e `uv.lock` fixam as dependências do aplicativo e do notebook. Reinicie o painel depois de regenerar as bases com o servidor em execução. A aplicação mantém os JSONs em memória por processo. [Execução local](../README.md#rodar-localmente)

## Preparação dos dados e reprodução da EDA

O [script de preparação](../scripts/prepare_data.py) cruza pedidos e clientes por `customer_id` e mantém uma linha por pedido entregue com UF do comprador e datas efetiva e prometida preenchidas. A diferença entre essas datas, em dias corridos, define a situação da entrega. A taxa divide os atrasos pelo total de entregas elegíveis do recorte. Sem entregas elegíveis, a taxa é nula.

- `data/deliveries.json` alimenta a consulta histórica por UF do comprador e mês da entrega efetiva.
- `data/management.json` mantém a mesma população e acrescenta data de compra, data de coleta, origem do vendedor e nota da avaliação, quando disponível. O painel compara a janela de compra selecionada com a janela imediatamente anterior, de igual duração e com datas inclusivas. Pedidos com vendedores em mais de uma UF recebem origem `MULTI`. Sem UF de vendedor identificada, a origem é `UNKNOWN`.

O ZIP e as bases ficam fora do Git. O preparo reutiliza `data/raw/olist.zip` e tenta baixar a versão 2 quando o arquivo está ausente. O hash do ZIP fica registrado nas duas bases e na EDA. Se o Kaggle pedir acesso ou o download falhar, baixe o ZIP na página da Olist e salve-o nesse caminho, sem extrair. [Brazilian E-Commerce Public Dataset by Olist](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce) · [Licença dos dados CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.pt-br)

```sh
uv run --locked python scripts/prepare_data.py
```

Para preparar as bases a partir de outro caminho, passe `--archive caminho/olist.zip`. Para reproduzir o painel e a EDA com o mesmo arquivo, coloque-o no caminho padrão e execute o preparo sem argumentos.

Edite a fonte Python e execute o comando de reprodução. A EDA recalcula e reconcilia em memória as duas bases a partir do mesmo ZIP. O comando `pnpm test:olist` confere os JSONs gravados no disco. [Fonte Python](../notebooks/eda_entregas.py) · [Comando de reprodução](../README.md#reproduzir-a-eda) · [Notebook executado](../notebooks/eda_entregas.ipynb)

## APIs do painel

| Rota | Recorte e resposta |
| --- | --- |
| `GET /api/gestao?start=2018-01-04&end=2018-01-31&minVolume=30` | Comparação entre janelas de compra, série semanal, ranking e diagnóstico por rota. `origin` e `destination` filtram as UFs de vendedor e comprador. `minVolume` é o mínimo de entregas por rota em cada janela. `withinPurchaseHistory` indica se cada janela está toda dentro da cobertura de compras. |
| `GET /api/pedidos-gestao?start=2018-01-04&end=2018-01-31&status=late&page=1` | Pedidos e paginação na visão de gestão, com os mesmos filtros de rota. |
| `GET /api/indicadores?state=MA&month=2018-08` | Indicadores, gravidade dos atrasos e série por mês da entrega efetiva. `timeline=true` inclui a série histórica da UF. |
| `GET /api/pedidos?state=MA&month=2018-08&status=early&page=1` | Pedidos e paginação na visão histórica. `state` e `month` vazios abrangem todos os valores da dimensão. |
| `GET /api/chat` e `POST /api/chat` | O GET informa se o chat está configurado. O POST recebe a pergunta e o recorte e pode retornar amostra de pedidos junto com a resposta. |

Nas rotas de pedidos, `status` aceita `all`, `early`, `onDate`, `byDate` ou `late`. Use `sort=delay` para ordenar pelo maior atraso e `minDelay` para definir um mínimo inclusivo de dias corridos.

## Configuração e testes do chat

O chat web tem adaptadores para OpenAI e Gemini. Os adaptadores usam um formato comum para a consulta selecionada e o consumo de tokens. Para integrar um provedor como Groq, implemente esse contrato e registre um perfil com modelo, limites e preços por token. [Contrato do adaptador](../lib/chat-provider.ts) · [Perfis disponíveis](../lib/chat-settings.ts)

Para habilitar o chat local, copie o [`.env.example`](../.env.example) para `.env.local` e preencha o modelo e a credencial. Reinicie o servidor para aplicar a configuração.

| Provedor | `COPILOTO_CHAT_MODEL` | Formato de `COPILOTO_CHAT_CREDENTIAL` |
| --- | --- | --- |
| OpenAI | `gpt-5.4-mini-2026-03-17` | `openai:<chave>` |
| Google Gemini | `gemini-3.5-flash-lite` | `gemini:<chave>` |

O modelo seleciona o adaptador e o perfil de preços. O servidor só consulta o provedor se o prefixo da credencial corresponder ao perfil selecionado. O chat fica indisponível quando falta uma das variáveis, o modelo está fora do catálogo ou o provedor da credencial é incompatível. O painel exibe o nome do modelo quando o chat está configurado.

```sh
pnpm check
pnpm test
pnpm test:olist
```

O GitHub Actions usa uma base sintética pequena para testar o preparo, compilar o app e consultar o painel e as APIs. Os testes unitários usam entradas controladas, inclusive respostas simuladas dos provedores. Após preparar os dados oficiais, `pnpm test:olist` verifica o cenário da demo e reconcilia as bases com as 96.470 entregas elegíveis.

O avaliador do chat histórico calcula o gabarito a partir das datas em `data/deliveries.json`, independentemente das respostas da API. Verifica texto, recorte, total, amostra de pedidos, cobertura e ambiguidade. A execução sem `--url` imprime o gabarito. Com `--url` e o chat configurado, envia oito perguntas. Para uma URL remota, aguarda 62 segundos entre os dois grupos. O parâmetro aceita a URL base e a URL terminada em `/copiloto`. [Avaliador do chat histórico](../scripts/evaluate_chat.py)

```sh
uv run --locked python scripts/evaluate_chat.py
uv run --locked python scripts/evaluate_chat.py --url http://127.0.0.1:3000
```

### Avaliação do chat de gestão

O [roteiro de avaliação](../scripts/evaluate_management_chat.py) calcula o gabarito a partir das datas em `data/management.json`. Usa o recorte inicial da demo para testar a variação da taxa geral, a rota com maior alta entre as que tiveram pelo menos 30 entregas em cada período e a mediana das etapas de SP → CE.

```sh
uv run --locked python scripts/evaluate_management_chat.py
uv run --locked python scripts/evaluate_management_chat.py --url http://127.0.0.1:3000
```

Sem `--url`, o script imprime o gabarito. Com a URL, faz três chamadas ao chat e confere os números, os filtros e a amostra. Em seguida, consulta a API da tabela com o recorte devolvido pelo chat e compara o total e os três primeiros pedidos com o gabarito. [Registro da rodada na demo pública](avaliacao-chat-gestao.json)

Ao trocar de provedor ou modelo, rode a avaliação com o novo perfil em um ambiente de prévia. Compare respostas e recortes com o mesmo gabarito e registre latência e custo por consulta.

## Extensão local com RAG

A extensão local tem configuração própria. Ela usa modelos da OpenAI para recuperar definições do glossário por embeddings e formular a resposta. Os números históricos vêm de `/api/indicadores`. A saída inclui as seções citadas, o recorte do indicador e a sequência de consultas. [Script da extensão](../scripts/copiloto_rag.py) · [Glossário](glossario-entregas.md)

Com o painel local em execução e o ambiente Python preparado, configure `OPENAI_API_KEY`. Estes comandos fazem chamadas à API da OpenAI.

```sh
uv run --locked python scripts/copiloto_rag.py "O que conta como atraso e quantas entregas atrasaram em Goiás em junho de 2018?"
uv run --locked python scripts/evaluate_copiloto_rag.py --output avaliacao-local.json
```

Use `--url` para apontar para a URL base da API ou para a página terminada em `/copiloto`. No primeiro comando, `--uf` e `--mes` definem o recorte inicial. Ao salvar nova avaliação, indique um caminho que ainda não existe. O registro de 16/11/2026 documenta seis casos aprovados, incluindo consulta ao glossário e à API, esclarecimentos, cobertura e indisponibilidade. [Registro da avaliação](avaliacao-copiloto-rag.json)

## Publicação e orçamento

Gere as bases antes do deploy. O envio pela CLI inclui os dois JSONs derivados e exclui o ZIP original. Se optar por uma integração Git, gere as bases antes de executar o build, pois os JSONs ficam fora do Git. No primeiro uso da CLI, autentique-se e vincule o clone a um projeto da sua conta. [Arquivos enviados no deploy](../.vercelignore)

Configure `COPILOTO_CHAT_MODEL` e `COPILOTO_CHAT_CREDENTIAL` nas variáveis de ambiente da Vercel antes de fazer o deploy. Marque `COPILOTO_CHAT_CREDENTIAL` como sensível. O chat em modo de produção, inclusive em `pnpm start` local, também requer `COPILOTO_PUBLIC_CHAT=enabled` e Blob privada com acesso configurado. O contador indisponível bloqueia novas chamadas ao provedor.

```sh
pnpm dlx vercel link
pnpm dlx vercel deploy --prod --skip-domain
pnpm dlx vercel promote <id-do-deploy>
```

Promova o deploy depois de conferi-lo.

- O teto do servidor é de **US$ 5 por mês civil em UTC**. Cada chamada reserva o custo máximo antes de consultar o modelo. Quando a API retorna o uso, o servidor ajusta a reserva ao custo contabilizado. Uma resposta incerta conserva a reserva. Uma troca de provedor preserva o saldo do mês. [Escrita condicional no Vercel Blob](https://vercel.com/docs/vercel-blob#conditional-writes)
- A regra de firewall de produção limita `POST /api/chat` a cinco requisições por IP em uma janela fixa de 60 segundos, com resposta `429` acima do limite. [Rate limiting na Vercel](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)
