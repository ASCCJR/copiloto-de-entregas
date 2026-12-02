"""Gera um ZIP sintético com o esquema Olist para exercitar a preparação no CI."""

import argparse
from pathlib import Path
from zipfile import ZipFile, ZipInfo


def create_archive(archive_path):
    tables = {
        "customers": "customer_id,customer_state\ncustomer-ce,CE\n",
        "orders": (
            "order_id,customer_id,order_status,order_purchase_timestamp,order_delivered_carrier_date,"
            "order_estimated_delivery_date,order_delivered_customer_date\n"
            "previous,customer-ce,delivered,2017-12-07,2017-12-08,2017-12-20,2017-12-14\n"
            "current,customer-ce,delivered,2018-01-31,2018-02-01,2018-01-31,2018-02-06\n"
            "excluded,customer-ce,canceled,2018-01-31,,,\n"
        ),
        "sellers": "seller_id,seller_state\nseller-sp,SP\n",
        "order_items": "order_id,seller_id\nprevious,seller-sp\ncurrent,seller-sp\n",
        "order_reviews": (
            "order_id,review_id,review_score,review_answer_timestamp,review_creation_date\n"
            "current,review-current,2,2018-02-08,2018-02-07\n"
        ),
    }
    with ZipFile(archive_path, "w") as archive:
        for name, csv in tables.items():
            archive.writestr(ZipInfo(f"olist_{name}_dataset.csv"), csv)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    create_archive(parser.parse_args().archive)
