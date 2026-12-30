"""Daily refresh: weekly diesel price (EIA, through FRED).
A failed download leaves the existing data untouched and fails the job. Only the standard library is used."""
import csv, io, urllib.request
from datetime import date
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
UA = {"User-Agent": "fedex-freight-monitor scrodden@users.noreply.github.com"}
FRED = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=GASDESW&cosd=2025-09-01"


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


def main():
    fields, rows = read("diesel.csv")
    rows, n = merge_diesel(get(FRED), rows)
    if n:
        write("diesel.csv", fields, rows)
    print(f"diesel.csv: {n} new")


if __name__ == "__main__":
    main()
