#!/usr/bin/env python3
"""Look up the states and municipality count for a Brazilian area code (DDD)."""

from __future__ import annotations

import argparse
import csv
from pathlib import Path

# Where the repository keeps it; pass --csv for a spreadsheet downloaded from a release.
DEFAULT_CSV = Path(__file__).resolve().parents[3] / "downloads/ddd-por-estado.csv"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--csv", type=Path, default=DEFAULT_CSV)
    parser.add_argument("--ddd", required=True, help="Brazilian area code (DDD), for example 11")
    args = parser.parse_args()

    matches = []
    with args.csv.open(encoding="utf-8-sig", newline="") as stream:
        rows = csv.DictReader(stream, delimiter=";")
        for row in rows:
            if row["ddd"].strip() == args.ddd.strip():
                matches.append(row)

    if not matches:
        raise SystemExit(f"DDD not found: {args.ddd}")

    for row in matches:
        states = row["estados"].strip()
        ufs = row["ufs"].strip()
        location = f"{states} ({ufs})" if ufs else states
        print(f"{location}: {row['municipios_no_ddd'].strip()} municipalities")


if __name__ == "__main__":
    main()
