"""Daily refresh: weekly diesel price (EIA, through FRED), the published FedEx Freight fuel surcharge, and monthly roadside inspections (FMCSA).
Each source is separate: a failed download leaves its data untouched and fails the job at the end. Only the standard library is used."""
import csv, io, re, sys, urllib.request
from datetime import date, datetime, timedelta
from pathlib import Path
from urllib.parse import urlencode

DATA = Path(__file__).resolve().parent.parent / "data"
UA = {"User-Agent": "fedex-freight-monitor scrodden@users.noreply.github.com"}
FRED = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=GASDESW&cosd=2023-12-25"

SURCHARGE = "https://www.fedexfreight.com/fragments/fuel-surcharge-table"
CARRIERS = {"239039": "fedex_freight", "241829": "xpo", "90849": "old_dominion", "29124": "saia"}
INSPECTIONS = "https://data.transportation.gov/resource/fx4q-ay7w.csv?" + urlencode({
    "$select": "substring(insp_date,1,6) as m,dot_number,count(*) as n",
    "$where": "dot_number in (" + ",".join(f"'{d}'" for d in CARRIERS) + ") and insp_date >= '20240101'",
    "$group": "m,dot_number", "$order": "m", "$limit": "5000"})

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
        if week > "2023-12-24" and week not in have:
            new.append({"week": week, "diesel": f"{price:.3f}", "fxf_surcharge_pct": ""})
    return sorted(rows + new, key=lambda r: r["week"]), len(new)


def merge_surcharge(text, rows):
    """Match each published week to the Monday price it is based on, two days before it takes effect."""
    plain = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", text))
    found = re.findall(r"([A-Z][a-z]+ \d{1,2}, 20\d\d) (\d\d\.\d+)\s?% LTL.{0,40}?\$(\d\.\d{3})", plain)
    if not found:
        raise ValueError("no surcharge rows found")
    by, n = {r["week"]: r for r in rows}, 0
    for day, pct, price in found:
        week = str((datetime.strptime(day, "%B %d, %Y") - timedelta(days=2)).date())
        r = by.get(week)
        if r and r["diesel"] and abs(float(r["diesel"]) - float(price)) < 0.002 and not r["fxf_surcharge_pct"]:
            r["fxf_surcharge_pct"] = str(float(pct))
            n += 1
    return rows, n


def merge_inspections(text, rows, today):
    """Keep months that ended at least 28 days ago, since reports arrive late. Newer counts replace older ones."""
    got = {}
    for r in csv.DictReader(io.StringIO(text)):
        got.setdefault(r["m"], {})[CARRIERS[r["dot_number"]]] = int(r["n"])
    old = {r["month"]: r for r in rows}
    for m, c in got.items():
        y, n = int(m[:4]), int(m[4:])
        end = date(y + n // 12, n % 12 + 1, 1)
        if end + timedelta(days=28) <= today and len(c) == len(CARRIERS):
            key = f"{y}-{n:02d}"
            # The federal file holds only three years. A month leaving it comes back partly empty, so keep our fuller count.
            if key in old and end < today - timedelta(days=730):
                continue
            old[key] = {"month": key, **{k: str(v) for k, v in c.items()}}
    new = [old[m] for m in sorted(old)]
    return new, sum(a != b for a, b in zip(new, rows)) + len(new) - len(rows)


def main():
    jobs = [("diesel.csv", FRED, merge_diesel),
            ("diesel.csv", SURCHARGE, merge_surcharge),
            ("inspections.csv", INSPECTIONS, lambda t, r: merge_inspections(t, r, date.today()))]
    failed = False
    for name, url, merge in jobs:
        try:
            fields, rows = read(name)
            rows, n = merge(get(url), rows)
            if n:
                write(name, fields, rows)
            print(f"{name}: {n} changed, {len(rows)} rows")
        except Exception as e:
            failed = True
            print(f"::warning::{name} not updated: {e}")
    sys.exit(failed)


if __name__ == "__main__":
    main()
