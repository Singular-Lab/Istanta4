import { CAPITOLO_SENZA_SCELTE, type SceltaCapitolo, VISIBILE_A_TUTTI } from '../../../../lib/sitoWeb/regia/tipi';
import type { ContenutoEdizione, OffertaPubblica } from '../../../../lib/sitoWeb/tipi';
import type { GraficaConosciuta, LetturaVeste } from '../../../../lib/sitoWeb/veste/tipi';
import type { VolantinoLetto } from '../../interfaces/IEdizioneWebService';
import type { NegozioDelSito } from '../../interfaces/IRegiaService';
import type { IndirizzoDelSito, VolantinoDelSito } from '../../repositories/SitoPubblicoRepository';

/** Dati inventati per i test del sito delle offerte. */

export const KIT = '11111111-1111-4111-8111-111111111111';
export const ALTRO_KIT = '22222222-2222-4222-8222-222222222222';
export const CANALE = '33333333-3333-4333-8333-333333333333';
export const AREA = '44444444-4444-4444-8444-444444444444';
export const GUID_PDF = '55555555-5555-4555-8555-555555555555';
export const IMPRONTA = '0123456789abcdef';

export const offerta = (id: string, altro: Partial<OffertaPubblica> = {}): OffertaPubblica => ({
  id, nome: `Prodotto ${id}`, marca: null, tipo: null, formato: null, condizioni: [], prezzo: 1.99, prezzoIncerto: false, barrato: null,
  unita: 'pezzo', prezzoAlKg: null, sconto: null, punti: null, sottocosto: false, conCarta: false, etichettaMeccanica: null, reparto: 'Dispensa',
  dal: null, al: null, posizioni: [{ pagina: 1, riquadro: { x: 0.1, y: 0.2, w: 0.3, h: 0.25 } }], foto: [], haRitaglio: true, ...altro,
});

/** Un'edizione: `chiavi` dice i prodotti di ogni offerta, altrimenti la chiave e' "chiave-<id>". */
export const edizione = (
  idKit: string, offerte: OffertaPubblica[], { chiavi, ...contenuto }: Partial<ContenutoEdizione> & { chiavi?: Record<string, string[]> } = {}
): VolantinoLetto => ({
  idKit,
  contenuto: { formato: 1, insegna: 'Superstore', area: 'Nord', improntaPdf: IMPRONTA, proporzioni: [0.75, 0.75], offerte, ...contenuto },
  privato: { idPdf: GUID_PDF, chiavi: chiavi ?? Object.fromEntries(offerte.map(({ id }) => [id, [`chiave-${id}`]])), semaforo: { colore: 'verde' } },
});

export const indirizzo = (altro: Partial<IndirizzoDelSito> = {}): IndirizzoDelSito =>
  ({ id: 'id-indirizzo', idCanale: CANALE, idArea: AREA, insegna: 'Superstore', area: 'Nord', percorso: 'superstore/nord', ...altro });

export const volantino = (idKit: string, altro: Partial<VolantinoDelSito> = {}): VolantinoDelSito => ({
  idKit, idCanale: CANALE, idArea: AREA, idPromo: 'PROMO-1', idFormato: 'formato-1', idEdizione: `edizione-${idKit}`,
  dal: '2027-01-05', al: '2027-01-18', visibileDal: '2027-01-05', nomeSito: null, inEvidenza: false, versioneVeste: null, ...altro,
});

export const NEGOZIO = 'a1b2c3d4-0000-4000-8000-000000000001';
export const PERCORSO_NEGOZIO = '/offerte/negozio/a1b2c3d4-via-roma';

export const negozio = (altro: Partial<NegozioDelSito> = {}): NegozioDelSito => ({
  id: NEGOZIO, nome: 'Via Roma', indirizzo: 'Via Roma 1, Prova', idCanale: CANALE, idArea: AREA, insegna: 'Superstore', area: 'Nord', ...altro,
});

// ─── La veste ───────────────────────────────────────────────────────

/** Le impronte delle immagini della veste. */
export const TITOLO = 'aaaa000000000001';
export const SCENA = 'aaaa000000000002';
export const TESTATA_FRESCHI = 'aaaa000000000003';
export const TESTATA_CLUB = 'aaaa000000000004';
/** Le grafiche delle testate: danno l'id al loro capitolo. */
export const FRESCHI = '99999999-0000-4000-8000-000000000001';
export const CLUB = '99999999-0000-4000-8000-000000000002';

const immagine = (impronta: string) => ({ impronta, larghezza: 600, altezza: 200 });
const letta = { riquadro: { x: 0, y: 0, w: 1, h: 0.2 }, elementi: [1], segni: [] };

/** Un titolo, un fondo con una foto e due capitoli: i freschi a pagina 2, il club a pagina 3. */
export const lettura = (altro: Partial<LetturaVeste> = {}): LetturaVeste => ({
  titolo: { ...letta, dubbi: [], immagine: immagine(TITOLO), grafica: null },
  fondo: { tinta: '#004488', sfumatura: null, scena: immagine(SCENA) },
  capitoli: [
    { pagine: [2], tinta: null, testata: { ...letta, pagina: 2, grafica: FRESCHI, immagine: immagine(TESTATA_FRESCHI) } },
    { pagine: [3], tinta: null, testata: { ...letta, pagina: 3, grafica: CLUB, immagine: immagine(TESTATA_CLUB) } },
  ],
  ...altro,
});

export const testata = (id: string, testo: string | null): GraficaConosciuta =>
  ({ id, ruolo: 'testata', segni: [], testo, immagine: null, confermata: testo !== null });

/** Un'offerta stampata in una pagina. */
export const aPagina = (id: string, pagina: number, altro: Partial<OffertaPubblica> = {}): OffertaPubblica =>
  offerta(id, { posizioni: [{ pagina, riquadro: { x: 0.1, y: 0.2, w: 0.3, h: 0.25 } }], ...altro });

// ─── La regia ───────────────────────────────────────────────────────

export const scelta = ({ visibilita, ...altro }: Partial<Omit<SceltaCapitolo, 'visibilita'>> & { visibilita?: Partial<SceltaCapitolo['visibilita']> }): SceltaCapitolo =>
  ({ ...CAPITOLO_SENZA_SCELTE, ...altro, visibilita: { ...VISIBILE_A_TUTTI, ...visibilita } });
