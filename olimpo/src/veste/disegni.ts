import {
  applica,
  collegamento,
  componi,
  Etichetta,
  etichette,
  IDENTITA,
  latiDeiPunti,
  latiDelRettangolo,
  Lati,
  leggiTracciato,
  Matrice,
  matrice,
  NESSUNA_AREA,
  nomeNelRimando,
  numero,
  PaginaNonLeggibile,
  siVede,
  taglia,
  Tracciato,
  unisci,
  unisciTracciati,
} from './svg';
import { Sfumatura } from './tipi';

/*
 * Gli oggetti disegnati in una pagina, dall'SVG di pdftocairo. Prima vengono le definizioni (lettere,
 * maschere, immagini, sfumature), poi il disegno, che le richiama.
 *
 * pdftocairo 22.12 con cairo 1.16, nell'immagine Docker di Olimpo, e le versioni con cairo 1.18 scrivono
 * in modo diverso: `<symbol id="glyph0-1">` o `<g id="glyph-0-1">`, colori in `style` o in attributi.
 */

/** Oltre questi oggetti la pagina non si legge: le più piene dei volantini veri ne hanno 2500. */
const OGGETTI_MASSIMI = 20_000;
/**
 * Un ritaglio è una sagoma se il suo tracciato ha più di questi caratteri: sotto è un rettangolo o poco
 * più, che taglia l'oggetto e non dice niente della sua forma.
 */
const CARATTERI_DI_UNA_SAGOMA = 260;

/** Un tracciato con la matrice che lo porta nella pagina. */
export interface Segmento {
  tracciato: Tracciato;
  matrice: Matrice;
}

/** Un'immagine scritta nell'SVG, con le sue misure in pixel. */
export interface Immagine {
  w: number;
  h: number;
  /** `data:image/png;base64,...` */
  dati: string;
}

export interface Disegno {
  /** Dove cominciano le sue etichette nell'SVG: una, o una per lettera. */
  posizioni: number[];
  /** Anche un gruppo disegnato fra le definizioni è una foto: di lui si sa solo dove sta. */
  tipo: 'forma' | 'testo' | 'foto';
  /** L'immagine di una foto; null per un gruppo, e per forme e testi. */
  immagine: Immagine | null;
  /** La parte che si vede, al decimo di punto. */
  lati: Lati;
  colore: string | null;
  sfumatura: Sfumatura | null;
  opacita: number;
  /** Il tracciato di una forma, le lettere di un testo; vuoto per una foto e per un rettangolo semplice. */
  segmenti: Segmento[];
  /** La sagoma della maschera che ritaglia una forma, se non è un semplice rettangolo. */
  sagoma: Tracciato | null;
}

export interface PaginaDisegnata {
  /** In punti tipografici, con l'abbondanza se il PDF ce l'ha. */
  larghezza: number;
  altezza: number;
  disegni: Disegno[];
}

interface Ritaglio {
  lati: Lati;
  tracciati: string[];
}

interface Gradiente {
  lineare: boolean;
  da: [number, number];
  a: [number, number];
  matrice: Matrice;
  fermate: Array<{ a: number; colore: string | null }>;
}

/** #rrggbb da `rgb(100%, 0%, 0%)`, come scrive cairo. */
function esadecimale(colore: string | undefined): string | null {
  const [, ...canali] = colore?.match(/^rgb\(([\d.]+)%, ?([\d.]+)%, ?([\d.]+)%\)/) ?? [];
  if (canali.length === 0) return /^#[0-9a-f]{6}$/.test(colore ?? '') ? colore : null;
  return `#${canali.map((c) => Math.round(Number(c) * 2.55).toString(16).padStart(2, '0')).join('')}`;
}

const quattroDecimali = (valore: number): number => Math.round(valore * 1e4) / 1e4;
const alDecimo = (lati: Lati): Lati => lati.map((lato) => Math.round(lato * 10) / 10) as unknown as Lati;

/** Le definizioni dell'SVG, raccolte man mano che si incontrano. */
class Definizioni {
  readonly ritagli = new Map<string, Ritaglio>();
  readonly lettere = new Map<string, Tracciato>();
  readonly immagini = new Map<string, Immagine>();
  readonly gradienti = new Map<string, Gradiente>();
  private ritaglio: string | null = null;
  private gradiente: Gradiente | null = null;
  /** Gli id dei gruppi aperti; un gruppo senza id prende quello che lo contiene. */
  private readonly gruppi: Array<string | null> = [];

  leggi({ nome, chiude, sola, attributi }: Etichetta): void {
    switch (nome) {
      case 'clipPath':
        this.ritaglio = chiude || sola ? null : (attributi.get('id') ?? null);
        break;
      case 'linearGradient':
      case 'radialGradient':
        this.gradiente = chiude ? null : this.nuovoGradiente(nome, attributi);
        break;
      case 'stop':
        this.gradiente?.fermate.push({ a: quattroDecimali(numero(attributi, 'offset')), colore: esadecimale(attributi.get('stop-color')) });
        break;
      case 'g':
      case 'symbol':
        if (chiude) this.gruppi.pop();
        else if (!sola) this.gruppi.push(attributi.get('id') ?? this.gruppi[this.gruppi.length - 1] ?? null);
        break;
      case 'image':
        this.immagini.set(attributi.get('id'), leggiImmagine(attributi));
        break;
      case 'path':
        this.leggiTracciato(attributi);
        break;
      case 'rect':
        if (this.ritaglio) this.ritagli.set(this.ritaglio, { lati: rettangolo(attributi, matrice(attributi.get('transform'))), tracciati: [] });
        break;
    }
  }

  private nuovoGradiente(nome: string, attributi: Map<string, string>): Gradiente {
    const gradiente: Gradiente = {
      lineare: nome === 'linearGradient',
      da: [numero(attributi, 'x1'), numero(attributi, 'y1')],
      a: [numero(attributi, 'x2'), numero(attributi, 'y2')],
      matrice: matrice(attributi.get('gradientTransform')),
      fermate: [],
    };
    this.gradienti.set(attributi.get('id'), gradiente);
    return gradiente;
  }

  private leggiTracciato(attributi: Map<string, string>): void {
    const d = attributi.get('d') ?? '';
    if (this.ritaglio) {
      const ritaglio = this.ritagli.get(this.ritaglio) ?? { lati: NESSUNA_AREA, tracciati: [] };
      ritaglio.lati = unisci(ritaglio.lati, latiDeiPunti(leggiTracciato(d).punti, matrice(attributi.get('transform'))));
      ritaglio.tracciati.push(d);
      this.ritagli.set(this.ritaglio, ritaglio);
      return;
    }
    const gruppo = this.gruppi[this.gruppi.length - 1];
    if (gruppo?.startsWith('glyph')) this.lettere.set(gruppo, leggiTracciato(d));
  }
}

const leggiImmagine = (attributi: Map<string, string>): Immagine => ({
  w: numero(attributi, 'width'),
  h: numero(attributi, 'height'),
  dati: collegamento(attributi),
});

const rettangolo = (attributi: Map<string, string>, m: Matrice): Lati =>
  latiDelRettangolo(numero(attributi, 'x'), numero(attributi, 'y'), numero(attributi, 'width'), numero(attributi, 'height'), m);

/** Un gruppo aperto del disegno, con ciò che i suoi oggetti ereditano. */
interface Gruppo {
  matrice: Matrice;
  visibile: Lati;
  sagoma: Tracciato | null;
  riempimento: string | undefined;
  /** Le lettere che contiene: pdftocairo scrive un gruppo per ogni parola o riga. */
  lettere: Array<Segmento & { posizione: number }>;
}

const PAGINA_IN_UN_PEZZO = 'La pagina ha effetti di fusione e pdftocairo non ne separa gli oggetti';

export function leggiDisegni(svg: string): PaginaDisegnata {
  const [, larghezza, altezza] = svg.slice(0, 2000).match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/)?.map(Number) ?? [];
  if (!(larghezza > 0 && altezza > 0)) throw new PaginaNonLeggibile("L'SVG non ha le misure della pagina");

  const definizioni = new Definizioni();
  const disegni: Disegno[] = [];
  const aperti: Gruppo[] = [{ matrice: IDENTITA, visibile: [0, 0, larghezza, altezza], sagoma: null, riempimento: undefined, lettere: [] }];
  let nelleDefinizioni = false;

  const aggiungi = (gruppo: Gruppo, disegno: Pick<Disegno, 'posizioni' | 'tipo' | 'lati'> & Partial<Disegno>): void => {
    const lati = taglia(disegno.lati, gruppo.visibile);
    if (!siVede(lati)) return;
    if (disegni.length === OGGETTI_MASSIMI) throw new PaginaNonLeggibile('La pagina ha troppi oggetti');
    disegni.push({ immagine: null, colore: null, sfumatura: null, opacita: 1, segmenti: [], sagoma: null, ...disegno, lati: alDecimo(lati) });
  };

  const chiudiGruppo = (): void => {
    const gruppo = aperti.pop();
    if (aperti.length === 0) throw new PaginaNonLeggibile('SVG non riconosciuto');
    if (gruppo.lettere.length === 0) return;
    aggiungi(gruppo, {
      posizioni: gruppo.lettere.map((lettera) => lettera.posizione),
      tipo: 'testo',
      lati: gruppo.lettere.map((lettera) => latiDeiPunti(lettera.tracciato.punti, lettera.matrice)).reduce(unisci),
      colore: esadecimale(gruppo.riempimento),
      segmenti: gruppo.lettere,
    });
  };

  const richiama = (gruppo: Gruppo, { attributi, inizio }: Etichetta): void => {
    const nome = collegamento(attributi).slice(1);
    if (nome.startsWith('glyph')) {
      const tracciato = definizioni.lettere.get(nome);
      // Lo spazio è una lettera senza disegno
      if (!tracciato?.comandi) return;
      const spostata = componi(gruppo.matrice, [1, 0, 0, 1, numero(attributi, 'x'), numero(attributi, 'y')]);
      gruppo.lettere.push({ tracciato, matrice: spostata, posizione: inizio });
      return;
    }
    const immagine = definizioni.immagini.get(nome) ?? null;
    const lati = immagine
      ? latiDelRettangolo(0, 0, immagine.w, immagine.h, componi(gruppo.matrice, matrice(attributi.get('transform'))))
      : gruppo.visibile;
    aggiungi(gruppo, { posizioni: [inizio], tipo: 'foto', immagine, lati });
  };

  const disegna = (gruppo: Gruppo, { attributi, inizio }: Etichetta): void => {
    const m = componi(gruppo.matrice, matrice(attributi.get('transform')));
    const tracciato = leggiTracciato(attributi.get('d') ?? '');
    const gradiente = definizioni.gradienti.get(nomeNelRimando(attributi.get('fill')) ?? '');
    aggiungi(gruppo, {
      posizioni: [inizio],
      tipo: 'forma',
      lati: latiDeiPunti(tracciato.punti, m),
      ...(gradiente ? riempimentoSfumato(gradiente, m) : { colore: esadecimale(attributi.get('fill')) }),
      opacita: numero(attributi, 'fill-opacity', 1),
      segmenti: [{ tracciato, matrice: m }],
      sagoma: gruppo.sagoma,
    });
  };

  for (const etichetta of etichette(svg)) {
    const { nome, chiude, sola, attributi, inizio } = etichetta;
    const gruppo = aperti[aperti.length - 1];
    if (nome === 'defs') nelleDefinizioni = !chiude && !sola;
    else if (nelleDefinizioni) definizioni.leggi(etichetta);
    else if (nome === 'g' && chiude) chiudiGruppo();
    else if (chiude) continue;
    else if (nome === 'g') {
      // cairo 1.18: con una fusione la pagina intera passa nelle definizioni, e qui resta un rettangolo filtrato
      if (attributi.has('filter')) throw new PaginaNonLeggibile(PAGINA_IN_UN_PEZZO);
      if (!sola) aperti.push(apri(gruppo, attributi, definizioni));
    } else if (nome === 'path') disegna(gruppo, etichetta);
    else if (nome === 'use') richiama(gruppo, etichetta);
    else if (nome === 'image' || nome === 'rect') {
      const lati = rettangolo(attributi, componi(gruppo.matrice, matrice(attributi.get('transform'))));
      if (nome === 'rect') aggiungi(gruppo, { posizioni: [inizio], tipo: 'forma', lati, colore: esadecimale(attributi.get('fill')) });
      else aggiungi(gruppo, { posizioni: [inizio], tipo: 'foto', lati, immagine: leggiImmagine(attributi) });
    }
  }

  const soloGruppi = disegni.every((disegno) => disegno.tipo === 'foto' && !disegno.immagine);
  if (disegni.length > 0 && soloGruppi) throw new PaginaNonLeggibile(PAGINA_IN_UN_PEZZO);
  return { larghezza, altezza, disegni };
}

function apri(padre: Gruppo, attributi: Map<string, string>, definizioni: Definizioni): Gruppo {
  const ritaglio = definizioni.ritagli.get(nomeNelRimando(attributi.get('clip-path')) ?? '');
  const caratteri = ritaglio?.tracciati.reduce((somma, d) => somma + d.length, 0) ?? 0;
  const trasformazione = attributi.get('transform');
  return {
    matrice: trasformazione ? componi(padre.matrice, matrice(trasformazione)) : padre.matrice,
    visibile: ritaglio ? taglia(padre.visibile, ritaglio.lati) : padre.visibile,
    sagoma: caratteri > CARATTERI_DI_UNA_SAGOMA ? unisciTracciati(ritaglio.tracciati.map(leggiTracciato)) : padre.sagoma,
    riempimento: attributi.get('fill') ?? padre.riempimento,
    lettere: [],
  };
}

/** Una sfumatura lineare come in CSS; di una radiale solo il colore di mezzo. */
function riempimentoSfumato({ lineare, da, a, matrice: propria, fermate }: Gradiente, m: Matrice): Pick<Disegno, 'colore' | 'sfumatura'> {
  if (fermate.length < 2) return { colore: null, sfumatura: null };
  if (!lineare) return { colore: fermate[Math.floor(fermate.length / 2)].colore, sfumatura: null };
  const nellaPagina = (punto: [number, number]) => applica(m, ...applica(propria, ...punto));
  const [[x0, y0], [x1, y1]] = [nellaPagina(da), nellaPagina(a)];
  const gradi = (Math.atan2(x1 - x0, y0 - y1) * 180) / Math.PI;
  return { colore: null, sfumatura: { angolo: Math.round((gradi + 360) % 360), fermate } };
}
