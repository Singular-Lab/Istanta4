import { describe, expect, it } from 'vitest';
import { CAMPI_LETTURA } from '../../../../lib/correzioneVolantino/tipi';
import { letturaBox } from '../letturaConFonti';
import { type ContestoReferenza, leggiReferenza, type RigaReferenza } from '../referenzaStampata';

const contesto: ContestoReferenza = { storico: false };

const riga = (dati: Record<string, unknown>, altro: Partial<RigaReferenza> = {}): RigaReferenza => ({
  id: 'r1',
  data_fields: dati,
  compiled_fields: [],
  meccanica: '',
  foto: [],
  group_elements: [],
  ...altro,
});

describe('lettura del box con le fonti', () => {
  it('i valori sono quelli della lettura di Fidelity (insight e consultazione)', () => {
    const esempi = [
      riga({ prezzo: '1,99', prezzo_anziche: '2,49', marca: 'Conad', codice: '123', ean: '8001234567890' }, { meccanica: 'sconto' }),
      riga(JSON.stringify({ prezzo_offerta: 3 }) as unknown as Record<string, unknown>),
      riga({}, { compiled_fields: [{ label_name: 'DES', content: 'Mozzarella' }] }),
    ];
    for (const esempio of esempi) {
      const letta = leggiReferenza(esempio, contesto);
      const box = letturaBox(esempio, contesto, true);
      for (const campo of CAMPI_LETTURA) {
        expect(box[campo].valore, campo).toEqual((letta as unknown as Record<string, unknown>)[campo] ?? null);
      }
      expect(box.prodotti).toBe(letta.prodotti.length);
    }
  });

  it('un valore viene dal campo senza il quale cambia', () => {
    const box = letturaBox(riga({ prezzo: '1,99', prezzo_anziche: '2,49' }), contesto, true);
    expect(box.prezzo.fonti).toContain('data_fields.prezzo');
    expect(box.prezzo.fonti).not.toContain('data_fields.prezzo_anziche');
    expect(box.barrato.fonti).toContain('data_fields.prezzo_anziche');
  });

  it('un valore che due campi danno uguale non ha una fonte sola', () => {
    const box = letturaBox(riga({ prezzo: '1,99', prezzo_offerta: '1,99' }), contesto, true);
    expect(box.prezzo.valore).not.toBeNull();
    expect(box.prezzo.fonti).toEqual([]);
  });

  it('senza fonti richieste le fonti sono vuote e la riga non cambia', () => {
    const esempio = riga({ prezzo: '1,99' });
    const copia = structuredClone(esempio);
    const box = letturaBox(esempio, contesto);
    expect(CAMPI_LETTURA.every(campo => box[campo].fonti.length === 0)).toBe(true);
    letturaBox(esempio, contesto, true);
    expect(esempio).toEqual(copia);
  });
});
