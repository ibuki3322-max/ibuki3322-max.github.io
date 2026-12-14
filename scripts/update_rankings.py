"""Update public ratings or import private Apple Summary Sales reports locally."""
import argparse
import csv
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import gzip
import json
from pathlib import Path
from urllib.request import urlopen

from build_site import ROOT, main as build

LOOKUP = "https://itunes.apple.com/lookup?id=1856209051&entity=software&country=jp&limit=200"


def ratings(results, ids):
    counts = {str(app["trackId"]): app["userRatingCount"] for app in results
              if app.get("artistId") == 1856209051 and str(app.get("trackId")) in ids}
    if counts.keys() != ids or any(type(n) is not int or n < 0 for n in counts.values()):
        raise ValueError("Incomplete JP ratings, keeping the previous snapshot")
    today = datetime.now(timezone(timedelta(hours=9))).date()
    return {"date": today.isoformat(), "country": "jp", "counts": counts}


def sales(paths, ids):
    # Apple Summary Sales Report (tab-separated). Ignore proceeds and customer details.
    totals = {}
    periods = []
    columns = {"Begin Date", "End Date", "Apple Identifier", "Product Type Identifier", "Units"}
    for path in paths:
        if ROOT in path.resolve().parents:
            raise ValueError("Keep private reports outside the public site directory")
        opener = gzip.open if path.suffix == ".gz" else open
        with opener(path, "rt", encoding="utf-8-sig", newline="") as stream:
            reader = csv.DictReader(stream, delimiter="\t")
            if not columns.issubset(reader.fieldnames or ()):
                raise ValueError("Expected an Apple Summary Sales Report")
            dates = set()
            for row in reader:
                dates.add(tuple(datetime.strptime(row[key], "%m/%d/%Y").date()
                                for key in ("Begin Date", "End Date")))
                aid = row["Apple Identifier"]
                if aid not in ids or row["Product Type Identifier"] not in {"1", "1F", "1T"}:
                    continue
                units = Decimal(row["Units"])
                if not units.is_finite() or units != int(units):
                    raise ValueError("Invalid app units")
                if units > 0:
                    totals[aid] = totals.get(aid, 0) + int(units)
            if len(dates) != 1:
                raise ValueError("Each report must cover one period")
            periods.extend(dates)
    periods.sort()
    for i, (start, end) in enumerate(periods):
        if start > end or (i and start != periods[i-1][1] + timedelta(days=1)):
            raise ValueError("Use consecutive report periods without gaps or overlaps")
    if not totals:
        raise ValueError("No first-time downloads found for listed apps")
    # Publish ordinal positions only, including ties. Never serialize unit counts.
    positions = {n: index for index, n in enumerate(sorted(set(totals.values()), reverse=True), 1)}
    return {"start": periods[0][0].isoformat(), "end": periods[-1][1].isoformat(),
            "order": {aid: positions[n] for aid, n in totals.items()}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--ratings", action="store_true", help="Fetch Japanese App Store rating counts")
    source.add_argument("--sales", nargs="+", type=Path, help="Local Summary Sales report(s), .txt or .gz")
    args = parser.parse_args()
    ids = {app["id"] for app in json.loads((ROOT / "data/apps.json").read_text(encoding="utf-8"))}
    if args.ratings:
        with urlopen(LOOKUP, timeout=30) as response:
            data = ratings(json.load(response)["results"], ids)
        target = ROOT / "data/ratings.json"
    else:
        data = sales(args.sales, ids)
        target = ROOT / "data/download-order.json"
    temp = target.with_suffix(".tmp")
    temp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(target)
    build()


if __name__ == "__main__":
    main()
