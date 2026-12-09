import { useMemo, useState } from 'react';
import { RECEIPT_TEMPLATES, SAMPLE_RECEIPT } from '../data/defaults';
import { newId, saveReceiptTemplate } from '../data/store';
import { renderReceiptHtml, type ReceiptLine, type ReceiptTemplate, type ReceiptTextSize } from '../render/receipts';
import { Field, HtmlPreview, Section, Split, useDebounced } from './shared';
import type { Notify } from './types';

const BUILT_IN = new Set(RECEIPT_TEMPLATES.map((t) => t.id));

/**
 * One line of the designer's text is one receipt line. Prefixes: "=" centers, "*" bold, "^" large,
 * "?field " shows the line only when that field has a value. "|" splits a line left and right.
 */
export function linesToText(lines: readonly ReceiptLine[]): string {
  return lines
    .map((l) => {
      const prefix = `${l.showWhen ? `?${l.showWhen} ` : ''}${l.align === 'center' ? '=' : ''}${l.big ? '^' : ''}${l.bold ? '*' : ''}`;
      return `${prefix}${l.text.replace('\t', ' | ')}`;
    })
    .join('\n');
}

export function textToLines(text: string): ReceiptLine[] {
  return text
    .split('\n')
    .filter((raw) => raw.trim() !== '')
    .map((raw) => {
      let rest = raw;
      let showWhen: string | undefined;
      const field = rest.match(/^\?([a-zA-Z]+)\s+/);
      if (field) {
        showWhen = field[1];
        rest = rest.slice(field[0].length);
      }
      const center = rest.startsWith('=');
      if (center) rest = rest.slice(1);
      const big = rest.startsWith('^');
      if (big) rest = rest.slice(1);
      const bold = rest.startsWith('*');
      if (bold) rest = rest.slice(1);
      return {
        text: rest.replace(/\s*\|\s*/, '\t'),
        align: center ? 'center' : 'left',
        big,
        bold,
        showWhen,
      } satisfies ReceiptLine;
    });
}

/** Text designer for receipts: header, the row printed for every item, and the footer. */
export function ReceiptDesigner({ templates, notify, onSaved }: { templates: ReceiptTemplate[]; notify: Notify; onSaved: () => void }) {
  const [sourceId, setSourceId] = useState(templates[0]?.id ?? '');
  const [draft, setDraft] = useState<ReceiptTemplate>(() => templates[0]!);
  const [headerText, setHeaderText] = useState(() => linesToText(templates[0]!.header));
  const [itemText, setItemText] = useState(() => linesToText(templates[0]!.item));
  const [footerText, setFooterText] = useState(() => linesToText(templates[0]!.footer));

  const built = useMemo<ReceiptTemplate>(
    () => ({ ...draft, header: textToLines(headerText), item: textToLines(itemText), footer: textToLines(footerText) }),
    [draft, headerText, itemText, footerText],
  );
  const shownBuilt = useDebounced(built, 250);
  const html = useMemo(() => renderReceiptHtml(shownBuilt, SAMPLE_RECEIPT), [shownBuilt]);

  const pick = (id: string) => {
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    setSourceId(id);
    setDraft(t);
    setHeaderText(linesToText(t.header));
    setItemText(linesToText(t.item));
    setFooterText(linesToText(t.footer));
  };

  const save = () => {
    const id = BUILT_IN.has(draft.id) ? newId('receipt') : draft.id;
    const saved: ReceiptTemplate = { ...built, id, name: draft.name.trim() || 'Receipt design' };
    try {
      saveReceiptTemplate(saved);
    } catch {
      notify('The design could not be saved: browser storage is full.', 'error');
      return;
    }
    setDraft(saved);
    setSourceId(saved.id);
    notify(`Receipt design "${saved.name}" saved on this computer.`, 'ok');
    onSaved();
  };

  return (
    <Split
      left={
    <Section title="Receipt design">
      <div className="row">
        <Field label="Start from">
          <select value={sourceId} onChange={(e) => pick(e.target.value)}>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Name">
          <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </Field>
        <Field label="Roll">
          <select value={draft.paperMm} onChange={(e) => setDraft({ ...draft, paperMm: Number(e.target.value) === 80 ? 80 : 58 })}>
            <option value={58}>58 mm</option>
            <option value={80}>80 mm</option>
          </select>
        </Field>
        <Field label="Text size">
          <select value={draft.textSize} onChange={(e) => setDraft({ ...draft, textSize: e.target.value as ReceiptTextSize })}>
            <option value="normal">Normal</option>
            <option value="large">Large</option>
            <option value="xlarge">Extra large</option>
          </select>
        </Field>
      </div>
      <p className="hint">
        One line per row. <b>|</b> puts text on the right, <b>=</b> centers, <b>*</b> bold, <b>^</b> large, <b>?field</b> at
        the start shows the line only when the field has a value. Fields: {'{businessName} {branchName} {address} {city} {fiscalNumber} {vatNumber} {posId} {cashier} {receiptNo} {date} {totalBeforeDiscount} {discountValue} {total} {change} {verification}'}.
        Special lines: <b>{'{rule}'}</b> dashed line, <b>{'{payments}'}</b> one row per payment, <b>{'{taxLines}'}</b> tax per letter, <b>{'{qr}'}</b> QR code.
      </p>
      <div className="stack">
        <Field label="Header (printed first)">
          <textarea className="code" rows={7} value={headerText} onChange={(e) => setHeaderText(e.target.value)} />
        </Field>
        <Field label="Row for each item" hint="Item fields: {code} {name} {qty} {unitPrice} {amount} {extraDiscount} {extraDiscountPercent}">
          <textarea className="code" rows={7} value={itemText} onChange={(e) => setItemText(e.target.value)} />
        </Field>
        <Field label="Footer (printed last)">
          <textarea className="code" rows={7} value={footerText} onChange={(e) => setFooterText(e.target.value)} />
        </Field>
      </div>
      <div className="row">
        <button className="primary" onClick={save}>
          Save design
        </button>
      </div>
    </Section>
      }
      right={<Section title="Preview"><HtmlPreview html={html} zoom={1.4} /></Section>}
    />
  );
}
