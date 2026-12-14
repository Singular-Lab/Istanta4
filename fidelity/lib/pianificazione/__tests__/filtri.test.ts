import { describe, expect, it } from 'vitest';
import { FILTRI_VUOTI, filtraPromozioni, kitFiltrati, opzioniFiltri, statoDaParametri, type KitFiltrabile, type PromoFiltrabile } from '../filtri';

// Spec calendario-volantini, "Periodo, riepilogo e filtri": canale, area e tipo valgono sui kit,
// la ricerca sul nome; tutto nell'indirizzo.

const kit = (tipo: 'VOL' | 'POP', canale: string, area: string): KitFiltrabile => ({
  tipo,
  canale: { id: `c-${canale}`, nome: canale },
  area: { id: `a-${area}`, nome: area },
});

const PROMO: PromoFiltrabile[] = [
  { nome: 'P2610 Primavera', kit: [kit('VOL', 'Conad', 'Emilia'), kit('POP', 'Superstore', 'Emilia')] },
  { nome: 'P2611 Pasqua', kit: [kit('VOL', 'Superstore', 'Toscana')] },
  { nome: 'P2619 Festa del papà', kit: [] },
];

const nomi = (promozioni: PromoFiltrabile[]) => promozioni.map(p => p.nome);

describe('filtri della linea del tempo', () => {
  it('senza filtri mostra tutto; la ricerca ignora maiuscole e accenti', () => {
    expect(nomi(filtraPromozioni(PROMO, FILTRI_VUOTI))).toHaveLength(3);
    expect(nomi(filtraPromozioni(PROMO, { ...FILTRI_VUOTI, cerca: 'PASQUA' }))).toEqual(['P2611 Pasqua']);
    expect(nomi(filtraPromozioni(PROMO, { ...FILTRI_VUOTI, cerca: 'papa' }))).toEqual(['P2619 Festa del papà']);
  });

  it('canale, area e tipo valgono insieme sullo stesso kit; una promozione senza kit esce', () => {
    expect(nomi(filtraPromozioni(PROMO, { ...FILTRI_VUOTI, canale: 'c-Conad' }))).toEqual(['P2610 Primavera']);
    expect(nomi(filtraPromozioni(PROMO, { ...FILTRI_VUOTI, tipo: 'POP' }))).toEqual(['P2610 Primavera']);
    expect(nomi(filtraPromozioni(PROMO, { ...FILTRI_VUOTI, canale: 'c-Conad', tipo: 'POP' }))).toEqual([]);
    expect(nomi(filtraPromozioni(PROMO, { ...FILTRI_VUOTI, area: 'a-Emilia', tipo: 'VOL' }))).toEqual(['P2610 Primavera']);
  });

  it('nella riga aperta restano solo i kit che rispettano i filtri', () => {
    const [primavera] = PROMO;
    expect(kitFiltrati(primavera.kit, FILTRI_VUOTI)).toHaveLength(2);
    expect(kitFiltrati(primavera.kit, { ...FILTRI_VUOTI, area: 'a-Emilia', tipo: 'POP' }).map(k => k.canale.nome)).toEqual(['Superstore']);
    expect(kitFiltrati(primavera.kit, { ...FILTRI_VUOTI, cerca: 'altro' })).toHaveLength(2);
  });

  it('offre solo canali, aree e tipi presenti, per nome, con la GDO quando ce n\'e\' piu\' d\'una', () => {
    const opzioni = opzioniFiltri(PROMO);
    expect(opzioni.canali.map(c => c.nome)).toEqual(['Conad', 'Superstore']);
    expect(opzioni.aree.map(a => a.nome)).toEqual(['Emilia', 'Toscana']);
    expect(opzioni.tipi).toEqual(['VOL', 'POP']);
    expect(opzioniFiltri([{ ...PROMO[1], nomeGdo: 'Coop' }]).canali.map(c => c.nome)).toEqual(['Superstore (Coop)']);
  });

  it('legge filtri, ricorrenze e note dall\'indirizzo, e ignora i valori sbagliati', () => {
    expect(statoDaParametri(new URLSearchParams(''))).toEqual({ filtri: FILTRI_VUOTI, ricorrenze: true, note: true });
    const stato = statoDaParametri(new URLSearchParams('tipo=TUTTO&cerca=pasqua&ricorrenze=no&note=no&canale=c1'));
    expect(stato.filtri).toEqual({ canale: 'c1', area: '', tipo: '', cerca: 'pasqua' });
    expect(stato.ricorrenze).toBe(false);
    expect(stato.note).toBe(false);
    expect(statoDaParametri(new URLSearchParams('tipo=POP')).filtri.tipo).toBe('POP');
  });
});
