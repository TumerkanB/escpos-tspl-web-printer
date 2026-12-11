import { CSS_PX_PER_MM } from './html';

/**
 * Ruler across the print head width, with the label size drawn inside it. The print width is what
 * the head can print; the label size is only the sticker on the roll, so the two are shown apart.
 */
export function calibrationLabelHtml(options: {
  printWidthMm: number;
  labelWidthMm: number;
  heightMm: number;
  offsetXMm: number;
  offsetYMm: number;
  gapMm: number;
}): string {
  const { printWidthMm, labelWidthMm, heightMm, offsetXMm, offsetYMm, gapMm } = options;
  const ticks: string[] = [];
  for (let mm = 0; mm <= printWidthMm; mm++) {
    const long = mm % 5 === 0;
    ticks.push(`<div style="position:absolute;left:${mm}mm;top:0;width:0.2mm;height:${long ? 3 : 1.5}mm;background:#000"></div>`);
    if (long && mm > 0 && mm <= printWidthMm - 3) {
      ticks.push(`<div style="position:absolute;left:${mm + 0.4}mm;top:3.2mm;font:1.6mm/1 Arial,sans-serif">${mm}</div>`);
    }
  }
  for (let mm = 0; mm <= heightMm; mm++) {
    const long = mm % 5 === 0;
    ticks.push(`<div style="position:absolute;top:${mm}mm;left:0;height:0.2mm;width:${long ? 3 : 1.5}mm;background:#000"></div>`);
  }
  // The label sticker, starting at the left edge of the print width. Wider than the head, it is fitted.
  const fitted = labelWidthMm > printWidthMm;
  const boxWidth = Math.min(labelWidthMm, printWidthMm);
  const labelBox =
    `<div style="position:absolute;left:0;top:0;width:${boxWidth}mm;height:${heightMm}mm;border:0.3mm ${fitted ? 'dashed' : 'solid'} #000;box-sizing:border-box"></div>`;
  const lines = [
    `Print width ${printWidthMm} mm (head)`,
    `Label ${labelWidthMm} × ${heightMm} mm${fitted ? ', wider than the head: fitted' : ''}`,
    `Shift X ${offsetXMm} mm, Y ${offsetYMm} mm`,
    `Gap ${gapMm} mm`,
  ];
  return (
    `<div style="position:relative;width:${printWidthMm}mm;height:${heightMm}mm;background:#fff;box-sizing:border-box;border:0.3mm solid #000">` +
    ticks.join('') +
    labelBox +
    `<div style="position:absolute;left:${printWidthMm / 2 - 2}mm;top:${heightMm / 2 - 0.1}mm;width:4mm;height:0.2mm;background:#000"></div>` +
    `<div style="position:absolute;left:${printWidthMm / 2 - 0.1}mm;top:${heightMm / 2 - 2}mm;width:0.2mm;height:4mm;background:#000"></div>` +
    `<div style="position:absolute;left:4mm;top:${Math.max(6, heightMm / 2 + 2.5)}mm;font:1.6mm/1.2 Arial,sans-serif;width:${printWidthMm - 6}mm">` +
    lines.join('<br/>') +
    `</div>` +
    `</div>`
  );
}

/** Receipt frame exactly the printable width: if its right edge is cut, the width is too big. */
export function calibrationReceiptHtml(cssWidthPx: number, printableMm: number, headerNote: string): string {
  const cssHeight = Math.round(cssWidthPx * 0.8);
  return (
    `<div style="width:${cssWidthPx}px;height:${cssHeight}px;box-sizing:border-box;border:2px solid #000;background:#fff;padding:6px;font:13px/1.3 Arial,sans-serif">` +
    `<div style="font-weight:700">Calibration: printable width ${printableMm} mm</div>` +
    `<div>${headerNote}</div>` +
    `<div style="margin-top:8px">Left and right edges should both be visible.</div>` +
    `</div>`
  );
}

export { CSS_PX_PER_MM };
