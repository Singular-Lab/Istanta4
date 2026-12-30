import { describe, expect, it } from 'vitest';
import type { OffertaRitoccata } from '../../tipi';
import { messaggiPronti } from '../messaggi';
import type { MessaggiPronti } from '../tipi';
import { inPagina } from './finti';

const URL = 'https://offerte.esempio.it/offerte/insegna/lazio';
const messaggi = (campi: Partial<Parameters<MessaggiPronti>[0]> = {}) =>
  messaggiPronti({ insegna: 'Insegna di prova', titolo: 'Taglio Netto', dal: '2026-11-04', al: '2026-11-17', offerte: [], url: URL, ...campi });

const inCopertina = (id: string, campi: Partial<OffertaRitoccata> = {}) => inPagina(id, [1], { nome: `Prodotto ${id}`, ...campi });
/** Le righe delle offerte nel messaggio di partenza. */
const righe = (offerte: OffertaRitoccata[]): string[] => messaggi({ offerte, url: null })[1].testo.split('\n').slice(2);

describe('messaggi pronti', () => {
  it('anticipazione, partenza e ultimi giorni, con le date e l\'indirizzo', () => {
    const offerte = [inCopertina('a', { prezzo: 0.89 })];
    expect(messaggi({ offerte })).toEqual([
      {
        tipo: 'anticipazione', giorno: '2026-11-03',
        testo: `Da domani le nuove offerte Insegna di prova: Taglio Netto.\nValide dal 4 al 17 novembre.\nProdotto a: 0,89 € al pezzo\n${URL}`,
      },
      {
        tipo: 'partenza', giorno: '2026-11-04',
        testo: `Cominciano oggi le offerte Insegna di prova: Taglio Netto.\nValide dal 4 al 17 novembre.\nProdotto a: 0,89 € al pezzo\n${URL}`,
      },
      {
        tipo: 'ultimi-giorni', giorno: '2026-11-16',
        testo: `Ultimi due giorni per le offerte Insegna di prova: Taglio Netto.\nValide oggi e domani, fino al 17 novembre.\nProdotto a: 0,89 € al pezzo\n${URL}`,
      },
    ]);
  });

  it('senza titolo, offerte né indirizzo resta una frase intera', () => {
    expect(messaggi({ titolo: null, url: null })[0].testo).toBe('Da domani le nuove offerte Insegna di prova.\nValide dal 4 al 17 novembre.');
    expect(messaggi({ titolo: ' Buone Feste. ', url: null })[1].testo).toMatch(/^Cominciano oggi le offerte Insegna di prova: Buone Feste\.\n/);
  });

  it('una promozione di uno o due giorni non ha un messaggio per gli ultimi giorni', () => {
    const tipi = (al: string) => messaggi({ al }).map(({ tipo }) => tipo);
    expect(tipi('2026-11-04')).toEqual(['anticipazione', 'partenza']);
    expect(tipi('2026-11-05')).toEqual(['anticipazione', 'partenza']);
    expect(tipi('2026-11-06')).toEqual(['anticipazione', 'partenza', 'ultimi-giorni']);
  });

  it('i giorni passano da un mese e da un anno all\'altro', () => {
    expect(messaggi({ dal: '2027-01-01', al: '2027-01-11' }).map(({ giorno }) => giorno)).toEqual(['2026-12-31', '2027-01-01', '2027-01-10']);
    expect(messaggi({ dal: '2027-01-01', al: '2027-01-11' })[2].testo).toMatch(/fino all'11 gennaio\./);
  });
});

describe('offerte nei messaggi', () => {
  it('al massimo tre, prima quelle in evidenza', () => {
    const offerte = [inCopertina('a'), inCopertina('b'), inCopertina('c'), inPagina('d', [6], { nome: 'Prodotto d', evidenza: 1 })];
    expect(righe(offerte).map(riga => riga.split(':')[0])).toEqual(['Prodotto d', 'Prodotto a', 'Prodotto b']);
  });

  it('il prezzo ha sempre la sua unità, e dice carta, condizioni e nota', () => {
    const offerta = inCopertina('a', { marca: 'Marca', formato: '500 g', prezzo: 3.5, unita: 'etto', conCarta: true, condizioni: ['massimo 2 pezzi'], nota: 'Solo al banco' });
    expect(righe([offerta])).toEqual(["Prodotto a, Marca, 500 g: 3,50 € all'etto con la carta (massimo 2 pezzi, Solo al banco)"]);
  });

  it.each<[string, Partial<OffertaRitoccata>]>([
    ['senza prezzo', { prezzo: null }],
    ['con un prezzo incerto', { prezzo: null, prezzoIncerto: true, sconto: 50 }],
    ['con un prezzo incerto rimasto scritto', { prezzoIncerto: true }],
    ['con un prezzo che chiede punti', { punti: '500 punti' }],
    ['che comincia dopo', { dal: '2026-11-06' }],
    ['che finisce prima', { al: '2026-11-08' }],
  ])('un\'offerta %s non si scrive', (_caso, campi) => {
    expect(righe([inCopertina('a', campi), inCopertina('b')])).toEqual(['Prodotto b: 2,00 € al pezzo']);
  });

  it('negli ultimi giorni si scrive anche chi è cominciato dopo, mai chi è già finito', () => {
    const offerte = [inCopertina('a', { dal: '2026-11-10' }), inCopertina('b', { al: '2026-11-16' })];
    const testo = messaggi({ offerte })[2].testo;
    expect(testo).toContain('Prodotto a');
    expect(testo).not.toContain('Prodotto b');
  });
});
