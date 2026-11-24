# Histórico de mudanças

## 24 de novembro de 2026

- Visão de gestão no Copiloto com comparação de períodos de compra, ranking e diagnóstico por rota, e acesso aos pedidos e ao chat no mesmo recorte.
- Análise exploratória dos CSVs originais da Olist, com conferência da elegibilidade e dos registros usados pelo painel. O [notebook executado](notebooks/eda_entregas.ipynb) acompanha a [fonte Python](notebooks/eda_entregas.py).
- Configuração única para modelo, provedor e preços do chat, com GPT ativo e integração preparada para Gemini.
- README com diagnóstico da rota SP → CE e [avaliação do chat de gestão](docs/avaliacao-chat-gestao.json) na demo pública.
- Checagem de tipos e testes automatizados em push para `main` e em pull requests.

## 18 de novembro de 2026

- Extensão em Python que recupera definições do glossário e consulta a API de indicadores, com [resultados da avaliação](docs/avaliacao-copiloto-rag.json).

## 15 de novembro de 2026

- Painel de pontualidade da Olist com filtros por UF e mês da entrega, gráfico mensal e consulta aos pedidos do recorte.
- Chat com respostas baseadas nos indicadores do servidor, amostras de pedidos e avaliação com gabaritos calculados a partir da base.
