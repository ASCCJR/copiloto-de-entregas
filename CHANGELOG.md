# Histórico de mudanças

## 2 de dezembro de 2026

- Skill Jupytext versionada para edição e validação de notebooks. [Skill do projeto](.agents/skills/jupytext-notebooks/SKILL.md)
- O diagnóstico de rota informa quando as duas janelas estão sem entregas elegíveis.
- Instruções completas para reproduzir o painel e a EDA a partir do clone. O preparo reutiliza ou guarda o ZIP da Olist e a EDA reconcilia as duas bases.
- Verificação do preparo, do build e das APIs com dados sintéticos no GitHub Actions, além de um teste separado com a Olist.
- A raiz abre o Copiloto. As APIs tratam a ausência das bases, o painel sinaliza janelas com cobertura parcial e o chat permite tentar novamente após falhas temporárias.
- Avaliadores aceitam a URL completa da demo, e duas dependências indiretas receberam correções de segurança.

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
