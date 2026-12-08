import { describe, expect, it } from 'vitest';
import { languages, missingKeys, setLanguage, t } from './index';

describe('language packs', () => {
  it('lists English first and reads its own name', () => {
    const list = languages();
    expect(list[0]).toEqual(['en', 'English']);
  });

  it('falls back to English and then to the key', () => {
    expect(t('app.connect')).toBe('Connect printer');
    expect(t('no.such.key')).toBe('no.such.key');
  });

  it('fills in variables', () => {
    expect(t('app.connected', { name: 'PT260' })).toBe('Connected: PT260');
    expect(t('app.connected')).toBe('Connected: {name}');
  });

  it('ignores unknown languages', () => {
    setLanguage('xx');
    expect(t('app.connect')).toBe('Connect printer');
  });

  it('reports no missing keys for English itself', () => {
    expect(missingKeys('en')).toEqual([]);
  });
});
