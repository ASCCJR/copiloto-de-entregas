"""Prepare as bases do Copiloto a partir do ZIP público da Olist."""
import argparse
import csv
import hashlib
import io
import json
import tempfile
import urllib.request
import zipfile
from contextlib import contextmanager
from datetime import date
from http.client import HTTPException
from pathlib import Path

SOURCE = "https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce"
DATA = Path(__file__).resolve().parents[1] / "data"
DEFAULT_ARCHIVE = DATA / "raw" / "olist.zip"
# Pin the same Kaggle dataset revision used in the portfolio example.
DOWNLOAD = (
    "https://www.kaggle.com/api/v1/datasets/download/olistbr/brazilian-ecommerce"
    "?datasetVersionNumber=2"
)


def read_csv(archive, name):
    with archive.open(name) as binary, io.TextIOWrapper(binary, encoding="utf-8-sig") as text:
        yield from csv.DictReader(text)


def prepare(payload):
    with zipfile.ZipFile(io.BytesIO(payload)) as archive:
        states = {}
        for customer in read_csv(archive, "olist_customers_dataset.csv"):
            customer_id = customer["customer_id"]
            if not customer_id or customer_id in states:
                raise ValueError(f"Expected one row per customer, got {customer_id!r}")
            states[customer_id] = customer["customer_state"]

        deliveries = []
        order_ids = set()
        for order in read_csv(archive, "olist_orders_dataset.csv"):
            order_id = order["order_id"]
            if not order_id or order_id in order_ids:
                raise ValueError(f"Expected one row per order, got {order_id!r}")
            order_ids.add(order_id)
            state = states.get(order["customer_id"])
            promised = order["order_estimated_delivery_date"][:10]
            delivered = order["order_delivered_customer_date"][:10]
            if order["order_status"] != "delivered" or not all((state, promised, delivered)):
                continue
            days = (date.fromisoformat(delivered) - date.fromisoformat(promised)).days
            deliveries.append([order_id, state, promised, delivered, days])

    if not deliveries:
        raise ValueError("No eligible deliveries in the Olist archive")
    deliveries.sort(key=lambda row: (row[3], row[0]), reverse=True)
    return {
        "source": SOURCE,
        "archiveSha256": hashlib.sha256(payload).hexdigest(),
        "sourceOrders": len(order_ids),
        "firstDelivery": deliveries[-1][3],
        "lastDelivery": deliveries[0][3],
        "deliveries": deliveries,
    }


@contextmanager
def atomic_output(destination, mode, encoding=None):
    destination.parent.mkdir(parents=True, exist_ok=True)
    # Write beside the destination so readers only see complete snapshots.
    output = tempfile.NamedTemporaryFile(
        dir=destination.parent, suffix=".tmp", delete=False, mode=mode, encoding=encoding,
    )
    temporary = Path(output.name)
    try:
        with output:
            yield output
        temporary.replace(destination)
    finally:
        temporary.unlink(missing_ok=True)


def write_snapshot(snapshot, destination):
    with atomic_output(destination, "w", encoding="utf-8") as output:
        json.dump(snapshot, output, separators=(",", ":"))


def main():
    if __package__:
        from .prepare_management_data import prepare_management
    else:
        from prepare_management_data import prepare_management

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--archive", type=Path,
        help="Caminho para um ZIP local, sem alterar data/raw/olist.zip",
    )
    args = parser.parse_args()
    archive = args.archive or DEFAULT_ARCHIVE
    download = args.archive is None and not archive.exists() and not archive.is_symlink()
    try:
        if download:
            print("Baixando a versão 2 da Olist no Kaggle...", flush=True)
            with urllib.request.urlopen(DOWNLOAD, timeout=60) as response:
                payload = response.read()
        else:
            payload = archive.read_bytes()
        snapshot = prepare(payload)
        management = prepare_management(payload, snapshot["deliveries"])
    except (OSError, HTTPException, zipfile.BadZipFile, KeyError, ValueError) as error:
        if download:
            parser.exit(1, f"Falha ao obter a base da Olist ({error}).\n"
                        f"Baixe o ZIP em {SOURCE} e salve em data/raw/olist.zip.\n")
        parser.exit(1, f"Falha ao preparar a base do ZIP {archive} ({error}).\n"
                    "Confira se é o ZIP original da Olist ou use --archive com outra cópia.\n")

    try:
        if download:
            # Keep a validated copy so the notebook and dashboard can use the same input.
            with atomic_output(archive, "wb") as output:
                output.write(payload)
            print("ZIP salvo em data/raw/olist.zip.")
        write_snapshot(snapshot, DATA / "deliveries.json")
        write_snapshot(management, DATA / "management.json")
    except OSError as error:
        parser.exit(1, f"Falha ao gravar os dados preparados ({error}).\n")

    print(f"Pedidos na fonte: {snapshot['sourceOrders']:,}")
    print(f"Entregas elegíveis: {len(snapshot['deliveries']):,}")
    print(f"Período da entrega: {snapshot['firstDelivery']} a {snapshot['lastDelivery']}")


if __name__ == "__main__":
    main()
