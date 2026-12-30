import type { ContenutoEdizione, OffertaPubblica, OffertaRitoccata } from '../tipi';

/** Offerte inventate per i test delle funzioni pure. */
export const offertaFinta = (id: string, campi: Partial<OffertaPubblica> = {}): OffertaPubblica => ({
  id, nome: `Prodotto ${id}`, marca: null, tipo: null, formato: null, condizioni: [],
  prezzo: 2, prezzoIncerto: false, barrato: null, unita: 'pezzo', prezzoAlKg: null, sconto: null, punti: null,
  sottocosto: false, conCarta: false, etichettaMeccanica: null, reparto: null, dal: null, al: null,
  posizioni: [{ pagina: 1, riquadro: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 } }], foto: [], haRitaglio: true,
  ...campi,
});

export const ritoccataFinta = (id: string, campi: Partial<OffertaRitoccata> = {}): OffertaRitoccata =>
  ({ ...offertaFinta(id, campi), nota: null, evidenza: null, ...campi });

export const contenutoFinto = (offerte: OffertaPubblica[], campi: Partial<ContenutoEdizione> = {}): ContenutoEdizione => ({
  formato: 1, insegna: 'Insegna di prova', area: 'Area di prova', improntaPdf: '0123456789abcdef', proporzioni: [0.7, 0.7], offerte, ...campi,
});
