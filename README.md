# Thermelo

Print **ESC/POS receipts** and **TSPL labels** straight from the browser to a USB thermal printer, with no print dialog and no helper program.

## Features

- **Test & calibration:** print a sample receipt and label, plus a ruler label and a width frame, to read off the shift, gap and paper width.
- **Printer status:** receipt printers report cover open, out of paper, paper low and offline. The header shows it; **Check status** asks again. Label printers (TSPL) do not report status.
- **Manual print:** type lines of text and print them on paper, or print one product label.
- **Excel / CSV print:** choose a file, map its columns (name, code, barcode, price, old price, discount, copies) and print one label per row. Printing runs in batches of 10 with **Pause**, **Resume** and **Cancel**; if the printer stops, Resume continues from the last printed label.
- **Label design:** place text, barcodes (EAN-13 or Code 128), QR codes and lines on a label in millimetres. Text can shrink to fit its box, with a warning when it still does not fit. Undo and redo (Ctrl+Z / Ctrl+Y), arrow-key nudging, duplicate, and "show only when" for each element.
- **Receipt design:** edit the header, the row printed for each item, and the footer as plain text lines.
- **History:** every print sent from this computer, with the result.
- **Backup:** export and import the settings and your own designs as one JSON file.
- **Embedded use:** another app can print through this tool from an iframe. Trusted sites and an optional shared secret control who may print.

## Requirements

- **Browser:** Chrome or Edge, on `https://` or `localhost`. WebUSB is not available in Firefox or Safari.
- **Printer:** a USB thermal printer that accepts ESC/POS (receipts) and/or TSPL (labels). Switch the printer to receipt or label mode yourself; the tool cannot switch it.
- **Windows:** the printer must use the **WinUSB** driver so the browser can open it. Install it once per computer with [Zadig](https://zadig.akeo.ie/): choose the printer under *Options → List All Devices*, pick **WinUSB**, and click *Replace Driver*. Windows then stops listing the printer in its printer list; that is expected. The app shows these steps under Settings → Driver setup when connecting fails.

## Run it

```powershell
npm install
npm run dev
```

Then open http://localhost:5180 and click **Connect printer**.

```powershell
npm test        # unit tests (50): encoders, status, batch jobs, a simulated printer, parsing, rendering
npm run build   # type check and production build in dist/
```

## Settings

Saved in the browser on this computer:

| Setting | Meaning |
| --- | --- |
| Receipt roll | 58 mm rolls print 48 mm wide; 80 mm rolls 72 mm. |
| Print head width | The width the printer can print (48 mm on a PT260). Labels wider than the head are fitted to it. |
| Label size, gap | The size of the labels on the roll, and the gap between them (for TSPL). |
| Shift, rotate | Move labels left/right or up/down (mm), or turn them 180°. Use the calibration label to set them. |
| Darkness, speed | TSPL `DENSITY` (0–15) and `SPEED` (1–6). |

## Embedded use (host apps)

Put this page in an iframe with the `usb` permission and send it messages:

```html
<iframe id="printer" src="https://YOUR-TOOL-ADDRESS/" allow="usb"></iframe>
```

Requests (send with `postMessage`; always include `channel: "thermelo"` and a unique `id`, and `token` when a shared secret is set):

```js
// Receipt, using the receipt design with the id you give (default: the first one)
{ channel, id, token?, type: 'print-receipt', receipt: { businessName, items: [...], total, payments: [...] }, templateId? }

// Labels: one per entry, with copies per request
{ channel, id, token?, type: 'print-labels', labels: [{ name, code, barcode?, price?, oldPrice?, discount?, brand? }], templateId?, copies? }

// Printer status
{ channel, id, token?, type: 'status' }
```

Replies arrive as `{ channel, id, type: 'result', ok, error?, connected?, deviceName? }`.

Security:
- Only sites listed under **Embedded use → trusted sites** can print. The list is empty by default.
- The optional **shared secret** must be sent with every request. It is never included in backups.
- Printing needs the printer already connected in the tool's page. Connecting needs a click there, so a host app cannot pair a new printer on its own.

## Use as a library

```ts
import { ThermalPrinter, drawLabel, LABEL_TEMPLATES } from './src/lib';

const printer = new ThermalPrinter();
await printer.connect();                       // needs a click
await printer.printLabels([await drawLabel(LABEL_TEMPLATES[0], { name: 'Coffee', code: '000123', price: '2.50' })]);
```

## Limits

- **Status:** only receipt printers (ESC/POS) report status. TSPL label printers do not, and the status bit meanings follow common ESC/POS documentation; check them against a printed sheet on your printer.
- **Printer models:** built and tested in software only (simulated printer, browser rendering). Real printing must be checked on your own printer, starting with the calibration page.
- **Data:** designs and settings live in the browser of each computer. Use backup files to move them.
- **Barcodes:** EAN-13 needs 12–13 digits (anything else is padded into the in-store range); Code 128 accepts printable ASCII up to 48 characters.

## Project layout

- `src/printing/` — USB connection (with status reads and a single queue), ESC/POS and TSPL encoders, printer status, batch jobs, image conversion.
- `src/render/` — label and receipt HTML, barcodes (EAN-13, Code 128), QR codes, auto-fit, calibration patterns, drawing to canvas.
- `src/data/` — sample data, default designs, spreadsheet/CSV reading, storage, history, backup.
- `src/bridge/` — the embedded message API.
- `src/ui/` — the pages.
- `src/lib/` — the library entry point.

## Layout

The tabs are grouped into Print, Design, History and Setup. Each page is split into sub-menus, one feature at a time, and each feature shows its own controls on the left and preview on the right. On narrow windows the preview moves below the controls.

## Embedded API limits

- Requests larger than 200,000 characters are refused.
- At most 20 requests may wait in the queue; more are refused until the queue drains.
- A label request holds at most 500 labels and 100 copies per label.
- The cashier can be asked to confirm each embedded print (`confirm` option of `startBridge`).
- The message format is described in [docs/bridge-schema.json](docs/bridge-schema.json).

## Languages

Each JSON file in `src/i18n/packs` is one language. To add one, copy `template.json`, rename it to the language code (for example `de.json`), translate the values and keep the keys. The language appears under Settings. Text missing from a pack falls back to English. Only the tab names, the header and the Settings language section are translated so far; other screens still show English.
