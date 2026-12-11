import { useEffect, useState } from 'react';
import { LABEL_TEMPLATES, SAMPLE_LABEL } from '../data/defaults';
import { newId, saveLabelTemplate } from '../data/store';
import { fitLabel } from '../render/draw';
import type { Align, LabelElement, LabelTemplate } from '../render/labels';
import { Field, HtmlPreview, Section, Split, pickImage } from './shared';
import { downloadBlob } from './download';
import type { Notify } from './types';

const BUILT_IN = new Set(LABEL_TEMPLATES.map((t) => t.id));
type Kind = LabelElement['kind'];
const UNDO_LIMIT = 100;

function newElement(kind: Kind): LabelElement {
  const id = newId('el');
  const base = { id, x: 2, y: 2, w: 20, h: 4 };
  switch (kind) {
    case 'text':
      return { ...base, kind, text: '{name}', fontMm: 2.2 };
    case 'barcode':
      return { ...base, kind, format: 'EAN13', x: 2, y: 14, w: 44, h: 9 };
    case 'qr':
      return { ...base, kind, w: 10, h: 10 };
    case 'rect':
      return { ...base, kind, w: 40, h: 0.3, fill: true };
    case 'image':
      return { ...base, kind, w: 14, h: 14, src: '' };
  }
}

/** Visual editor for a label: boxes placed in millimetres, with the data fields as {tokens}. */
export function LabelDesigner({ templates, notify, onSaved }: { templates: LabelTemplate[]; notify: Notify; onSaved: () => void }) {
  const [sourceId, setSourceId] = useState(templates[0]?.id ?? '');
  const [draft, setDraft] = useState<LabelTemplate>(() => templates[0]!);
  const [history, setHistory] = useState<{ past: LabelTemplate[]; future: LabelTemplate[] }>({ past: [], future: [] });
  const [selected, setSelected] = useState<string | null>(null);
  const [previewHtml, setPreviewHtml] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const element = draft.elements.find((e) => e.id === selected) ?? null;

  // Every change goes through commit(), so undo and redo cover all edits.
  const commit = (next: LabelTemplate) => {
    setHistory((h) => ({ past: [...h.past, draft].slice(-UNDO_LIMIT), future: [] }));
    setDraft(next);
  };
  const undo = () => {
    const prev = history.past[history.past.length - 1];
    if (!prev) return;
    setHistory({ past: history.past.slice(0, -1), future: [draft, ...history.future] });
    setDraft(prev);
  };
  const redo = () => {
    const next = history.future[0];
    if (!next) return;
    setHistory({ past: [...history.past, draft], future: history.future.slice(1) });
    setDraft(next);
  };

  useEffect(() => {
    let cancelled = false;
    void fitLabel(draft, SAMPLE_LABEL).then((fit) => {
      if (cancelled) return;
      setPreviewHtml(fit.html);
      setWarnings(fit.warnings);
    });
    return () => {
      cancelled = true;
    };
  }, [draft]);

  // Keyboard: Ctrl+Z / Ctrl+Y undo and redo; arrows nudge the selected element (Shift = 2 mm).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        redo();
      } else if (element && e.key.startsWith('Arrow')) {
        e.preventDefault();
        const step = e.shiftKey ? 2 : 0.5;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        patchElement(element.id, { x: Math.max(0, element.x + dx), y: Math.max(0, element.y + dy) });
      } else if (element && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        remove(element.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const pick = (id: string) => {
    const found = templates.find((t) => t.id === id);
    if (!found) return;
    setSourceId(id);
    setDraft(found);
    setHistory({ past: [], future: [] });
    setSelected(null);
  };
  const patch = (changes: Partial<LabelTemplate>) => commit({ ...draft, ...changes });
  const patchElement = (id: string, changes: Partial<LabelElement>) =>
    commit({ ...draft, elements: draft.elements.map((e) => (e.id === id ? ({ ...e, ...changes } as LabelElement) : e)) });
  const add = (kind: Kind) => {
    const el = newElement(kind);
    commit({ ...draft, elements: [...draft.elements, el] });
    setSelected(el.id);
  };
  const duplicate = () => {
    if (!element) return;
    const copy = { ...element, id: newId('el'), x: element.x + 2, y: element.y + 2 } as LabelElement;
    commit({ ...draft, elements: [...draft.elements, copy] });
    setSelected(copy.id);
  };
  const remove = (id: string) => {
    commit({ ...draft, elements: draft.elements.filter((e) => e.id !== id) });
    setSelected(null);
  };

  const save = () => {
    const id = BUILT_IN.has(draft.id) ? newId('label') : draft.id;
    const saved: LabelTemplate = { ...draft, id, name: draft.name.trim() || 'Label design' };
    try {
      saveLabelTemplate(saved);
    } catch {
      notify('The design could not be saved: browser storage is full. Use a smaller picture or remove old designs.', 'error');
      return;
    }
    setDraft(saved);
    setSourceId(saved.id);
    notify(`Design "${saved.name}" saved on this computer.`, 'ok');
    onSaved();
  };

  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  const exportDesign = () => {
    downloadBlob(new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' }), `${draft.name || 'label-design'}.json`);
  };

  return (
    <Split
      left={
    <Section title="Label design">
      <div className="grid">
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
          <input value={draft.name} onChange={(e) => patch({ name: e.target.value })} />
        </Field>
        <Field label="Width (mm)">
          <input type="number" min={10} max={120} value={draft.widthMm} onChange={(e) => patch({ widthMm: Number(e.target.value) || 10 })} />
        </Field>
        <Field label="Height (mm)">
          <input type="number" min={10} max={120} value={draft.heightMm} onChange={(e) => patch({ heightMm: Number(e.target.value) || 10 })} />
        </Field>
      </div>
      <div className="row toolbar">
        <button onClick={undo} disabled={!canUndo} title="Ctrl+Z">Undo</button>
        <button onClick={redo} disabled={!canRedo} title="Ctrl+Y">Redo</button>
        <button onClick={() => add('text')}>+ Text</button>
        <button onClick={() => add('barcode')}>+ Barcode</button>
        <button onClick={() => add('qr')}>+ QR code</button>
        <button onClick={() => add('rect')}>+ Line / box</button>
        <button onClick={() => add('image')}>+ Picture</button>
        <button onClick={duplicate} disabled={!element}>Duplicate</button>
        <button onClick={exportDesign}>Export design</button>
        <button className="primary" onClick={save}>
          Save design
        </button>
      </div>
      <p className="hint">
        Text can use these fields: {'{name} {code} {brand} {category} {sku} {price} {oldPrice} {discount} {currency}'}. Empty
        fields show as nothing. "Show only when" hides an element when its field is empty. Select an element, then use the
        arrow keys to nudge it (Shift for bigger steps), Delete to remove it.
      </p>
      <div className="designer">
        <div className="list">
          {draft.elements.map((e) => (
            <button key={e.id} className={`item ${e.id === selected ? 'selected' : ''}`} onClick={() => setSelected(e.id)}>
              {e.kind === 'text'
                ? `Text: ${e.text}`
                : e.kind === 'barcode'
                  ? `Barcode (${e.format ?? 'EAN13'})`
                  : e.kind === 'qr'
                    ? 'QR code'
                    : e.kind === 'image'
                      ? 'Picture'
                      : 'Line / box'}
            </button>
          ))}
          {draft.elements.length === 0 && <p className="hint">No elements yet. Add one above.</p>}
        </div>
        <div className="props">
          {element ? (
            <ElementProps element={element} onChange={(c) => patchElement(element.id, c)} onRemove={() => remove(element.id)} />
          ) : (
            <p className="hint">Choose an element to edit it.</p>
          )}
        </div>
      </div>
    </Section>
      }
      right={
        <Section title="Preview">
          <HtmlPreview html={previewHtml} zoom={3} />
          {warnings.map((w, i) => (
            <p key={`${i}-${w}`} className="warning">{w}</p>
          ))}
        </Section>
      }
    />
  );
}

function ElementProps({
  element,
  onChange,
  onRemove,
}: {
  element: LabelElement;
  onChange: (changes: Partial<LabelElement>) => void;
  onRemove: () => void;
}) {
  const num = (key: 'x' | 'y' | 'w' | 'h' | 'fontMm', value: string) => onChange({ [key]: Number(value) || 0 } as Partial<LabelElement>);
  return (
    <div className="grid">
      <Field label="X (mm)">
        <input type="number" step={0.5} value={element.x} onChange={(e) => num('x', e.target.value)} />
      </Field>
      <Field label="Y (mm)">
        <input type="number" step={0.5} value={element.y} onChange={(e) => num('y', e.target.value)} />
      </Field>
      <Field label="Width (mm)">
        <input type="number" step={0.5} value={element.w} onChange={(e) => num('w', e.target.value)} />
      </Field>
      <Field label="Height (mm)">
        <input type="number" step={0.5} value={element.h} onChange={(e) => num('h', e.target.value)} />
      </Field>
      {element.kind === 'image' && (
        <Field label="Picture (PNG or JPEG)">
          <input
            type="file"
            accept="image/png,image/jpeg"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              pickImage(file, (src) => onChange({ src }));
            }}
          />
        </Field>
      )}
      {element.kind === 'text' && (
        <>
          <Field label="Text (with {fields})">
            <input value={element.text} onChange={(e) => onChange({ text: e.target.value })} />
          </Field>
          <Field label="Font size (mm)">
            <input type="number" step={0.1} value={element.fontMm} onChange={(e) => num('fontMm', e.target.value)} />
          </Field>
          <Field label="Align">
            <select value={element.align ?? 'left'} onChange={(e) => onChange({ align: e.target.value as Align })}>
              <option value="left">Left</option>
              <option value="center">Center</option>
              <option value="right">Right</option>
            </select>
          </Field>
          <Field label="Max lines">
            <input type="number" min={1} max={4} value={element.maxLines ?? 1} onChange={(e) => onChange({ maxLines: Number(e.target.value) || 1 })} />
          </Field>
          <label className="check">
            <input type="checkbox" checked={Boolean(element.fit)} onChange={(e) => onChange({ fit: e.target.checked })} /> Shrink to fit the box
          </label>
          <label className="check">
            <input type="checkbox" checked={Boolean(element.bold)} onChange={(e) => onChange({ bold: e.target.checked })} /> Bold
          </label>
          <label className="check">
            <input type="checkbox" checked={Boolean(element.mono)} onChange={(e) => onChange({ mono: e.target.checked })} /> Monospace
          </label>
          <label className="check">
            <input type="checkbox" checked={Boolean(element.lineThrough)} onChange={(e) => onChange({ lineThrough: e.target.checked })} /> Struck through
          </label>
        </>
      )}
      {element.kind === 'barcode' && (
        <Field label="Barcode type" hint="Code 128 accepts any text; EAN-13 needs digits.">
          <select value={element.format ?? 'EAN13'} onChange={(e) => onChange({ format: e.target.value as 'EAN13' | 'CODE128' })}>
            <option value="EAN13">EAN-13</option>
            <option value="CODE128">Code 128</option>
          </select>
        </Field>
      )}
      {element.kind === 'qr' && (
        <Field label="QR text (blank = the label's QR text)">
          <input value={element.text ?? ''} onChange={(e) => onChange({ text: e.target.value || undefined })} />
        </Field>
      )}
      {element.kind === 'rect' && (
        <label className="check">
          <input type="checkbox" checked={Boolean(element.fill)} onChange={(e) => onChange({ fill: e.target.checked })} /> Filled (a rule line)
        </label>
      )}
      <Field label="Show only when">
        <select value={element.showWhen ?? ''} onChange={(e) => onChange({ showWhen: (e.target.value || undefined) as LabelElement['showWhen'] })}>
          <option value="">Always</option>
          <option value="brand">Brand is set</option>
          <option value="price">Price is set</option>
          <option value="oldPrice">Old price is set</option>
          <option value="discount">Discount is set</option>
        </select>
      </Field>
      <button className="danger" onClick={onRemove}>
        Remove element
      </button>
    </div>
  );
}
