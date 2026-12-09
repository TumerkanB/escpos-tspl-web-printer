/**
 * The library, for code that imports this project instead of using the tool's pages:
 * printing, drawing, the designs and the sample data.
 */
export { ThermalPrinter, DEFAULT_SETTINGS, loadSettings, saveSettings, receiptWidthDots, type PrinterSettings } from '../printing/printer';
export { escPosRasterJob } from '../printing/escpos';
export { tsplLabelJob, type TsplOptions } from '../printing/tspl';
export { canvasToMono, fitToHead, DOTS_PER_MM, type MonoImage } from '../printing/raster';
export { isWebUsbSupported } from '../printing/usb';
export { renderLabelHtml, type LabelData, type LabelTemplate, type LabelElement } from '../render/labels';
export { renderReceiptHtml, type ReceiptData, type ReceiptTemplate, type ReceiptItem, type ReceiptPayment, type TaxLine } from '../render/receipts';
export { drawLabel, drawReceipt } from '../render/draw';
export { normalizeEan13, ean13Modules, ean13Svg } from '../render/barcode';
export { rowsToLabels, readTable, parseCsv, formatPrice, type ColumnMap, type Table } from '../data/table';
export { LABEL_TEMPLATES, RECEIPT_TEMPLATES, SAMPLE_LABEL, SAMPLE_RECEIPT } from '../data/defaults';
export { startBridge, validateRequest, CHANNEL, MAX_REQUEST_CHARS, MAX_QUEUED, type BridgeRequest, type BridgeResult, type BridgeOptions } from '../bridge/bridge';
export { LabelJob, type JobState, type JobStatus, type LabelJobItem } from '../printing/jobs';
export { buildPdf, canvasToJpeg, type PdfPage } from '../printing/pdf';
export { ditherFloydSteinberg } from '../printing/raster';
export { loadProfiles, saveProfile, deleteProfile, type Profile } from '../data/profiles';
export { buildBackup, parseBackup, applyBackup, BACKUP_VERSION, type Backup } from '../data/backup';
export { loadHistory, addHistory, clearHistory, type HistoryEntry, type ReprintPayload } from '../data/history';
export { validateLabel, expiryDate, withSerials, priceChanges, type RowFilter, type RowIssue, type RowsResult } from '../data/table';
export { calibrationLabelHtml, calibrationReceiptHtml } from '../render/calibration';
export { describeStatus, decodeStatus, STATUS_COMMANDS, type PrinterStatus } from '../printing/status';
export { PrinterHub, localPrinterStore, type PrinterEntry, type PrinterRole, type PrinterIdentity, type PrinterStore, type HubEvent } from '../printing/hub';
