# Copiloto de Entregas

Painel de operação que usa o histórico da Olist para comparar a pontualidade das entregas, priorizar rotas e conferir os pedidos por trás dos indicadores.

**[Abrir a demo do Copiloto](https://portfolio-antonio-sergio.vercel.app/copiloto)** · [Ver o notebook da EDA](notebooks/eda_entregas.ipynb)

![Diagnóstico de SP para CE na demo. A taxa subiu de 1,9% para 14,3% e a mediana de coleta até a entrega passou de 15 para 17 dias.](docs/imagens/copiloto-diagnostico-sp-ce.jpg)

## Problema de negócio

Quando a taxa de atraso sobe, a operação precisa saber quais rotas investigar primeiro. O volume aponta onde houve mais ocorrências. A taxa mostra a frequência dos atrasos entre as entregas elegíveis. Avaliar os dois números juntos dá contexto à decisão.

## Um caso na demo

No recorte inicial, a taxa de atraso subiu **0,3 ponto percentual**.

| | Período anterior | Período selecionado |
| --- | ---: | ---: |
| Compras | 07/12/2017 a 03/01/2018 | 04/01/2018 a 31/01/2018 |
| Atrasos | 249 em 4.438 entregas | 389 em 6.578 entregas |
| Taxa de atraso | **5,6%** | **5,9%** |

1. No ranking, abra **SP → CE**, a rota com maior alta entre as que tiveram ao menos 30 entregas em cada período. Os atrasos passaram de **1 em 54** para **8 em 56**.
2. Em **Tempo por etapa**, selecione **Mediana**. De coleta até a entrega, o tempo passou de **15 para 17 dias**.
3. Abra os pedidos atrasados dessa rota na tabela. Para consultar o mesmo recorte no chat, experimente perguntar **“Como mudou a mediana de coleta até a entrega na rota de SP para CE?”**

## Minha contribuição

Neste projeto pessoal, defini o fluxo de investigação por período e rota, com acesso aos pedidos que sustentam os indicadores. Organizei a análise exploratória em um notebook reproduzível e reuni painel e chat na mesma demo.

## Dados e análise exploratória

Dos **99.441 pedidos** da Olist, **96.470** eram elegíveis. São pedidos entregues, com UF do comprador e datas prometida e efetiva preenchidas. A análise valida a junção de pedidos e clientes, conta as exclusões e calcula o atraso em dias corridos. Cada gráfico tem uma descrição e uma tabela de valores geradas a partir dos mesmos dados.

![Dois rankings por UF. São Paulo lidera em volume, com 1.820 atrasos. Alagoas lidera em taxa, com 21,41%.](docs/imagens/olist-volume-e-taxa.png)

No histórico, **São Paulo** teve o maior volume de atrasos (**1.820 em 40.494 entregas**) e **Alagoas** teve a maior taxa (**85 em 397**, ou **21,41%**). A EDA agrupa pelo mês da **entrega efetiva**. O painel de gestão compara janelas de igual duração pela **data da compra**. [Ver a fonte Jupytext](notebooks/eda_entregas.py)

## O que o chat consulta

**Na demo**, o GPT recebe a pergunta, os filtros do painel e um histórico curto de perguntas. Ele escolhe uma consulta à base tratada da Olist (`data/management.json`). Mantive os cálculos no servidor para que painel e chat usem as mesmas regras de pontualidade. Quando a resposta inclui evidências, o chat mostra uma amostra e abre a tabela no mesmo recorte.

**Na extensão em Python**, executada localmente pela linha de comando, o RAG recupera trechos do glossário por similaridade semântica com embeddings. O glossário fornece definições, como o que conta como atraso. A API de indicadores (`/api/indicadores`) fornece os números, e a resposta pode citar as seções consultadas. [Ver o glossário](docs/glossario-entregas.md)

## Arquitetura e validação

CSV da Olist → tratamento em Python → bases JSON → painel e consultas no servidor.

| Tecnologia | Uso no projeto |
| --- | --- |
| Python, pandas, Matplotlib e Jupytext | Preparação dos dados e EDA reproduzível, com o `.py` como fonte do notebook. |
| Next.js, React e TypeScript | Interface, filtros, APIs e cálculo dos indicadores no servidor. |
| OpenAI GPT-5.4 mini | Interpretação de perguntas e seleção da consulta na demo. |
| Vercel e Vercel Blob | Hospedagem e armazenamento do contador de orçamento do chat. |

Em 24/11/2026, o chat da demo passou em **3 de 3 casos de gestão**. O gabarito foi recalculado a partir da Olist. A avaliação conferiu a comparação nacional, a rota com maior alta e a mediana por etapa em SP → CE, além dos filtros, totais e amostras na tabela de pedidos. [Ver o registro da avaliação](docs/avaliacao-chat-gestao.json)

O próximo teste de uso seria medir tempo e acerto ao fazer a mesma investigação em uma planilha e no Copiloto.

## Rodar localmente

Use Node.js 24, pnpm 11 e uv. Rode os comandos na raiz do clone e abra `http://localhost:3000/copiloto`.

```sh
uv sync --locked --python 3.12
uv run --locked python scripts/prepare_data.py
pnpm install --frozen-lockfile
pnpm dev
```

O preparo usa o ZIP em `data/raw/olist.zip` e gera as duas bases do painel. Se o arquivo estiver ausente, o script tenta baixar a **versão 2** da Olist no Kaggle e salva o ZIP nesse caminho. Caso o download falhe, salve ali o arquivo original e repita o preparo. [Fonte da Olist e detalhes do preparo](docs/guia-tecnico.md#preparação-dos-dados-e-reprodução-da-eda)

### Reproduzir a EDA

Depois de instalar as dependências e preparar os dados com os dois comandos `uv` acima, rode na raiz do clone.

```sh
uv run --locked python -m jupytext --from py:percent --to notebook --set-kernel python3 --execute notebooks/eda_entregas.py
```

A fonte é `notebooks/eda_entregas.py`. O comando recria e executa o `.ipynb` a partir dela. Para editar ou revisar notebooks com o Codex, abra o clone e selecione `$jupytext-notebooks` do repositório. [Skill Jupytext do projeto](.agents/skills/jupytext-notebooks/SKILL.md)

A chave de API é necessária para as consultas ao chat e ao RAG. [Configuração, testes e publicação](docs/guia-tecnico.md)
