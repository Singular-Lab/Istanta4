import { describe, expect, it } from 'vitest';
import { applicaRitocchi } from '../ritocchi';
import type { Ritocco } from '../tipi';
import { offertaFinta } from './offerteFinte';

const offerte = [offertaFinta('uno'), offertaFinta('due'), offertaFinta('due-2'), offertaFinta('tre')];
const chiavi = { uno: ['c-1'], due: ['c-2', 'c-20'], 'due-2': ['c-2', 'c-21'], tre: ['c-3', 'c-21'] };

const esito = (...ritocchi: Ritocco[]) => {
  const { offerte: rimaste, orfani } = applicaRitocchi(offerte, chiavi, ritocchi);
  return { rimaste: rimaste.map(({ id, nota, evidenza }) => ({ id, nota, evidenza })), orfani };
};

describe('ritocchi sulle offerte', () => {
  it('senza ritocchi le offerte restano, senza nota ne\' evidenza', () => {
    expect(applicaRitocchi(offerte, chiavi, [])).toEqual({
      offerte: offerte.map(offerta => ({ ...offerta, nota: null, evidenza: null })), orfani: [],
    });
  });

  it('nota ed evidenza si aggiungono, nascondi toglie l\'offerta', () => {
    expect(esito(
      { chiave: 'c-1', tipo: 'nota', valore: 'Solo nei reparti serviti' },
      { chiave: 'c-1', tipo: 'evidenza', valore: '12' },
      { chiave: 'c-3', tipo: 'nascondi', valore: null },
    )).toEqual({
      rimaste: [
        { id: 'uno', nota: 'Solo nei reparti serviti', evidenza: 12 },
        { id: 'due', nota: null, evidenza: null },
        { id: 'due-2', nota: null, evidenza: null },
      ],
      orfani: [],
    });
  });

  it('un ritocco vale per tutte le offerte con quella chiave', () => {
    expect(esito({ chiave: 'c-2', tipo: 'nascondi', valore: null }).rimaste.map(({ id }) => id)).toEqual(['uno', 'tre']);
  });

  it('se il prodotto non e\' piu\' il principale vale per l\'unico box che lo contiene', () => {
    expect(esito({ chiave: 'c-20', tipo: 'nascondi', valore: null }))
      .toMatchObject({ rimaste: [{ id: 'uno' }, { id: 'due-2' }, { id: 'tre' }], orfani: [] });
  });

  it('se il prodotto e\' in piu\' box o non c\'e\' piu\' il ritocco e\' orfano e non tocca niente', () => {
    const inDueBox: Ritocco = { chiave: 'c-21', tipo: 'nascondi', valore: null };
    const sparito: Ritocco = { chiave: 'c-99', tipo: 'nota', valore: 'Sparito' };
    const { rimaste, orfani } = esito(inDueBox, sparito);
    expect(rimaste).toHaveLength(4);
    expect(orfani).toEqual([inDueBox, sparito]);
  });

  it('un ritocco arrivato da un altro prodotto del box non sostituisce quello del principale', () => {
    const spostato: Ritocco = { chiave: 'c-20', tipo: 'nota', valore: 'Del secondo prodotto' };
    const proprio: Ritocco = { chiave: 'c-2', tipo: 'nota', valore: 'Del principale' };
    expect(esito(spostato, proprio).rimaste[1].nota).toBe('Del principale');
  });

  it('un\'offerta senza chiavi non accetta ritocchi', () => {
    const { offerte: rimaste, orfani } = applicaRitocchi([offertaFinta('x')], { x: [] }, [{ chiave: 'c-1', tipo: 'nascondi', valore: null }]);
    expect(rimaste).toHaveLength(1);
    expect(orfani).toHaveLength(1);
  });
});
