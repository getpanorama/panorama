#!/usr/bin/env python3
"""List the most populous places from the Panorama cities spreadsheet."""

from __future__ import annotations  # "int | None" on Python 3.8 and 3.9 too

import argparse
import csv
from decimal import Decimal, InvalidOperation
from pathlib import Path

DEFAULT_CSV = Path(__file__).resolve().parents[3] / "downloads/lugares-povoados-do-mundo.csv"


def population_value(value: str) -> int | None:
    value = value.strip()
    if not value:
        return None
    try:
        return int(Decimal(value.replace(".", "").replace(",", ".")))
    except (InvalidOperation, ValueError):
        return None


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--csv", type=Path, default=DEFAULT_CSV)
    parser.add_argument("--code", default="BR", help="ISO alpha-2 country code")
    args = parser.parse_args()

    places = []
    country_found = False
    with args.csv.open(encoding="utf-8-sig", newline="") as stream:
        rows = csv.DictReader(stream, delimiter=";")
        for row in rows:
            if row["codigo_pais"].strip().upper() != args.code.upper():
                continue
            country_found = True
            if row["tipo_geonames"].strip().upper() == "PPLX":
                continue
            population = population_value(row["populacao_informada_pela_fonte_ano_varia"])
            if population is not None:
                places.append((population, row["nome"], row["divisao_regional_1"]))

    if not country_found:
        raise SystemExit(f"Country code not found: {args.code}")
    if not places:
        raise SystemExit(f"No populated places found for country code: {args.code}")

    for population, name, region in sorted(places, reverse=True)[:10]:
        location = f" ({region})" if region else ""
        print(f"{name}{location}: {population}")


if __name__ == "__main__":
    main()
