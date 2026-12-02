# %% [markdown]
# # Pontualidade das entregas da Olist
#
# Como os dados brutos se transformam nos indicadores do Copiloto? Esta análise
# verifica a junção entre pedidos e clientes, explica as exclusões e investiga a
# diferença entre classificar regiões por volume e por taxa de atraso.
#
# **Fonte** · [Brazilian E-Commerce Public Dataset by Olist](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce).
# **Unidade** · Um pedido. A UF é a do comprador e o mês é o da entrega efetiva.
# **Prazo** · Diferença em dias corridos entre a data efetiva e a prometida.
# Dia zero e valores negativos contam como entregas no prazo.

# %%
import sys
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import matplotlib.pyplot as plt
import pandas as pd
from IPython.display import Image, display
from matplotlib.ticker import FuncFormatter, PercentFormatter

current_dir = Path.cwd()
root = next(
    (folder for folder in (current_dir, *current_dir.parents)
     if (folder / "scripts" / "prepare_data.py").is_file()),
    None,
)
if root is None:
    raise FileNotFoundError("Execute a EDA na raiz do clone seguindo o README.")
archive_path = root / "data" / "raw" / "olist.zip"
if not archive_path.is_file():
    raise FileNotFoundError(
        "Na raiz do clone, execute uv run --locked python scripts/prepare_data.py "
        "ou salve o ZIP original da Olist em data/raw/olist.zip."
    )

sys.path.insert(0, str(root))
from scripts.prepare_data import prepare
from scripts.prepare_management_data import prepare_management

BLUE = "#206387"
ORANGE = "#AB4529"
GRAY = "#586675"

plt.rcParams.update({
    "font.family": "DejaVu Sans",
    "font.size": 11,
    "axes.spines.top": False,
    "axes.spines.right": False,
    "axes.titleweight": "bold",
    "axes.axisbelow": True,
    "grid.color": "#DCE3E8",
    "grid.linewidth": 0.7,
})
pd.set_option("display.max_rows", 32)
pd.set_option("display.max_colwidth", 72)


def integer(value):
    return f"{int(value):,}".replace(",", ".")


def decimal(value, places=1):
    return f"{value:.{places}f}".replace(".", ",")


def percentage(value):
    return "—" if pd.isna(value) else f"{decimal(value, 2)}%"


def show_figure(figure, description, table):
    with BytesIO() as png:
        figure.savefig(png, format="png", dpi=130, bbox_inches="tight", facecolor="white")
        plt.close(figure)
        display(Image(data=png.getvalue(), width=880, alt=description))
    print(description)
    display(table)


def counts_axis(axis, horizontal=False):
    target = axis.xaxis if horizontal else axis.yaxis
    target.set_major_formatter(FuncFormatter(lambda value, _: integer(value)))
    axis.grid(axis="x" if horizontal else "y")

# %% [markdown]
# ## Base original e reconciliação
#
# A junção parte dos pedidos e valida que cada `customer_id` encontra no máximo
# um cliente. O painel considera pedidos com status `delivered`, UF identificada
# e ambas as datas de entrega preenchidas.

# %%
payload = archive_path.read_bytes()
order_columns = [
    "order_id", "customer_id", "order_status", "order_purchase_timestamp",
    "order_delivered_customer_date", "order_estimated_delivery_date",
]
with ZipFile(BytesIO(payload)) as archive:
    with archive.open("olist_orders_dataset.csv") as file:
        orders = pd.read_csv(file, usecols=order_columns, dtype="string", keep_default_na=False)
    with archive.open("olist_customers_dataset.csv") as file:
        customers = pd.read_csv(
            file, usecols=["customer_id", "customer_state"], dtype="string", keep_default_na=False,
        )

assert orders["order_id"].is_unique and orders["order_id"].ne("").all()
assert customers["customer_id"].is_unique and customers["customer_id"].ne("").all()
joined = orders.merge(customers, on="customer_id", how="left", validate="many_to_one", indicator=True)
assert len(joined) == len(orders)

delivered_status = joined["order_status"].eq("delivered")
has_state = joined["customer_state"].fillna("").ne("")
has_actual = joined["order_delivered_customer_date"].ne("")
has_promise = joined["order_estimated_delivery_date"].ne("")
eligible = joined.loc[delivered_status & has_state & has_actual & has_promise].copy()
for column in ["order_delivered_customer_date", "order_estimated_delivery_date"]:
    eligible[column] = pd.to_datetime(eligible[column].str[:10], format="%Y-%m-%d")
eligible = eligible.rename(columns={
    "customer_state": "uf", "order_delivered_customer_date": "actual",
    "order_estimated_delivery_date": "promised",
})
eligible["days"] = (eligible["actual"] - eligible["promised"]).dt.days
eligible["month"] = eligible["actual"].dt.strftime("%Y-%m")
eligible["late"] = eligible["days"].gt(0)

# Recalcula pela implementação de produção, em memória e a partir do mesmo ZIP.
prepared = prepare(payload)
reconciled = eligible.sort_values(["actual", "order_id"], ascending=False).assign(
    promised=lambda frame: frame["promised"].dt.strftime("%Y-%m-%d"),
    actual=lambda frame: frame["actual"].dt.strftime("%Y-%m-%d"),
)
assert len(orders) == prepared["sourceOrders"]
assert reconciled[["order_id", "uf", "promised", "actual", "days"]].values.tolist() == prepared["deliveries"]

first_day = eligible["actual"].min().strftime("%d/%m/%Y")
last_day = eligible["actual"].max().strftime("%d/%m/%Y")
late_orders = eligible.loc[eligible["late"], "days"]
print(
    f"De {integer(len(orders))} pedidos, {integer(len(eligible))} entraram no painel. "
    f"Entre {first_day} e {last_day}, {integer(len(late_orders))} chegaram após a data prometida "
    f"({percentage(100 * len(late_orders) / len(eligible))} das entregas elegíveis)."
)
print(f"SHA-256 do ZIP · {prepared['archiveSha256']}")
print("Todas as tuplas de entrega coincidem com a saída de prepare_data.py.")

# %% [markdown]
# ## Exclusões e qualidade das datas
#
# Cada pedido excluído recebe o **primeiro** motivo aplicável na ordem abaixo.
# Isso permite somar as categorias sem contar o mesmo pedido duas vezes.

# %%
exclusion_counts = pd.Series({
    "Status diferente de entregue": (~delivered_status).sum(),
    "UF ausente": (delivered_status & ~has_state).sum(),
    "Data real ausente": (delivered_status & has_state & ~has_actual).sum(),
    "Data prometida ausente": (delivered_status & has_state & has_actual & ~has_promise).sum(),
}, name="Pedidos")
excluded = int(exclusion_counts.sum())
assert excluded + len(eligible) == len(orders)
exclusions = exclusion_counts.rename_axis("Primeiro motivo").reset_index()
exclusions["% dos pedidos"] = exclusions["Pedidos"] / len(orders) * 100

fig, ax = plt.subplots(figsize=(9.6, 3.1), layout="constrained")
bars = ax.barh(exclusions["Primeiro motivo"], exclusions["Pedidos"], color=GRAY)
ax.invert_yaxis()
ax.set_title("Pedidos excluídos por motivo")
ax.set_xlabel("Pedidos")
ax.set_xlim(0, exclusions["Pedidos"].max() * 1.2)
ax.bar_label(bars, labels=exclusions["Pedidos"].map(integer), padding=5)
counts_axis(ax, horizontal=True)
show_figure(
    fig,
    f"Foram excluídos {integer(excluded)} de {integer(len(orders))} pedidos "
    f"({percentage(excluded / len(orders) * 100)}). "
    f"O motivo mais frequente foi {exclusion_counts.idxmax().lower()}, "
    f"com {integer(exclusion_counts.max())} pedidos.",
    exclusions.assign(**{
        "Pedidos": exclusions["Pedidos"].map(integer),
        "% dos pedidos": exclusions["% dos pedidos"].map(percentage),
    }),
)

# %%
purchased = pd.to_datetime(eligible["order_purchase_timestamp"].str[:10], format="%Y-%m-%d", errors="coerce")
integrity_checks = pd.DataFrame({
    "Checagem": [
        "Pedidos sem correspondência no cadastro de clientes",
        "Entregas elegíveis com data de compra ausente ou inválida",
        "Entregas elegíveis com data real anterior à compra",
        "Entregas elegíveis com data prometida anterior à compra",
    ],
    "Registros": [
        (joined["_merge"] != "both").sum(),
        purchased.isna().sum(),
        eligible["actual"].lt(purchased).sum(),
        eligible["promised"].lt(purchased).sum(),
    ],
})
display(integrity_checks)
print("A elegibilidade do painel segue os critérios da primeira seção.")

# %% [markdown]
# ## Gravidade dos atrasos
#
# As faixas do gráfico abrangem todos os atrasos, inclusive a cauda acima de 30
# dias. A mediana e o percentil 90 são calculados apenas entre os pedidos atrasados.

# %%
bands = pd.cut(
    late_orders, bins=[0, 3, 7, 14, 30, float("inf")],
    labels=["1–3", "4–7", "8–14", "15–30", "31 ou mais"],
)
severity = bands.value_counts(sort=False).rename_axis("Dias de atraso").reset_index(name="Entregas")
severity["% dos atrasos"] = severity["Entregas"] / len(late_orders) * 100
assert severity["Entregas"].sum() == len(late_orders)
over_week = late_orders.gt(7).sum()
top_band = severity.loc[severity["Entregas"].idxmax()]

fig, ax = plt.subplots(figsize=(8.5, 3.6), layout="constrained")
bars = ax.bar(severity["Dias de atraso"], severity["Entregas"], color=ORANGE, width=0.62)
ax.set(title="Quanto duraram os atrasos", xlabel="Faixa em dias corridos", ylabel="Entregas atrasadas")
ax.set_ylim(0, severity["Entregas"].max() * 1.17)
ax.bar_label(bars, labels=severity["Entregas"].map(integer), padding=4)
counts_axis(ax)
show_figure(
    fig,
    f"Entre {integer(len(late_orders))} entregas atrasadas, a faixa mais frequente foi "
    f"{top_band['Dias de atraso']} dias, com {integer(top_band['Entregas'])} entregas. "
    f"A mediana foi de {decimal(late_orders.median())} dias "
    f"e o percentil 90 foi de {decimal(late_orders.quantile(0.9))} dias. "
    f"Passaram de 7 dias {integer(over_week)} entregas ({percentage(over_week / len(late_orders) * 100)} dos atrasos).",
    severity.assign(**{
        "Entregas": severity["Entregas"].map(integer),
        "% dos atrasos": severity["% dos atrasos"].map(percentage),
    }),
)

# %% [markdown]
# ## Cobertura ao longo do tempo
#
# O volume mensal indica quantas entregas sustentam a taxa daquele mês.
# Meses de ponta podem ter cobertura parcial. Um mês sem entregas elegíveis
# fica com taxa indefinida e aparece como lacuna na linha.

# %%
def delay_metrics(frame, group):
    metrics = frame.groupby(group, sort=True)["late"].agg(delivered="size", late="sum")
    metrics["rate"] = metrics["late"] / metrics["delivered"] * 100
    return metrics


def metrics_table(metrics, index_name):
    return metrics.rename_axis(index_name).reset_index().assign(
        delivered=lambda frame: frame["delivered"].map(integer),
        late=lambda frame: frame["late"].map(integer),
        rate=lambda frame: frame["rate"].map(percentage),
    ).rename(columns={"delivered": "Entregas", "late": "Atrasos", "rate": "Taxa de atraso"})


all_months = pd.period_range(eligible["month"].min(), eligible["month"].max(), freq="M").astype(str)
monthly = delay_metrics(eligible, "month").reindex(all_months)
monthly[["delivered", "late"]] = monthly[["delivered", "late"]].fillna(0)
largest_month = monthly["delivered"].idxmax()
highest_rate = monthly["rate"].max()
highest_rate_months = monthly.loc[monthly["rate"].eq(highest_rate)]
peak_details = ", ".join(
    f"{month} ({integer(row.late)} atrasos em {integer(row.delivered)} entregas)"
    for month, row in highest_rate_months.iterrows()
)
uf_count = eligible["uf"].nunique()
observed_uf_months = eligible[["uf", "month"]].drop_duplicates().shape[0]
print(
    f"A base tem {integer(uf_count)} UFs e {integer(len(monthly))} meses de calendário. "
    f"Das {integer(uf_count * len(monthly))} combinações de UF e mês, "
    f"{integer(uf_count * len(monthly) - observed_uf_months)} ficaram sem entregas elegíveis."
)

fig, axes = plt.subplots(2, 1, sharex=True, figsize=(9.8, 5.6), layout="constrained")
fig.suptitle("Entregas e atrasos por mês no Brasil", fontsize=15, fontweight="bold")
axes[0].bar(monthly.index, monthly["delivered"], color=BLUE, width=0.7)
axes[0].set_ylabel("Entregas elegíveis")
counts_axis(axes[0])
axes[1].plot(monthly.index, monthly["rate"], "o-", color=ORANGE, linewidth=1.9, markersize=4)
axes[1].set(ylabel="Taxa de atraso", xlabel="Mês da entrega efetiva", ylim=(0, None))
axes[1].yaxis.set_major_formatter(PercentFormatter(100, decimals=0))
axes[1].grid(axis="y")
axes[1].set_xticks(monthly.index[::3], labels=monthly.index[::3], rotation=35, ha="right")
show_figure(
    fig,
    f"No Brasil, {largest_month} teve mais entregas elegíveis ({integer(monthly.at[largest_month, 'delivered'])}). "
    f"A maior taxa foi de {percentage(highest_rate)} e ocorreu em {peak_details}.",
    metrics_table(monthly, "Mês"),
)

# %% [markdown]
# ## Volume e taxa por UF
#
# O volume ajuda a localizar onde se concentraram mais ocorrências. A taxa
# expressa a frequência do atraso no recorte. A tabela preserva o denominador
# de cada UF para interpretar os dois rankings.

# %%
states = delay_metrics(eligible, "uf")
by_volume = states.nlargest(5, "late")
by_rate = states.nlargest(5, "rate")
shown_states = by_volume.index.union(by_rate.index, sort=False)

fig, axes = plt.subplots(1, 2, figsize=(9.8, 3.5), layout="constrained")
volume_bars = axes[0].barh(by_volume.index, by_volume["late"], color=BLUE)
axes[0].invert_yaxis()
axes[0].set(title="Mais atrasos", xlabel="Entregas atrasadas", xlim=(0, by_volume["late"].max() * 1.24))
axes[0].bar_label(volume_bars, labels=by_volume["late"].map(integer), padding=4)
counts_axis(axes[0], horizontal=True)
rate_bars = axes[1].barh(by_rate.index, by_rate["rate"], color=ORANGE)
axes[1].invert_yaxis()
axes[1].set(title="Maior taxa de atraso", xlabel="% de entregas elegíveis", xlim=(0, by_rate["rate"].max() * 1.26))
axes[1].xaxis.set_major_formatter(PercentFormatter(100, decimals=0))
axes[1].bar_label(rate_bars, labels=by_rate["rate"].map(percentage), padding=4)
axes[1].grid(axis="x")

volume_uf, rate_uf = by_volume.index[0], by_rate.index[0]
show_figure(
    fig,
    f"{volume_uf} liderou em volume, com {integer(states.at[volume_uf, 'late'])} atrasos "
    f"em {integer(states.at[volume_uf, 'delivered'])} entregas. "
    f"{rate_uf} liderou em taxa, com {percentage(states.at[rate_uf, 'rate'])} "
    f"({integer(states.at[rate_uf, 'late'])} em {integer(states.at[rate_uf, 'delivered'])}). "
    f"Os rankings cobrem {integer(uf_count)} UFs no histórico inteiro.",
    metrics_table(states.loc[shown_states], "UF"),
)

# %% [markdown]
# ## Como os dados chegam à visão de gestão
#
# A visão de gestão usa a mesma população elegível e acrescenta data de compra,
# data de coleta, UF do vendedor e nota quando disponível. Seu filtro agrupa
# pela data da compra. As séries mensais acima agrupam pela entrega efetiva.
#
# O exemplo compara as duas janelas de compra da demo e abre o recorte para
# SP → CE. A tabela conserva o total de entregas que sustenta cada taxa.

# %%
management = prepare_management(payload, prepared["deliveries"])
projection = {
    order_id: [order_id, destination, promised, actual, days]
    for order_id, _, destination, _, _, promised, actual, days, _ in management["orders"]
}
assert management["archiveSha256"] == prepared["archiveSha256"]
assert len(projection) == len(management["orders"])
assert projection == {delivery[0]: delivery for delivery in prepared["deliveries"]}
print(f"A visão de gestão preserva as {integer(len(projection))} entregas elegíveis do mesmo ZIP.")

management_periods = pd.DataFrame(
    [(origin, destination, bought, days) for _, origin, destination, bought, _, _, _, days, _ in management["orders"]],
    columns=["Origem", "Destino", "Compra", "Dias de atraso"],
)
management_periods["Compra"] = pd.to_datetime(management_periods["Compra"], format="%Y-%m-%d")
current_start, current_end = pd.Timestamp("2018-01-04"), pd.Timestamp("2018-01-31")
previous_end = current_start - pd.Timedelta(days=1)
previous_start = previous_end - (current_end - current_start)

examples = []
for label, scope in [
    ("Brasil", management_periods),
    ("SP → CE", management_periods.loc[management_periods["Origem"].eq("SP") & management_periods["Destino"].eq("CE")]),
]:
    for window, start, end in [
        ("Anterior", previous_start, previous_end),
        ("Selecionado", current_start, current_end),
    ]:
        orders_in_period = scope.loc[scope["Compra"].between(start, end)]
        total = len(orders_in_period)
        delayed = orders_in_period["Dias de atraso"].gt(0).sum()
        examples.append({
            "Recorte": label,
            "Período": window,
            "Compras": f"{start:%d/%m/%Y} a {end:%d/%m/%Y}",
            "Entregas": integer(total),
            "Atrasos": integer(delayed),
            "Taxa de atraso": percentage(100 * delayed / total) if total else "—",
        })
display(pd.DataFrame(examples))

# %% [markdown]
# A análise mede pontualidade entre pedidos entregues com as datas necessárias.
# Ela cobre a geografia do comprador e o histórico observado. Os indicadores
# descrevem diferenças entre recortes. Identificar causas ou prever novos atrasos
# exigiria outra análise e variáveis adequadas.
