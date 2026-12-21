#!/usr/bin/env python3
"""Query the standalone country CSV shipped with the package."""

import argparse
import csv
from pathlib import Path

# The same relative location in the repository (after a build) and in the installed package.
DEFAULT_CSV = Path(__file__).resolve().parents[3] / "dist-public/downloads/paises-e-territorios.csv"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--csv", type=Path, default=DEFAULT_CSV)
    parser.add_argument("--code", default="BR", help="ISO alpha-2 country code")
    args = parser.parse_args()
    with args.csv.open(encoding="utf-8-sig", newline="") as stream:
        rows = csv.DictReader(stream, delimiter=";")
        country = next((row for row in rows if row["codigo_iso2"].upper() == args.code.upper()), None)
    if country is None:
        raise SystemExit(f"Country code not found: {args.code}")
    print(f"{country['nome']} ({country['codigo_iso3']}) · capital: {country['capital'] or 'not listed'}")
    print(f"Languages: {country['idiomas'] or 'not listed'} · flag: {country['bandeira_emoji'] or 'not listed'}")
    print("Population is intentionally not included in this standalone geography file.")


if __name__ == "__main__":
    main()
