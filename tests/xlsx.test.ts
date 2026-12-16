import { describe, expect, it } from 'vitest';
import { buildXlsx, crc32 } from '../src/features/backup/xlsx';

describe('Excel-export', () => {
  it('crc32 klopt met de standaard-controlewaarde', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('maakt een geldig zip-bestand met tekst als gewone tekst', async () => {
    const blob = buildXlsx([
      { name: 'Meals', header: ['Naam', 'Kcal'], rows: [['=1+1 <b>"vet"</b> & ajuin', 800.2], ['Kip saté', 799.6], [null, true]] },
      { name: 'Raar: naam/met?tekens[]', header: ['A'], rows: [] },
    ]);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(bytes[0]).toBe(0x50); // P
    expect(bytes[1]).toBe(0x4b); // K
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain('=1+1 &lt;b&gt;&quot;vet&quot;&lt;/b&gt; &amp; ajuin');
    expect(text).not.toContain('<f>'); // nooit een formule
    expect(text).toContain('name="Raar  naam met tekens  "');
  });
});
