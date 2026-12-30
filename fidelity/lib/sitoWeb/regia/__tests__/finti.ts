import { ritoccataFinta } from '../../__tests__/offerteFinte';
import type { OffertaRitoccata } from '../../tipi';
import type { GraficaConosciuta, ImmagineVeste, LetturaVeste } from '../../veste/tipi';
import {
  CAPITOLO_SENZA_SCELTE,
  VISIBILE_A_TUTTI,
  type BloccoImmagine,
  type BloccoOfferte,
  type BloccoTesto,
  type CapitoloDelVolantino,
  type ContestoVisita,
  type RegolaOfferte,
  type SceltaCapitolo,
  type Visibilita,
} from '../tipi';

/** Dati inventati per i test della regia. */

export const OGGI = '2027-01-13'; // un mercoledì
export const CANALE = 'aaaaaaaa-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
export const AREA = 'bbbbbbbb-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
export const NEGOZIO = 'cccccccc-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
export const ALTRO = 'dddddddd-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

export const CONTESTO: ContestoVisita = { oggi: OGGI, giorno: OGGI, idCanale: CANALE, idArea: AREA, idPuntoVendita: null };

export const REGOLA_LIBERA: RegolaOfferte = { reparto: null, meccanica: null, scontoMinimo: null, prezzoMassimo: null };

export const visibile = (campi: Partial<Visibilita>): Visibilita => ({ ...VISIBILE_A_TUTTI, ...campi });
export const scelta = (campi: Partial<SceltaCapitolo>): SceltaCapitolo => ({ ...CAPITOLO_SENZA_SCELTE, ...campi });

export const immagineFinta = (impronta: string): ImmagineVeste => ({ impronta, larghezza: 600, altezza: 200 });

export const graficaFinta = (id: string, campi: Partial<GraficaConosciuta> = {}): GraficaConosciuta =>
  ({ id, ruolo: 'testata', segni: [], testo: null, immagine: immagineFinta(id), confermata: true, ...campi });

/** Un'offerta stampata nelle pagine date. */
export const inPagina = (id: string, pagine: number[], campi: Partial<OffertaRitoccata> = {}): OffertaRitoccata =>
  ritoccataFinta(id, { posizioni: pagine.map(pagina => ({ pagina, riquadro: null })), ...campi });

type CapitoloFinto = { pagine: number[]; grafica?: string; tinta?: string | null; colore?: string };

export const letturaFinta = (capitoli: CapitoloFinto[], campi: Partial<LetturaVeste> = {}): LetturaVeste => ({
  titolo: null,
  fondo: { tinta: '#123456', sfumatura: null, scena: null },
  capitoli: capitoli.map(({ pagine, grafica, tinta = null, colore }) => ({
    pagine,
    tinta,
    testata: grafica === undefined ? null : {
      riquadro: { x: 0, y: 0, w: 0.3, h: 0.1 }, elementi: [1], segni: [], pagina: pagine[0], grafica, immagine: immagineFinta(grafica), colore,
    },
  })),
  ...campi,
});

export const capitoloFinto = (id: string, offerte: string[], campi: Partial<CapitoloDelVolantino> = {}): CapitoloDelVolantino => ({
  id, nome: `Capitolo ${id}`, nomeDaConfermare: false, pagine: [2], testata: null, tinta: null, offerte, forma: 'reparto', ...campi,
});

export const bloccoTesto = (id: string, campi: Partial<BloccoTesto> = {}): BloccoTesto =>
  ({ id, tipo: 'testo', titolo: 'Avviso', testo: 'Domenica aperti', visibilita: VISIBILE_A_TUTTI, ...campi });

export const bloccoOfferte = (id: string, campi: Partial<BloccoOfferte> = {}): BloccoOfferte =>
  ({ id, tipo: 'offerte', titolo: 'Scelte', regola: REGOLA_LIBERA, ordine: 'volantino', quantita: 10, visibilita: VISIBILE_A_TUTTI, ...campi });

export const bloccoImmagine = (id: string, campi: Partial<BloccoImmagine> = {}): BloccoImmagine => ({
  id, tipo: 'immagine', titolo: '', immagine: { id: ALTRO, guid: NEGOZIO }, descrizione: 'Il banco del pane', collegamento: null, visibilita: VISIBILE_A_TUTTI, ...campi,
});
