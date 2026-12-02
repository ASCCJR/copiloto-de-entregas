# Copiloto de Entregas

- Siga o [README](README.md) para preparar os dados, executar o painel e reproduzir a EDA em um clone.
- Edite `notebooks/eda_entregas.py` no formato Jupytext `py:percent`. Regenere `notebooks/eda_entregas.ipynb` com o comando do README e confira as saídas do kernel antes de versionar os dois arquivos.
- Derive cada gráfico, a descrição textual e a tabela da mesma seleção ou agregação. Exiba os três na mesma célula e inclua na descrição o recorte, as unidades e o denominador quando forem relevantes.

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
