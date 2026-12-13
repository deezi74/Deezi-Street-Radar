"""Write the weekly Gulf Coast (PADD 3) retail gas price to a JSON file for the app.

Data: U.S. Energy Information Administration weekly retail prices (public domain),
read from the St. Louis Fed's FRED copy as plain CSV: GASREGGCW (regular) and
GASDESGCW (diesel). If anything fails, the existing file is left as it is.
"""
import csv, io, json, sys, urllib.request
from datetime import date

SERIES = {"regular": "GASREGGCW", "diesel": "GASDESGCW"}


def latest(series):
    url = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=" + series
    req = urllib.request.Request(url, headers={"User-Agent": "street-radar-pages-build"})
    with urllib.request.urlopen(req, timeout=30) as r:
        rows = list(csv.reader(io.StringIO(r.read().decode("utf-8"))))
    for row in reversed(rows[1:]):
        if len(row) >= 2 and row[1] not in ("", "."):
            d = date.fromisoformat(row[0])
            return {"price": round(float(row[1]), 3), "week": d.strftime("%b %-d, %Y")}
    raise ValueError("no data for " + series)


def main(path):
    out = {"area": "Gulf Coast",
           "source": "U.S. Energy Information Administration, weekly retail prices, PADD 3 (Gulf Coast), via FRED.",
           "updated": date.today().isoformat()}
    out["regular"] = latest(SERIES["regular"])
    try:
        out["diesel"] = latest(SERIES["diesel"])
    except Exception as e:  # diesel is optional
        print("diesel skipped:", e)
    with open(path, "w") as f:
        json.dump(out, f, indent=2)
    print(json.dumps(out))


if __name__ == "__main__":
    main(sys.argv[1])
