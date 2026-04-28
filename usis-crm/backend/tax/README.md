# California CDTFA Sales Tax Lookup (April 1, 2026)

This folder provides a production-ready sales-tax lookup for estimates/quotes.

## Files

- [build_ca_sales_tax_lookup.py](build_ca_sales_tax_lookup.py)
  - Cleans raw CDTFA CSV and generates lookup artifacts.
- [ca_sales_tax_lookup.py](ca_sales_tax_lookup.py)
  - Reusable runtime lookup module with required function:
  - `get_ca_sales_tax_rate(location: str)`
- [data/cdtfa_sales_use_tax_rates_raw.csv](data/cdtfa_sales_use_tax_rates_raw.csv)
  - Place the official raw CDTFA CSV here.
- [data/ca_sales_tax_rates_2026-04-01_clean.csv](data/ca_sales_tax_rates_2026-04-01_clean.csv)
  - Generated clean CSV.
- [data/ca_sales_tax_rates_2026-04-01.json](data/ca_sales_tax_rates_2026-04-01.json)
  - Generated JSON + fast lookup dictionary.

## Why city/county matching (not ZIP)

CDTFA rates are jurisdiction-specific. ZIP codes can span multiple cities/tax areas.
For official accuracy from this file, match by city/county location text.

## Build steps

1. Copy official CDTFA file to:

   `backend/tax/data/cdtfa_sales_use_tax_rates_raw.csv`

2. Run:

   `python backend/tax/build_ca_sales_tax_lookup.py`

3. Use in your estimating code:

```python
from backend.tax.ca_sales_tax_lookup import get_ca_sales_tax_rate, apply_tax_to_quote

rate = get_ca_sales_tax_rate("Adelanto")  # e.g. 0.0775
quote = apply_tax_to_quote(12500, "Adelanto")
print(quote)
```

## Required function behavior

`get_ca_sales_tax_rate(location: str)`:
- Returns decimal float (e.g. `0.0875`) on match.
- Returns `None` on missing location.
- Special entries supported through aliases:
  - county rows
  - unincorporated area rows

For strict mode:

```python
from backend.tax.ca_sales_tax_lookup import get_ca_sales_tax_rate_or_error
rate = get_ca_sales_tax_rate_or_error("Unknown City")  # raises TaxLookupError
```

## Optional Excel lookup formulas

Assume a cleaned table with `Location` in column A and `Rate` in column B:

- XLOOKUP (Excel 365):

```excel
=XLOOKUP(E2, $A:$A, $B:$B, "NOT FOUND", 0)
```

- VLOOKUP (legacy):

```excel
=IFERROR(VLOOKUP(E2, $A:$B, 2, FALSE), "NOT FOUND")
```
