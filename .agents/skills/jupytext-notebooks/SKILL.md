---
name: jupytext-notebooks
description: Crie, edite, execute ou revise notebooks Python em Jupytext py:percent. Use para análises, experimentos e tutoriais reproduzíveis, com gráficos acompanhados de descrições calculadas e tabelas.
---

# Notebooks com Jupytext

## Edição e execução

1. Confira as instruções do projeto, a versão de Python, as dependências e a convenção para publicar o notebook executado. Use o comando de reprodução definido pelo projeto.
2. Edite o `.py` em formato `py:percent`, com `# %%` para código e `# %% [markdown]` para narrativa. Se o notebook só existir em `.ipynb`, converta-o com `python -m jupytext --to py:percent caminho/notebook.ipynb`.
3. Gere o `.ipynb` a partir do `.py` e execute todas as células em um kernel limpo. No ambiente Python do projeto, um comando equivalente é `python -m jupytext --from py:percent --to notebook --set-kernel python3 --execute caminho/notebook.py`. Ajuste o kernel ao ambiente que contém as dependências. A execução usa `nbconvert`.
4. Confira se as células do `.ipynb` correspondem à fonte e têm as saídas da execução. Se faltar dado, dependência ou acesso, identifique o que falta e registre quais saídas ficaram por verificar.

## Figuras legíveis como texto

Derive o gráfico, a descrição e a tabela da mesma seleção ou agregação. Exiba-os na mesma célula, nessa ordem.

- **Gráfico.** Identifique eixos, unidades e séries. Use legenda quando houver séries que precisem ser distinguidas.
- **Descrição calculada.** Inclua as principais comparações, valores, recorte e denominador quando relevantes. Formate os números em execução e reutilize a descrição como texto alternativo quando a biblioteca oferecer esse recurso.
- **Tabela gerada.** Mostre os valores que sustentam a leitura do gráfico em formato legível como texto. Para séries extensas, indique como consultar a série completa.

Confira rótulos, valores, unidades, recortes e arredondamentos nas três saídas. Uma mudança de dados deve atualizar o gráfico, a descrição e a tabela na mesma execução.
