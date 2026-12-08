import { describe, expect, it } from 'vitest';
import { esc, fill } from './escape';
import { LABEL_55X25, LABEL_50X30 } from '../data/defaults';
import { renderLabelHtml } from './labels';
import { renderReceiptHtml, type ReceiptData } from './receipts';
import { RECEIPT_58, SAMPLE_LABEL, SAMPLE_RECEIPT } from '../data/defaults';

/** Markup goes into an XML foreignObject, so every "&" must be an entity. */
const looksLikeValidXml = (markup: string) => !/&(?!amp;|lt;|gt;|quot;|#39;|#\d+;|#x[0-9a-fA-F]+;)/.test(markup);

describe('escaping', () => {
  it('escapes markup characters', () => {
    expect(esc('<b>&"')).toBe('&lt;b&gt;&amp;&quot;');
  });

  it('fills tokens with escaped values and empties unknown ones', () => {
    expect(fill('{a} & {b}', { a: '<x>' })).toBe('&lt;x&gt; &amp; ');
  });
});

describe('label render', () => {
  it('draws the product name and code', () => {
    const html = renderLabelHtml(LABEL_55X25, SAMPLE_LABEL);
    expect(html).toContain('Laptop Dell i7 16GB with bag');
    expect(html).toContain('#986892');
  });

  it('shows the discount and old price only when they are set', () => {
    const discounted = renderLabelHtml(LABEL_55X25, SAMPLE_LABEL);
    expect(discounted).toContain('-10%');
    expect(discounted).toContain('208.32');
    const plain = renderLabelHtml(LABEL_55X25, { ...SAMPLE_LABEL, discount: undefined, oldPrice: undefined });
    expect(plain).not.toContain('-10%');
    expect(plain).not.toContain('line-through');
  });

  it('hides the brand when the product has none', () => {
    // The brand line is the only element with this letter spacing.
    const withBrand = renderLabelHtml(LABEL_50X30, SAMPLE_LABEL);
    const without = renderLabelHtml(LABEL_50X30, { ...SAMPLE_LABEL, brand: undefined });
    expect(withBrand).toContain('letter-spacing:0.25mm');
    expect(without).not.toContain('letter-spacing:0.25mm');
  });

  it('produces markup that is valid XML for names with special characters', () => {
    expect(looksLikeValidXml(renderLabelHtml(LABEL_55X25, { ...SAMPLE_LABEL, name: 'Coffee & tea <2>' }))).toBe(true);
    expect(looksLikeValidXml(renderLabelHtml(LABEL_50X30, SAMPLE_LABEL))).toBe(true);
  });
});

describe('receipt render', () => {
  it('prints the items, totals, payments and tax letters', () => {
    const html = renderReceiptHtml(RECEIPT_58, SAMPLE_RECEIPT);
    expect(html).toContain('Laptop Dell i7 with bag');
    expect(html).toContain('TOTAL (EUR)');
    expect(html).toContain('Cash');
    expect(html).toContain('Tax D=8%');
    expect(html).toContain('Extra discount 10%');
  });

  it('leaves out lines whose field is empty', () => {
    const data: ReceiptData = { ...SAMPLE_RECEIPT, change: undefined, discountValue: undefined };
    const html = renderReceiptHtml(RECEIPT_58, data);
    expect(html).not.toContain('Change');
    expect(html).not.toContain('Discount total');
  });

  it('produces markup that is valid XML', () => {
    expect(looksLikeValidXml(renderReceiptHtml(RECEIPT_58, { ...SAMPLE_RECEIPT, businessName: 'A & B' }))).toBe(true);
  });
});
