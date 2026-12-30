import { describe, expect, it } from 'vitest';
import { leggiBlocchiFissi } from '../blocchi';
import { BLOCCHI_PREDEFINITI, type BlocchiFissi } from '../tipi';
import { ALTRO, AREA, bloccoImmagine, bloccoOfferte, bloccoTesto, NEGOZIO, visibile } from './finti';

const ambito = { dal: '2027-01-01', al: null, insegne: [], aree: [AREA] };

describe('blocchi di tutte le promozioni salvati', () => {
  it.each([null, undefined, 'x', 7, {}, { formato: 3, blocchi: [] }, { formato: 2, blocchi: 'x' }])('%o: i predefiniti', (salvata) => {
    expect(leggiBlocchiFissi(salvata)).toEqual(BLOCCHI_PREDEFINITI);
  });

  it('quelli del formato di oggi restano, anche nessuno', () => {
    const salvata: BlocchiFissi = {
      formato: 2, blocchi: [{ posizione: 'inizio', blocco: bloccoTesto('b-1') }, { posizione: 'meta', blocco: bloccoOfferte('b-2') }],
    };
    expect(leggiBlocchiFissi(salvata)).toEqual(salvata);
    expect(leggiBlocchiFissi({ formato: 2, blocchi: [] })).toEqual({ formato: 2, blocchi: [] });
  });

  it('una voce rovinata si perde da sola', () => {
    const buono = { posizione: 'fine', blocco: bloccoTesto('b-1') };
    const blocchi = [null, 'x', buono, { ...buono, posizione: 'altrove' }, { posizione: 'fine', blocco: { id: 'b-2', tipo: 'toString' } }, { posizione: 'fine', blocco: { ...bloccoTesto('b-3'), visibilita: null } }];
    expect(leggiBlocchiFissi({ formato: 2, blocchi })).toEqual({ formato: 2, blocchi: [buono] });
  });

  it('di una composizione vecchia restano testi e immagini, sopra o sotto le offerte come erano, con i predefiniti', () => {
    const vecchia = [
      { id: 'evidenza', tipo: 'evidenza', titolo: 'In evidenza' },
      { id: 't', tipo: 'testo', titolo: 'Auguri', testo: 'Buone feste', ...ambito },
      { id: 'reparti', tipo: 'reparti', titolo: 'Tutte le offerte' },
      { id: 'o', tipo: 'offerte', titolo: 'Freschi', ordine: 'sconto', quantita: 12, regola: {} },
      { id: 'i', tipo: 'immagine', titolo: '', descrizione: 'Il banco del pane', immagine: { id: ALTRO, guid: NEGOZIO }, ...ambito },
    ];
    const visibilita = visibile({ dal: '2027-01-01', aree: [AREA] });
    expect(leggiBlocchiFissi(vecchia)).toEqual({
      formato: 2,
      blocchi: [
        { posizione: 'inizio', blocco: bloccoTesto('b-sezione-2', { titolo: 'Auguri', testo: 'Buone feste', visibilita }) },
        ...BLOCCHI_PREDEFINITI.blocchi,
        { posizione: 'fine', blocco: bloccoImmagine('b-sezione-5', { visibilita }) },
      ],
    });
  });

  it('una composizione vecchia rovinata non ferma la pagina', () => {
    const rovinata = [null, 3, [], { tipo: 'testo' }, { tipo: 'testo', titolo: 'x', testo: 'y', dal: 'ieri', al: null, insegne: [], aree: [] }, { tipo: 'immagine', titolo: '', immagine: 'x' }];
    expect(leggiBlocchiFissi(rovinata)).toEqual(BLOCCHI_PREDEFINITI);
    expect(leggiBlocchiFissi([])).toEqual(BLOCCHI_PREDEFINITI);
  });
});
