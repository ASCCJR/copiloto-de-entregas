"""Prepare the dashboard dataset from the public Olist archive."""
import argparse
import csv
import hashlib
import io
import json
import tempfile
import urllib.request
import zipfile
from datetime import date
from pathlib import Path

DOWNLOAD = "https://www.kaggle.com/api/v1/datasets/download/olistbr/brazilian-ecommerce"
SOURCE = "https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce"
DESTINATION = Path(__file__).resolve().parents[1] / "data" / "deliveries.json"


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


def write_snapshot(snapshot, destination):
    destination.parent.mkdir(parents=True, exist_ok=True)
    # Write beside the destination so readers only see complete snapshots.
    output = tempfile.NamedTemporaryFile(
        dir=destination.parent, suffix=".tmp", delete=False, mode="w", encoding="utf-8",
    )
    temporary = Path(output.name)
    try:
        with output:
            json.dump(snapshot, output, separators=(",", ":"))
        temporary.replace(destination)
    finally:
        temporary.unlink(missing_ok=True)


def main():
    if __package__:
        from .prepare_management_data import prepare_management
    else:
        from prepare_management_data import prepare_management

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, help="Caminho de um ZIP original já baixado")
    args = parser.parse_args()
    if args.archive:
        payload = args.archive.read_bytes()
    else:
        with urllib.request.urlopen(DOWNLOAD, timeout=60) as response:
            payload = response.read()
    snapshot = prepare(payload)
    management = prepare_management(payload, snapshot["deliveries"])
    write_snapshot(snapshot, DESTINATION)
    write_snapshot(management, DESTINATION.with_name("management.json"))
    print(f"Pedidos na fonte: {snapshot['sourceOrders']:,}")
    print(f"Entregas elegíveis: {len(snapshot['deliveries']):,}")
    print(f"Período da entrega: {snapshot['firstDelivery']} a {snapshot['lastDelivery']}")


if __name__ == "__main__":
    main()
