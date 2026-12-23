#!/usr/bin/env python3
"""Query the countries spreadsheet from a Panorama release (paises-e-territorios.csv)."""

import argparse
import csv
from pathlib import Path

# Where the repository puts it after `npm run build`; pass --csv for a spreadsheet downloaded from a release.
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
