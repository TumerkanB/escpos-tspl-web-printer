# Thermelo

Print **ESC/POS receipts** and **TSPL labels** straight from the browser to USB thermal printers, with no print dialog and no helper program.

## Supported devices

| Printer | Status | Paper | Notes |
| --- | --- | --- | --- |
| **PT260** | Main development target | Prints 48 mm wide, 203 dpi (8 dots/mm) | Switch it to receipt mode (ESC/POS) or label mode (TSPL) yourself. USB ID `28E9:0289` on the unit used here. |
| **PT265** | Expected to work, **not tested** | Sellers list rolls up to 58 mm, 203 dpi | Sellers list USB and Bluetooth; only **USB** is used here. Check that it accepts ESC/POS and TSPL, and set the print head width from its manual or the calibration page. |
| Other USB thermal printers | Not tested | 58 mm or 80 mm receipts, labels up to 120 mm | Needs ESC/POS (receipts) and/or TSPL (labels) and the USB printer class. |

No printer has been formally certified. Before real use, run **Test & calibration** on your own unit: a test print, then the calibration page.

Not supported: Bluetooth, Wi-Fi, Ethernet and serial connections, and printers that only speak a vendor's own language (for example ZPL, EPL or CPCL).

## Requirements

- **Browser:** Chrome or Edge, on `https://` or `localhost`. Firefox and Safari have no WebUSB.
- **Windows:** the printer must use the **WinUSB** driver. Install it once per printer with [Zadig](https://zadig.akeo.ie/): *Options → List All Devices*, choose the printer, pick **WinUSB**, click *Replace Driver*. Windows then no longer lists it as a printer; that is expected. The steps are also in the app under Settings → Backup & driver.

## Run it

```powershell
npm install
```

```powershell
npm run dev
```

Open http://localhost:5180, then click **Connect printer** in the left menu.

```powershell
npm test
```

```powershell
npm run build
```

`npm test` runs the unit tests (encoders, status, jobs, a simulated printer, printers and clones, parsing, rendering). `npm run build` type-checks and writes the production build to `dist/`.

## The app

The **Label / Receipt** switch at the top of the menu decides what you see: the menu, settings, printers, history and previews show only that kind. Controls are on the left and the preview on the right.

| Page | What it does |
| --- | --- |
| Test & calibration | Sample prints, cash drawer, feed or cut, raw status, roll counter, PDF save, calibration pattern. |
| Manual print | Receipt mode: text lines, or a receipt pasted as JSON. Label mode: one product label (a barcode scanner's Enter prints it). |
| Excel / CSV print (labels) | Map columns, filter rows, serial numbers, expiry dates, print only changed prices, duplicate and bad-row warnings. Prints in batches of 10 with pause, resume and cancel. |
| Label design (labels) | Text, barcodes, QR codes, pictures and lines in millimetres, with undo and size and fit warnings. Export a design as a file. |
| Receipt design (receipts) | Header, item row and footer as plain text lines. |
| History | What was sent, print again, export to CSV. |
| Printers | Add, name and connect printers; choose defaults and clones. |
| Settings & backup | Per-printer settings, profiles, backup, driver help, diagnostics. |
| Embedded use | Trusted sites, shared secret, example code. |

`Alt+1` to `Alt+9` jump to the pages shown in the menu.

## Several printers

Each printer has a name, a use (receipts, labels, or both), its own settings, and the USB device it was paired with. Connect it once; the browser remembers it.

- Each page prints to the **default** printer of its kind.
- **Clone:** a printer can copy every job to other printers, for example a till receipt and a kitchen copy. Each copy is fitted to its own printer's paper. If a copy fails, the main print has still happened: do not send it again.
- Printers without a serial number are recognised by model, so two identical ones may swap places after a reload. Check with a test print.

## Settings (per printer)

| Setting | Meaning |
| --- | --- |
| Receipt roll | 58 mm rolls print 48 mm wide; 80 mm rolls 72 mm. |
| Print head width | The width the printer can print. This is not the label size: a 55 mm label on a 48 mm head prints 48 mm wide. |
| Label size, gap | The sticker on the roll and the space between stickers. |
| Shift, rotate | Move labels (mm) or turn them 180°. The calibration page shows what to enter. |
| Darkness, speed | TSPL `DENSITY` (0–15) and `SPEED` (1–6). |
| Feed, cut | Blank lines after a receipt, and whether to cut. |
| Dither, decimal comma, dry run, ask before embedded prints | Picture quality, number format, test without printing, cashier confirmation. |

Changes are saved as you make them.

## Barcodes

A product's own number is printed as it is: EAN-13, EAN-8 and UPC-A when the check digit is right, otherwise Code 128 (printable ASCII, up to 48 characters). A 12-digit value that is not a valid UPC-A is treated as an EAN-13 without its check digit. A product with no barcode gets an in-store EAN-13 made from its numeric code. The spreadsheet import lists rows with a wrong check digit.

## Embedded use (host apps)

Put this page in an iframe with the `usb` permission and send it messages:

```html
<iframe id="printer" src="https://YOUR-TOOL-ADDRESS/" allow="usb"></iframe>
```

Always include `channel: "thermelo"` and a unique `id`, plus `token` when a shared secret is set.

```js
{ channel, id, token?, type: 'print-receipt', receipt: { businessName, items: [...], total, payments: [...] }, templateId?, printer? }
{ channel, id, token?, type: 'print-labels', labels: [{ name, code, barcode?, price?, oldPrice?, discount?, brand? }], templateId?, copies?, printer? }
{ channel, id, token?, type: 'status' }
```

Replies are `{ channel, id, type: 'result', ok, error?, warning?, connected?, deviceName? }`. `warning` means the job printed but a clone copy did not.

`printer` is a printer id; without it the default printer for the request is used. The full format is in [docs/bridge-schema.json](docs/bridge-schema.json).

- Only sites on the **trusted sites** list can print. The list starts empty.
- The shared secret is never included in backups.
- Printers must already be connected in the tool's page; a host app cannot pair one.
- Limits: 200,000 characters per request, 500 labels, 100 copies, 20 waiting requests.

## Use as a library

```ts
import { ThermalPrinter, drawLabel, LABEL_TEMPLATES } from './src/lib';

const printer = new ThermalPrinter();
await printer.connect(); // needs a click
await printer.printLabels([await drawLabel(LABEL_TEMPLATES[0], { name: 'Coffee', code: '000123', price: '2.50' })]);
```

`PrinterHub` manages several printers, roles and clones.

## Data

Printers, designs, settings and history stay in the browser of each computer. **Export backup** moves printers, profiles, designs and trusted sites to another computer; printers must be connected again there.

## Languages

Each JSON file in `src/i18n/packs` is one language. Copy `template.json`, rename it to the language code (for example `de.json`) and translate the values. Only the menu, the header and the language section are translated so far.

## Limits

- Real printing, status bytes, cut, feed and cash drawer commands depend on the printer. Check them on yours.
- Only receipt mode (ESC/POS) reports status.
- Printing runs in the browser tab: keep it open until a batch finishes.
- Roll counters are shared by all printers, and a reprint from history goes to the current default printer.
- The decimal comma setting follows the printer of the page you are on.

## Project layout

- `src/printing/`: USB, ESC/POS and TSPL encoders, status, printer hub, batch jobs, image conversion, PDF.
- `src/render/`: label and receipt markup, barcodes, QR codes, auto-fit, calibration.
- `src/data/`: designs, spreadsheet reading, storage, history, backup.
- `src/bridge/`: the embedded message API.
- `src/ui/`: the pages.
- `src/i18n/`: language packs.
- `src/lib/`: the library entry point.
