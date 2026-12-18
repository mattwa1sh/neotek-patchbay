# neotek-patchbay

Label maker for a Neotek console patchbay. Edit the strips in a browser, keep a small gear database in JSON, and print the labels on 8.5×11 full-sheet label paper. The strips run the long way down the sheet, about 32 per page, and each one has its cut outline printed around it.

## Running it

```
python3 server.py
```

Then open http://localhost:8765. Only the Python standard library is needed.

Everything lives in `data/patchbay.json`, which holds the bay rows, the gear list and the print settings. Every save copies the previous version into `data/backups/` (the last 50 are kept, and the folder is not committed to git).

## Printing

Go to the Print tab and pick the rows and the number of copies. Then click **Print / Save PDF** and print at **100% / Actual size**. Before you cut, measure the 1-inch bar in the bottom corner. If the labels don't line up with the jacks, change the jack spacing and the first-jack offset in Settings. If the printer shifts the whole page, use Nudge X/Y.

## Default measurements

| | |
|---|---|
| Jack spacing | 0.375 in |
| Strip length | 10.375 in |
| Strip height | 0.19 in |
