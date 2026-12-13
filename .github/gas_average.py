"""Write the weekly Gulf Coast (PADD 3) retail gas price to a JSON file for the app.

Data: U.S. Energy Information Administration weekly retail prices (public domain).
Reads EIA's own history page first, then the St. Louis Fed's FRED copy as a backup.
If both fail, the existing file is left as it is.
"""
import csv, html, io, json, re, sys, time, urllib.request
from datetime import date

UA = {"User-Agent": "street-radar-pages-build (github.com/deezi74/Deezi-Street-Radar)"}
EIA = {"regular": "EMM_EPMR_PTE_R30_DPG", "diesel": "EMD_EPD2D_PTE_R30_DPG"}
FRED = {"regular": "GASREGGCW", "diesel": "GASDESGCW"}
MONTHS = {m: i for i, m in enumerate(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], 1)}


def get(url):
    last = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=45) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as e:  # retry slow or busy servers
            last = e
            time.sleep(5 * (attempt + 1))
    raise last


def fmt(d, price):
    return {"price": round(float(price), 3), "week": d.strftime("%b %-d, %Y")}


def parse_eia(text):
    """EIA history table: '2026-Nov  11/02 3.636  11/09 3.481 ...' once tags are removed."""
    text = html.unescape(re.sub(r"<[^>]+>", " ", text))
    best, year = None, None
    for m in re.finditer(r"(\d{4})-([A-Z][a-z]{2})|(\d{2})/(\d{2})\s+(\d+\.\d+)", text):
        if m.group(1):
            year = int(m.group(1)) if m.group(2) in MONTHS else year
        elif year:
            best = (date(year, int(m.group(3)), int(m.group(4))), m.group(5))
    if not best:
        raise ValueError("no weekly values found")
    return fmt(*best)


def parse_fred(text):
    rows = list(csv.reader(io.StringIO(text)))
    for row in reversed(rows[1:]):
        if len(row) >= 2 and row[1] not in ("", "."):
            return fmt(date.fromisoformat(row[0]), row[1])
    raise ValueError("no data")


def latest(kind):
    try:
        return parse_eia(get("https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET&s=%s&f=W" % EIA[kind])), "EIA"
    except Exception as e:
        print(kind, "EIA page failed:", e)
    return parse_fred(get("https://fred.stlouisfed.org/graph/fredgraph.csv?id=" + FRED[kind])), "FRED"


def main(path):
    reg, src = latest("regular")
    out = {"area": "Gulf Coast", "regular": reg, "updated": date.today().isoformat(),
           "source": "U.S. Energy Information Administration, weekly retail prices, PADD 3 (Gulf Coast)" + (" via FRED." if src == "FRED" else ".")}
    try:
        out["diesel"], _ = latest("diesel")
    except Exception as e:  # diesel is optional
        print("diesel skipped:", e)
    with open(path, "w") as f:
        json.dump(out, f, indent=2)
    print(json.dumps(out))


if __name__ == "__main__":
    main(sys.argv[1])
