"""Avalie três perguntas da visão de gestão com gabarito da base Olist."""

import argparse
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta
from fractions import Fraction
import json
from pathlib import Path
from statistics import median
from urllib.error import URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


DATA = Path(__file__).resolve().parents[1] / "data" / "management.json"
START, END = date(2018, 1, 4), date(2018, 1, 31)
DAY = timedelta(days=1)
MIN_VOLUME = 30
PANEL = {
    "start": START.isoformat(), "end": END.isoformat(),
    "origin": "", "destination": "", "status": "late", "sort": "recent", "minDelay": 0,
}


@dataclass(frozen=True)
class Case:
    name: str
    question: str
    text: tuple[str, ...]
    view: dict
    rows: list


def decimal_pt(value):
    tenths = (abs(Fraction(value)) * 10 + Fraction(1, 2)) // 1
    whole, remainder = divmod(tenths, 10)
    sign = "-" if value < 0 else ""
    return f"{sign}{whole},{remainder}" if remainder else f"{sign}{whole}"


def integer_pt(value):
    return f"{value:,}".replace(",", ".")


def late_rate(rows):
    return Fraction(100 * sum(row[7] > 0 for row in rows), len(rows))


def counts_and_rate(rows):
    late = sum(row[7] > 0 for row in rows)
    delivered = len(rows)
    delay_label = "atraso" if late == 1 else "atrasos"
    delivery_label = "entrega" if delivered == 1 else "entregas"
    rate = decimal_pt(Fraction(100 * late, delivered))
    return f"{integer_pt(late)} {delay_label} em {integer_pt(delivered)} {delivery_label} ({rate}%)"


def changes_in_points(current, previous):
    delta = late_rate(current) - late_rate(previous)
    return f"{'+' if delta > 0 else ''}{decimal_pt(delta)} p.p."


def routes_in(rows):
    routes = defaultdict(list)
    for row in rows:
        routes[tuple(row[1:3])].append(row)
    return routes


def stage_medians(rows):
    stages = [(date.fromisoformat(purchased), date.fromisoformat(collected), date.fromisoformat(delivered))
              for _, _, _, purchased, collected, _, delivered, _, _ in rows
              if collected and purchased <= collected <= delivered]
    return (
        len(stages),
        decimal_pt(median((collected - purchased).days for purchased, collected, _ in stages)),
        decimal_pt(median((delivered - collected).days for _, collected, delivered in stages)),
    )


def make_cases(rows):
    # The previous window has the same number of inclusive purchase dates as the current one.
    previous_start, previous_end = START - (END - START + DAY), START - DAY
    previous_dates = f"{previous_start:%d/%m/%Y} a {previous_end:%d/%m/%Y}"
    current, previous = [], []
    for row in rows:
        purchased = date.fromisoformat(row[3])
        if START <= purchased <= END:
            current.append(row)
        elif previous_start <= purchased <= previous_end:
            previous.append(row)

    current_routes, previous_routes = routes_in(current), routes_in(previous)
    eligible_routes = [
        route for route in current_routes.keys() & previous_routes.keys()
        if min(len(current_routes[route]), len(previous_routes[route])) >= MIN_VOLUME
    ]
    winner = min(eligible_routes, key=lambda route: (
        late_rate(previous_routes[route]) - late_rate(current_routes[route]), -len(current_routes[route]), route,
    ))
    current_winner, previous_winner = current_routes[winner], previous_routes[winner]
    current_stages = current_routes["SP", "CE"]
    previous_sample, previous_purchase, previous_delivery = stage_medians(previous_routes["SP", "CE"])
    current_sample, current_purchase, current_delivery = stage_medians(current_stages)

    def case(name, question, text, cohort, **filters):
        view = dict(PANEL, **filters)
        orders = [row for row in cohort if view["status"] == "all" or row[7] > 0]
        orders.sort(key=lambda row: (row[3], row[0]), reverse=True)
        if view["sort"] == "delay":
            orders.sort(key=lambda row: row[7], reverse=True)
        return Case(name, question, text, view, orders)

    return (
        case(
            "Taxa de atraso entre períodos", "Como a taxa de atraso mudou em relação ao período anterior?",
            (f"Foram {counts_and_rate(current)}, ante {counts_and_rate(previous)} de {previous_dates}.",
             f"Variação de {changes_in_points(current, previous)}"),
            current, sort="delay",
        ),
        case(
            "Rota com maior alta", "Qual rota teve a maior alta na taxa de atraso?",
            (f"{winner[0]} → {winner[1]} teve a maior alta ({changes_in_points(current_winner, previous_winner)}).",
             f"Foram {counts_and_rate(current_winner)}, ante {counts_and_rate(previous_winner)} de {previous_dates}."),
            current_winner, origin=winner[0], destination=winner[1], sort="delay",
        ),
        case(
            "Mediana por etapa em SP → CE",
            "Como mudou a mediana de coleta até a entrega na rota de SP para CE?",
            ("SP → CE", "Pela mediana",
             f"compra até coleta passou de {previous_purchase} dias para {current_purchase} dias",
             f"coleta até entrega de {previous_delivery} dias para {current_delivery} dias",
             f"Amostra de {previous_sample} e {current_sample} pedidos"),
            current_stages, origin="SP", destination="CE", status="all",
        ),
    )


def fetch_json(request):
    with urlopen(request, timeout=40) as response:
        payload = json.load(response)
    if not isinstance(payload, dict):
        raise ValueError("A API devolveu uma resposta fora do formato esperado.")
    return payload


def run_case(base, case):
    try:
        request = Request(f"{base}/api/chat", method="POST", headers={"Content-Type": "application/json"},
                          data=json.dumps({"question": case.question, "view": PANEL, "minVolume": MIN_VOLUME,
                                           "history": []}).encode())
        response = fetch_json(request)
    except (URLError, TimeoutError, ValueError) as error:
        return {"falhas": [str(error)]}

    answer = response.get("answer")
    failures = []
    if not isinstance(answer, str) or any(part not in answer for part in case.text):
        failures.append("resposta numérica ou explicação divergente")

    evidence = response.get("evidence")
    if not isinstance(evidence, dict) or evidence.get("view") != case.view:
        failures.append("recorte dos pedidos divergente")
        return {"resposta": answer, "falhas": failures}
    if evidence.get("total") != len(case.rows) or evidence.get("orders") != case.rows[:3]:
        failures.append("total ou amostra dos pedidos no chat divergente")

    query = urlencode(evidence["view"])
    try:
        table = fetch_json(f"{base}/api/pedidos-gestao?{query}")
    except (URLError, TimeoutError, ValueError) as error:
        failures.append(f"falha ao abrir os pedidos do recorte. {error}")
    else:
        table_rows = table.get("orders")
        if (table.get("total") != len(case.rows) or not isinstance(table_rows, list)
                or table_rows[:3] != case.rows[:3]):
            failures.append("total ou amostra da tabela divergente")
    return {"resposta": answer, "falhas": failures}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", help="URL do Copiloto. Sem URL, apenas calcula o gabarito.")
    args = parser.parse_args()
    if not DATA.is_file():
        parser.error("Gere data/management.json com scripts/prepare_data.py.")
    data = json.loads(DATA.read_bytes())
    # Recalculate the reference delay from its two dates instead of reading the served metric.
    rows = [
        [*row[:7], (date.fromisoformat(row[6]) - date.fromisoformat(row[5])).days, row[8]]
        for row in data["orders"]
    ]
    cases = make_cases(rows)
    print(json.dumps({"entregas_base": len(rows), "sha256_arquivo_olist": data["archiveSha256"]}), flush=True)
    base_url = args.url.rstrip("/").removesuffix("/copiloto") if args.url else None
    failures = 0
    for case in cases:
        result = {"caso": case.name, "pergunta": case.question, "gabarito": case.text,
                  "recorte_esperado": case.view, "pedidos_esperados": len(case.rows)}
        if base_url is not None:
            outcome = run_case(base_url, case)
            result.update(outcome)
            failures += bool(outcome["falhas"])
        print(json.dumps(result), flush=True)
    if base_url is not None:
        print(f"{len(cases) - failures}/{len(cases)} casos aprovados.", flush=True)
    return int(failures > 0)


if __name__ == "__main__":
    raise SystemExit(main())
