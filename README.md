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

**No chat da demo**, o modelo configurado recebe a pergunta, os filtros do painel e um histórico curto de perguntas. Ele seleciona a consulta. O servidor calcula a resposta na base tratada da Olist (`data/management.json`), com as mesmas regras de pontualidade do painel. Quando há pedidos associados à resposta, o chat mostra uma amostra e permite abrir a tabela no mesmo recorte.

**Na extensão em Python**, executada localmente pela linha de comando, o RAG recupera trechos do glossário por similaridade semântica com embeddings. O glossário fornece definições, como o que conta como atraso. A API de indicadores (`/api/indicadores`) fornece os números, e a resposta pode citar as seções consultadas. [Ver o glossário](docs/glossario-entregas.md)

## Arquitetura

CSV da Olist → tratamento em Python → bases JSON → painel e consultas no servidor.

| Camada | Uso no projeto |
| --- | --- |
| **Dados e análise** | Python, pandas, Matplotlib e Jupytext para preparar as bases e reproduzir a EDA. |
| **Painel e APIs** | Next.js, React e TypeScript para navegação, filtros e cálculo dos indicadores no servidor. |
| **IA do chat** | Adaptadores de modelos de linguagem para interpretar a pergunta e selecionar a consulta. O provedor e o modelo são configuráveis. |
| **Infraestrutura** | Vercel para hospedar o app e Vercel Blob para armazenar o contador de gastos do chat. |

## Validação

A comparação de períodos, o ranking e o diagnóstico por rota são verificados com resultados de referência calculados a partir da Olist. A avaliação do chat confere a resposta, o recorte e o total de pedidos, e compara a amostra devolvida com a tabela. O GitHub Actions compila o painel e confere as APIs com dados sintéticos. [Método e registro da avaliação](docs/guia-tecnico.md#avaliação-do-chat-de-gestão)

## Rodar localmente

Use Node.js 24, pnpm 11 e uv. Rode os comandos na raiz do clone e abra `http://localhost:3000/copiloto`.

```sh
uv sync --locked --python 3.12
uv run --locked python scripts/prepare_data.py
pnpm install --frozen-lockfile
pnpm dev
```

O preparo usa o ZIP em `data/raw/olist.zip` e gera as duas bases do painel. Se o arquivo estiver ausente, o script tenta baixar a **versão 2** da Olist no Kaggle e salva o ZIP nesse caminho. Caso o download falhe, salve ali o arquivo original e repita o preparo. [Fonte da Olist e detalhes do preparo](docs/guia-tecnico.md#preparação-dos-dados-e-reprodução-da-eda)

Para habilitar o chat local, copie o `.env.example` para `.env.local` e preencha o modelo e a credencial do provedor. [Exemplo de configuração](.env.example) · [Configuração e testes do chat](docs/guia-tecnico.md#configuração-e-testes-do-chat)

### Reproduzir a EDA

Depois de instalar as dependências e preparar os dados com os dois comandos `uv` acima, rode na raiz do clone.

```sh
uv run --locked python -m jupytext --from py:percent --to notebook --set-kernel python3 --execute notebooks/eda_entregas.py
```

A fonte é `notebooks/eda_entregas.py`. O comando recria e executa o `.ipynb` a partir dela. Para editar ou revisar notebooks com o Codex, abra o clone e selecione `$jupytext-notebooks` do repositório. [Skill Jupytext do projeto](.agents/skills/jupytext-notebooks/SKILL.md)

O guia técnico descreve a preparação dos dados, as APIs, a configuração do RAG local e a publicação. [Guia técnico](docs/guia-tecnico.md)
