import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/**
 * A canvas or HTML preview box. `zoom` enlarges millimetre-sized markup for reading; when that
 * would be wider than the card, it is scaled down to fit instead of being cut off.
 */
export function HtmlPreview({ html, zoom = 2.2 }: { html: string; zoom?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const applied = useRef(zoom);

  useLayoutEffect(() => {
    const el = box.current;
    const inner = el?.firstElementChild as HTMLElement | null | undefined;
    if (!el || !inner) return;
    const fit = () => {
      applied.current = zoom;
      inner.style.zoom = String(zoom);
      const natural = inner.getBoundingClientRect().width / zoom;
      const available = el.clientWidth - 24;
      const next = natural * zoom > available && available > 0 ? available / natural : zoom;
      applied.current = next;
      inner.style.zoom = String(next);
    };
    fit();
    // Measuring inside a frame avoids the browser's "loop completed" warning, since fitting changes the size.
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });
    observer.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [html, zoom]);

  return (
    <div className="preview" ref={box}>
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}

/** Shows a drawn canvas (printed image) as a picture. */
export function CanvasPreview({ canvas }: { canvas: HTMLCanvasElement | null }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    setSrc(canvas ? canvas.toDataURL('image/png') : null);
  }, [canvas]);
  return src ? <img className="canvas-preview" src={src} alt="print preview" /> : null;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** Two columns on every tab: controls on the left, preview on the right. Stacks on narrow windows. */
export function Split({ left, right }: { left: ReactNode; right: ReactNode }) {
  return (
    <div className="split">
      <div className="split-left">{left}</div>
      <div className="split-right">{right}</div>
    </div>
  );
}

/** The value, once it has stopped changing for `ms` milliseconds. */
export function useDebounced<T>(value: T, ms: number): T {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setShown(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return shown;
}

/** Reads a picked PNG or JPEG file as a data URL. */
export function pickImage(file: File | undefined, done: (dataUrl: string) => void): void {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => done(String(reader.result));
  reader.readAsDataURL(file);
}

export interface SubTab {
  readonly id: string;
  readonly label: string;
  readonly content: ReactNode;
}

/**
 * Sub-menu inside a tab: one feature at a time, each with its own preview. Panels stay mounted
 * when hidden, so typed text survives a switch.
 */
export function SubTabs({ tabs, label }: { tabs: readonly SubTab[]; label?: string }) {
  const [picked, setPicked] = useState(tabs[0]?.id ?? '');
  // If the picked tab is filtered out (for example by mode), show the first one that is left.
  const active = tabs.some((t) => t.id === picked) ? picked : (tabs[0]?.id ?? '');
  return (
    <div>
      {tabs.length > 1 && (
      <nav className="subtabs" aria-label={label}>
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            className={t.id === active ? 'active' : ''}
            aria-current={t.id === active ? 'page' : undefined}
            onClick={() => setPicked(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>
      )}
      {tabs.map((t) => (
        <div key={t.id} hidden={t.id !== active}>
          {t.content}
        </div>
      ))}
    </div>
  );
}
