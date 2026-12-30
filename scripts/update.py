"""Daily refresh: weekly diesel price (EIA, through FRED) and new FedEx Freight SEC filings.
Each source fails on its own without touching existing data. Only the standard library is used."""
import csv, io, json, sys, urllib.request
from datetime import date
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
UA = {"User-Agent": "fedex-freight-monitor (github.com/scrodden/fedex-freight-monitor)"}
FRED = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=GASDESW&cosd=2025-09-01"
SEC = "https://data.sec.gov/submissions/CIK0002082247.json"
FORMS = {"8-K", "10-K", "10-Q", "10-KT", "10-QT"}


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r:
        return r.read().decode("utf-8")


def read(name):
    with open(DATA / name, newline="", encoding="utf-8") as f:
        r = csv.DictReader(f)
        return r.fieldnames, list(r)


def write(name, fields, rows):
    with open(DATA / name, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fields, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)


def merge_diesel(text, rows):
    have = {r["week"] for r in rows}
    new = []
    for line in list(csv.reader(io.StringIO(text)))[1:]:
        if len(line) < 2 or line[1] in ("", "."):
            continue
        week, price = line[0], float(line[1])
        if date.fromisoformat(week).weekday() != 0 or not 1 < price < 15:
            raise ValueError(f"unexpected diesel row {line}")
        if week > "2025-08-31" and week not in have:
            new.append({"week": week, "diesel": f"{price:.3f}", "fxf_surcharge_pct": ""})
    return sorted(rows + new, key=lambda r: r["week"]), len(new)


def merge_filings(text, rows):
    f = json.loads(text)["filings"]["recent"]
    have = {r["url"] for r in rows}
    since = max("2026-12-30", min((r["date"] for r in rows), default=""))
    new = []
    for form, day, acc, doc in zip(f["form"], f["filingDate"], f["accessionNumber"], f["primaryDocument"]):
        url = f"https://www.sec.gov/Archives/edgar/data/2082247/{acc.replace('-', '')}/{doc}"
        if form in FORMS and day >= since and url not in have:
            new.append({"date": day, "item": f"New SEC filing: {form}", "effect": "Neutral", "url": url})
    return rows + new, len(new)


def main():
    failed = 0
    for name, url, merge in (("diesel.csv", FRED, merge_diesel), ("log.csv", SEC, merge_filings)):
        try:
            fields, rows = read(name)
            rows, n = merge(get(url), rows)
            if n:
                write(name, fields, rows)
            print(f"{name}: {n} new")
        except Exception as e:
            failed += 1
            print(f"::warning::{name} not updated: {e}")
    sys.exit(1 if failed == 2 else 0)


if __name__ == "__main__":
    main()
