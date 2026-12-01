# MQuest Quotation Template

A mobile-friendly web page for filling in an MQuest quotation and downloading it as an A4 PDF.

## Features
- Editable customer details: company, address, attention, quote no, quote date, tel, fax
- Editable "Re: Quotation for ___"
- Line items with S/N, description, unit + qty, unit price, amount
  - `+` adds a row below, `−` deletes a row (row 1 can't be deleted); S/N renumbers automatically
- Sub-total, GST (rate editable, default 9%), Grand Total
- Price adjustment lines: choose **+** (added, e.g. service charge) or **−** (deducted, e.g. discount voucher), type your own label and amount, tick **Apply** to include it. Round **+** adds another line; **−** deletes it (from the 2nd line on)
- Editable remarks (price, payment, warranty, validity, delivery leadtime)
- Authorized signature + company stamp; customer signature left blank, date editable
- Draft is auto-saved in the browser; **New** starts a fresh quotation
- **Download PDF** file name: `<QuoteNo>-<Re>-<Company>.pdf`, e.g. `QNO26112026B0002-4FXPS-AssociatedEnterprises.pdf`
- **Share** button on phones that support it (WhatsApp, email, …)

## Files
- `index.html`, `style.css`, `app.js` — the app (plain static site, no build step)
- `assets/` — logo and signature/stamp images
- `vendor/` — bundled jsPDF 2.5.1 and html2canvas 1.4.1

## Run locally
```bash
python3 -m http.server 8000
```
Then open http://localhost:8000

## Deploy to Vercel
1. Go to https://vercel.com/new and import this GitHub repository.
2. Framework Preset: **Other**. Leave Build Command and Output Directory empty.
3. Click **Deploy**. Every push to the production branch redeploys automatically.
