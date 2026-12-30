#!/usr/bin/env python3
"""Print one month of PTAX closing rates and the average selling rate."""

from __future__ import annotations

import argparse
import csv
import re
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

DEFAULT_CSV = Path(__file__).resolve().parents[3] / "downloads/cotacoes-ptax-historico.csv"
FOUR_PLACES = Decimal("0.0001")
MONTH_PATTERN = re.compile(r"^[0-9]{4}-(?:0[1-9]|1[0-2])$")


def rate(value: str) -> Decimal:
    """Read a Brazilian-format decimal from the spreadsheet."""
    return Decimal(value.strip().replace(",", "."))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--csv", type=Path, default=DEFAULT_CSV)
    parser.add_argument("--currency", default="USD", help="ISO 4217 currency code")
    parser.add_argument("--month", required=True, help="Month to print, as YYYY-MM")
    args = parser.parse_args()

    if not MONTH_PATTERN.fullmatch(args.month):
        raise SystemExit(f"Invalid month: {args.month}. Use YYYY-MM.")
    currency = args.currency.strip().upper()

    currency_dates: list[str] = []
    month_rows: list[dict[str, str]] = []
    with args.csv.open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream, delimiter=";"):
            if row["moeda"].strip().upper() != currency:
                continue
            date = row["data_referencia"].strip()
            currency_dates.append(date)
            if date.startswith(f"{args.month}-"):
                month_rows.append(row)

    if not currency_dates:
        raise SystemExit(f"Currency not found in the PTAX file: {currency}")
    if not month_rows:
        raise SystemExit(
            f"No PTAX entries for {currency} in {args.month}; "
            f"the file covers {min(currency_dates)} to {max(currency_dates)}."
        )

    sell_rates: list[Decimal] = []
    for row in sorted(month_rows, key=lambda item: item["data_referencia"]):
        date = row["data_referencia"].strip()
        buy = rate(row["cotacao_compra"]).quantize(FOUR_PLACES, rounding=ROUND_HALF_UP)
        sell = rate(row["cotacao_venda"]).quantize(FOUR_PLACES, rounding=ROUND_HALF_UP)
        sell_rates.append(rate(row["cotacao_venda"]))
        print(f"{date}  buy {buy}  sell {sell}")

    average = (sum(sell_rates) / len(sell_rates)).quantize(FOUR_PLACES, rounding=ROUND_HALF_UP)
    print(f"Average selling rate: {average}")


if __name__ == "__main__":
    main()
