"""Enrich the eligible Olist deliveries for purchase-period and route analysis."""
import hashlib
import io
import zipfile
from collections import defaultdict
from datetime import date

if __package__:
    from .prepare_data import SOURCE, read_csv
else:
    from prepare_data import SOURCE, read_csv


def purchase_dates(archive, eligible_ids):
    dates_by_order = {}
    first_purchase = date.max
    last_purchase = date.min
    for row in read_csv(archive, "olist_orders_dataset.csv"):
        order_id = row["order_id"]
        purchased = row["order_purchase_timestamp"][:10]
        if not purchased:
            if order_id in eligible_ids:
                raise ValueError(f"Missing purchase date for eligible order {order_id}")
            continue
        purchased_date = date.fromisoformat(purchased)
        # The filter can span the full purchase history, even outside the eligible cohort.
        first_purchase = min(first_purchase, purchased_date)
        last_purchase = max(last_purchase, purchased_date)
        if order_id in eligible_ids:
            if order_id in dates_by_order:
                raise ValueError(f"Duplicate eligible order {order_id}")
            collected = row["order_delivered_carrier_date"][:10]
            dates_by_order[order_id] = (purchased, date.fromisoformat(collected).isoformat() if collected else None)
    return dates_by_order, first_purchase.isoformat(), last_purchase.isoformat()


def seller_states(archive, eligible_ids):
    states_by_seller = {
        row["seller_id"]: row["seller_state"]
        for row in read_csv(archive, "olist_sellers_dataset.csv")
    }
    states_by_order = defaultdict(set)
    for row in read_csv(archive, "olist_order_items_dataset.csv"):
        order_id = row["order_id"]
        state = states_by_seller.get(row["seller_id"])
        if order_id in eligible_ids and state:
            states_by_order[order_id].add(state)

    return {
        order_id: next(iter(states)) if len(states) == 1 else "MULTI"
        for order_id, states in states_by_order.items()
    }


def latest_reviews(archive, eligible_ids):
    review_by_order = {}
    for row in read_csv(archive, "olist_order_reviews_dataset.csv"):
        order_id = row["order_id"]
        if order_id not in eligible_ids:
            continue
        rating = int(row["review_score"])
        if not 1 <= rating <= 5:
            raise ValueError(f"Invalid review score for order {order_id}: {rating}")
        # Resolve repeated reviews with timestamps, review ID, then score for exact ties.
        review = (row["review_answer_timestamp"], row["review_creation_date"], row["review_id"], rating)
        if order_id not in review_by_order or review > review_by_order[order_id]:
            review_by_order[order_id] = review
    return {order_id: review[-1] for order_id, review in review_by_order.items()}


def prepare_management(payload, deliveries):
    eligible_ids = {delivery[0] for delivery in deliveries}
    if not eligible_ids or len(eligible_ids) != len(deliveries):
        raise ValueError("Expected one row per eligible delivery")
    with zipfile.ZipFile(io.BytesIO(payload)) as archive:
        dates, first_purchase, last_purchase = purchase_dates(archive, eligible_ids)
        origins = seller_states(archive, eligible_ids)
        reviews = latest_reviews(archive, eligible_ids)

    orders = []
    for order_id, destination, promised, delivered, days in deliveries:
        purchased, collected = dates[order_id]
        orders.append([
            order_id, origins.get(order_id, "UNKNOWN"), destination, purchased, collected,
            promised, delivered, days, reviews.get(order_id),
        ])
    orders.sort(key=lambda row: (row[3], row[0]), reverse=True)
    return {
        "source": SOURCE,
        "archiveSha256": hashlib.sha256(payload).hexdigest(),
        "firstPurchase": first_purchase,
        "lastPurchase": last_purchase,
        "orders": orders,
    }
