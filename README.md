# FedEx Freight between earnings

An independent static site that tracks public data bearing on FedEx Freight (NYSE: FDXF) results between quarterly reports. Not affiliated with FedEx Freight. Not investment advice.

- `index.html`, `page.js`, `data.js`, `style.css`: the page. The model runs in the browser, in `page.js`.
- `data/*.csv`: every number on the page. `targets.csv` holds the volume and price assumptions, and `income.csv` the reported expense lines behind the summary model.
- `scripts/update.py`: run daily by GitHub Actions. It adds weekly diesel prices (FRED series GASDESW), the published FedEx Freight fuel surcharge and monthly federal roadside inspection counts (FMCSA).
- `scripts/track.js`: run after `update.py`. It appends the current estimate to `data/estimates.csv` when it has changed. Saved rows are never edited.

SEC filings, rival volumes, Old Dominion shipment growth (`odfl.csv`) and industry indexes are not fetched by the script. They are updated separately, about once a week.

To preview: `python3 -m http.server`, then open http://localhost:8000.
