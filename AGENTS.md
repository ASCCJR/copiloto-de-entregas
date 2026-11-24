# Copiloto de Entregas

- Use o `README.md` para localizar os comandos e entender o fluxo do projeto.
- Edite `notebooks/eda_entregas.py` e use o comando do README para gerar o notebook executado. Use a skill pessoal `$jupytext-notebooks` quando estiver disponível.

## Dados da Olist

- Analise os CSVs originais de pedidos e clientes em `data/raw/olist.zip`. Valide a junção por `customer_id`, preserve uma linha por pedido e quantifique os motivos de exclusão.
- Considere elegíveis os pedidos com status `delivered`, UF do comprador identificada e datas real e prometida preenchidas. Meça o atraso em dias corridos e inclua o total de entregas elegíveis ao comparar taxas.
- A consulta histórica da EDA e as APIs de entrega agrupam pelo mês da entrega real. A visão de gestão seleciona pedidos pela data da compra e usa períodos inclusivos de igual duração. A rota combina a UF do vendedor e a UF do comprador.
- Reconcilie as entregas elegíveis com a saída de `scripts/prepare_data.py` para o mesmo ZIP. O script gera `data/deliveries.json` e `data/management.json`. Se a análise indicar uma mudança de regra, registre as divergências e verifique o efeito no painel, nas APIs e no chat.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
