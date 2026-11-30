import { intervalloDaParametri, validitaNellIntervallo, ANCORE_DATA, RELAZIONI_VALIDITA } from './dateDinamicheApi';
import { leggiPercorso } from './apiQuery';
import type { FiltroApiDato } from '../models/api_gdo';
import type { ParametroDato } from './parametriApi';

/**
 * Catalogo dei dati che una GDO può chiamare dalle API (spec fidelity/api-per-gdo): quelli che le
 * pagine di visualizzazione già leggono, più le referenze e i file del plugin. Ogni dato dichiara i suoi
 * parametri e i campi che offre; la lettura usa gli stessi servizi delle pagine, sullo stato di adesso.
 */

/** `url`: un indirizzo che Fidelity restituisce completo (con l'origine del server), mai relativo. */
export type TipoCampo = 'testo' | 'numero' | 'booleano' | 'data' | 'oggetto' | 'url';

export interface CampoCatalogo {
  campo: string;
  tipo: TipoCampo;
  etichetta: string;
}

export interface AmbitoLettura {
  idGdo: string;
}

/** Quello che serve ai dati dai servizi dell'applicazione: piccolo, così si prova senza database. */
export interface SorgentiDati {
  consultazione: {
    getVolantini(filtri: Record<string, unknown>, ambito: AmbitoLettura): Promise<{ kit: unknown[]; totale: number }>;
    getPromozioniVolantini(filtri: Record<string, unknown>, ambito: AmbitoLettura): Promise<{ promozioni: unknown[]; totale: number }>;
  };
  puntiVendita: {
    elenca(idGdo: string): Promise<Record<string, unknown>[]>;
    volantiniAttivi(idGdo: string, idPuntoVendita: string): Promise<unknown[]>;
  };
  insight: {
    getFlyerInsights(idKit: string, ambito: AmbitoLettura): Promise<Record<string, unknown>>;
    edizionePrecedente(idKit: string, ambito: AmbitoLettura): Promise<Record<string, unknown> | null>;
  };
  esterne: {
    getRefs(params: { filters?: FiltroApiDato[][]; template_id: string[] }): Promise<{
      risposta: { id_promo: string; nome_promo: string; validita_dal: unknown; validita_al: unknown; kit?: { id_kit: string; id_template: string; referenze?: Record<string, unknown>[] }[] }[];
    }>;
    getFiles(params: { filters?: FiltroApiDato[][]; tipo_export?: string[] }): Promise<{ files: unknown[] }>;
  };
}

/** Un dato che si collega a questo: il suo parametro si riempie con un campo della riga. Serve alle scorciatoie del costruttore. */
export interface CollegamentoApi {
  dato: string;
  parametro: string;
  daCampo: string;
  titolo: string;
}

export interface DatoApi {
  codice: string;
  titolo: string;
  descrizione: string;
  parametri: readonly ParametroDato[];
  campi: readonly CampoCatalogo[];
  collegamenti?: readonly CollegamentoApi[];
  /** Il dato ha campi che dipendono dall'installazione (dataFields...): si può scrivere anche un percorso non elencato. */
  campiLiberi: boolean;
  /** Percorsi della validità di una riga: il dato accetta validaDal, validaAl e validaCome. `chiave` toglie i doppioni fra periodi. */
  validita?: { dal: string; al: string; chiave: string };
  leggi(sorgenti: SorgentiDati, parametri: Record<string, unknown>, idGdo: string): Promise<unknown[]>;
}

/** Tetto di righe lette per una chiamata: oltre, il dato va ristretto con i parametri. */
export const MAX_RIGHE_LETTE = 5000;

const PERIODO: ParametroDato = {
  nome: 'periodo', tipo: 'testo', titolo: 'Periodo', valori: ['attivi', 'prossimi', 'storico'],
  descrizione: 'Attivi, prossimi o storico, come nelle pagine di visualizzazione. Senza periodo: attivi; con validaDal o validaAl: tutti.',
};
const CERCA: ParametroDato = { nome: 'cerca', tipo: 'testo', titolo: 'Cerca', descrizione: 'Testo da cercare nel titolo o nel nome.' };
const ID_PROMO: ParametroDato = { nome: 'idPromo', tipo: 'testo', titolo: 'Promozione', descrizione: 'Identificativo della promozione.' };
const ID_AREA: ParametroDato = { nome: 'idArea', tipo: 'testo', titolo: 'Area', descrizione: 'Identificativo dell\'area.' };
const ID_CANALE: ParametroDato = { nome: 'idCanale', tipo: 'testo', titolo: 'Canale', descrizione: 'Identificativo del canale (l\'insegna).' };
const FILTRI: ParametroDato = {
  nome: 'filtri', tipo: 'filtri', titolo: 'Filtri sui campi',
  descrizione: 'Gruppi di condizioni sui campi: dentro un gruppo valgono tutte, fra gruppi basta una.',
};

const PARAMETRI_VALIDITA: readonly ParametroDato[] = [
  {
    nome: 'validaDal', tipo: 'data', titolo: 'Valida dal',
    descrizione: `Inizio dell'intervallo di validità: una data AAAA-MM-GG o un'espressione calcolata alla chiamata (${ANCORE_DATA.join(', ')}, con scostamento +7g, -1m, +2s, +1a).`,
  },
  {
    nome: 'validaAl', tipo: 'data', titolo: 'Valida al',
    descrizione: 'Fine dell\'intervallo di validità, stesse forme di validaDal. Si può indicare un solo estremo.',
  },
  {
    nome: 'validaCome', tipo: 'testo', titolo: 'Relazione con l\'intervallo', valori: RELAZIONI_VALIDITA,
    descrizione: 'Senza: sovrapposta. sovrapposta: valida in un giorno qualsiasi dell\'intervallo; contenuta: tutta dentro; contiene: copre tutto l\'intervallo; inizia o finisce: l\'inizio o la fine cadono dentro.',
  },
];

const PERIODI = ['attivi', 'prossimi', 'storico'] as const;

/**
 * Aggiunge a un dato con validità i parametri validaDal, validaAl e validaCome. Con un intervallo e senza
 * periodo esplicito legge tutti i periodi (altrimenti il passato resterebbe fuori) e poi filtra le righe.
 */
const conValidita = (dato: DatoApi): DatoApi => {
  const v = dato.validita;
  if (!v) return dato;
  return {
    ...dato,
    parametri: [...dato.parametri, ...PARAMETRI_VALIDITA],
    leggi: async (s, p, idGdo) => {
      const intervallo = intervalloDaParametri(p);
      if (!intervallo) return dato.leggi(s, p, idGdo);
      let righe: unknown[];
      if (dato.parametri.some(x => x.nome === 'periodo') && p.periodo === undefined) {
        const perPeriodo = await Promise.all(PERIODI.map(periodo => dato.leggi(s, { ...p, periodo }, idGdo)));
        const viste = new Set<unknown>();
        righe = perPeriodo.flat().filter(r => {
          const chiave = leggiPercorso(r, v.chiave);
          if (chiave === undefined) return true;
          if (viste.has(chiave)) return false;
          viste.add(chiave);
          return true;
        });
      } else {
        righe = await dato.leggi(s, p, idGdo);
      }
      return righe.filter(r => validitaNellIntervallo(leggiPercorso(r, v.dal), leggiPercorso(r, v.al), intervallo)).slice(0, MAX_RIGHE_LETTE);
    },
  };
};

const definito = (filtri: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(filtri).filter(([, v]) => v !== undefined && v !== null && v !== ''));

/** Legge tutte le pagine di un elenco impaginato, fino a MAX_RIGHE_LETTE righe. */
const tutteLePagine = async (
  dimensione: number,
  leggiPagina: (pagina: number) => Promise<{ righe: unknown[]; totale: number }>
): Promise<unknown[]> => {
  const righe: unknown[] = [];
  for (let pagina = 1; righe.length < MAX_RIGHE_LETTE; pagina += 1) {
    const esito = await leggiPagina(pagina);
    righe.push(...esito.righe);
    if (esito.righe.length === 0 || pagina * dimensione >= esito.totale) break;
  }
  return righe.slice(0, MAX_RIGHE_LETTE);
};

const testo = (campo: string, etichetta: string): CampoCatalogo => ({ campo, tipo: 'testo', etichetta });
const numero = (campo: string, etichetta: string): CampoCatalogo => ({ campo, tipo: 'numero', etichetta });
const data = (campo: string, etichetta: string): CampoCatalogo => ({ campo, tipo: 'data', etichetta });
const indirizzo = (campo: string, etichetta: string): CampoCatalogo => ({ campo, tipo: 'url', etichetta });

const confrontaTesto = (valore: unknown, voluto: unknown): boolean =>
  typeof voluto !== 'string' || voluto === '' || String(valore ?? '').toLowerCase() === voluto.toLowerCase();

const DATI_BASE: readonly DatoApi[] = [
  {
    codice: 'volantini',
    titolo: 'Volantini',
    collegamenti: [
      { dato: 'insight_volantino', parametro: 'idKit', daCampo: 'id', titolo: 'Con gli insight' },
      { dato: 'confronto_edizione', parametro: 'idKit', daCampo: 'id', titolo: 'Con il confronto con l\'edizione precedente' },
    ],
    descrizione: 'I volantini pubblicati, come nella pagina Volantini: promozione, area, canale e copertina.',
    parametri: [PERIODO, CERCA, ID_PROMO, ID_AREA, ID_CANALE],
    campiLiberi: false,
    validita: { dal: 'promo.validitaDal', al: 'promo.validitaAl', chiave: 'id' },
    campi: [
      testo('id', 'Identificativo del volantino'), testo('titolo', 'Titolo'),
      testo('promo.id', 'Promozione (id)'), testo('promo.nome', 'Promozione'), data('promo.validitaDal', 'Valido dal'), data('promo.validitaAl', 'Valido al'),
      testo('promo.codiceIniziativa', 'Codice iniziativa'),
      testo('area.id', 'Area (id)'), testo('area.nome', 'Area'), testo('canale.id', 'Canale (id)'), testo('canale.nome', 'Canale'),
      numero('numeroFile', 'Numero di file'), testo('copertina.id', 'Copertina (id file)'), testo('copertina.nome', 'Copertina (nome file)'), indirizzo('copertina.anteprima', 'Copertina (miniatura)'),
    ],
    leggi: (s, p, idGdo) => tutteLePagine(200, async pagina => {
      const esito = await s.consultazione.getVolantini(definito({ periodo: p.periodo ?? 'attivi', cerca: p.cerca, idPromo: p.idPromo, idArea: p.idArea, idCanale: p.idCanale, pagina, dimensione: 200 }), { idGdo });
      return { righe: esito.kit, totale: esito.totale };
    }),
  },
  {
    codice: 'promozioni',
    titolo: 'Promozioni',
    collegamenti: [{ dato: 'volantini', parametro: 'idPromo', daCampo: 'promo.id', titolo: 'Con i loro volantini' }],
    descrizione: 'Le promozioni con i loro volantini, come nella pagina Promozioni: quanti kit e punti vendita.',
    parametri: [PERIODO, CERCA, ID_PROMO, ID_AREA, ID_CANALE, { nome: 'anno', tipo: 'intero', titolo: 'Anno', descrizione: 'Anno dell\'inizio di validità.' }],
    campiLiberi: false,
    validita: { dal: 'promo.validitaDal', al: 'promo.validitaAl', chiave: 'promo.id' },
    campi: [
      testo('promo.id', 'Promozione (id)'), testo('promo.nome', 'Promozione'), data('promo.validitaDal', 'Valida dal'), data('promo.validitaAl', 'Valida al'),
      testo('promo.codiceIniziativa', 'Codice iniziativa'), numero('numeroKit', 'Numero di volantini'), numero('numeroPuntiVendita', 'Punti vendita stampati'),
      testo('copertina.id', 'Copertina (id file)'), indirizzo('copertina.anteprima', 'Copertina (miniatura)'),
    ],
    leggi: (s, p, idGdo) => tutteLePagine(48, async pagina => {
      const esito = await s.consultazione.getPromozioniVolantini(definito({ periodo: p.periodo ?? 'attivi', cerca: p.cerca, idPromo: p.idPromo, idArea: p.idArea, idCanale: p.idCanale, anno: p.anno, pagina, dimensione: 48 }), { idGdo });
      return { righe: esito.promozioni, totale: esito.totale };
    }),
  },
  {
    codice: 'prodotti',
    titolo: 'Prodotti dei volantini',
    descrizione: 'Le referenze dei template kit scelti, con i campi dell\'installazione (prezzo, marca, reparto…) e la promozione.',
    parametri: [
      { nome: 'template', tipo: 'elenco', titolo: 'Template kit', obbligatorio: true, descrizione: 'Identificativi dei template kit da cui leggere.' },
      FILTRI,
    ],
    campiLiberi: true,
    validita: { dal: '_promo.validita_dal', al: '_promo.validita_al', chiave: 'id' },
    campi: [testo('descrizione', 'Descrizione'), testo('_promo.id_promo', 'Promozione (id)'), testo('_promo.nome_promo', 'Promozione'), data('_promo.validita_dal', 'Valida dal'), data('_promo.validita_al', 'Valida al'), testo('_kit.id_kit', 'Volantino (id)')],
    leggi: async (s, p) => {
      const esito = await s.esterne.getRefs({ filters: (p.filtri as FiltroApiDato[][] | undefined)?.length ? (p.filtri as FiltroApiDato[][]) : undefined, template_id: p.template as string[] });
      return (esito.risposta ?? []).flatMap(promo => (promo.kit ?? []).flatMap(kit => (kit.referenze ?? []).map(ref => ({
        ...ref,
        _promo: { id_promo: promo.id_promo, nome_promo: promo.nome_promo, validita_dal: promo.validita_dal, validita_al: promo.validita_al },
        _kit: { id_kit: kit.id_kit, id_template: kit.id_template },
      })))).slice(0, MAX_RIGHE_LETTE);
    },
  },
  {
    codice: 'file',
    titolo: 'File esportati',
    descrizione: 'I file esportati dei kit (PDF, immagini…) per tipo di export, con i loro metadati.',
    parametri: [
      { nome: 'tipo_export', tipo: 'elenco', titolo: 'Tipi di export', obbligatorio: true, descrizione: 'Codici dei tipi di export (VOL, WEB…).' },
      FILTRI,
    ],
    campiLiberi: true,
    campi: [testo('id', 'Identificativo'), testo('nome', 'Nome del file')],
    leggi: async (s, p) => {
      const esito = await s.esterne.getFiles({ filters: (p.filtri as FiltroApiDato[][] | undefined)?.length ? (p.filtri as FiltroApiDato[][]) : undefined, tipo_export: p.tipo_export as string[] });
      return (esito.files ?? []).slice(0, MAX_RIGHE_LETTE);
    },
  },
  {
    codice: 'punti_vendita',
    titolo: 'Punti vendita',
    collegamenti: [{ dato: 'volantini_punto_vendita', parametro: 'idPuntoVendita', daCampo: 'id', titolo: 'Con i volantini attivi' }],
    descrizione: 'L\'anagrafica dei punti vendita della GDO, come nella consultazione.',
    parametri: [
      CERCA,
      { nome: 'regione', tipo: 'testo', titolo: 'Regione', descrizione: 'Nome della regione.' },
      { nome: 'provincia', tipo: 'testo', titolo: 'Provincia', descrizione: 'Sigla o nome della provincia.' },
      { nome: 'citta', tipo: 'testo', titolo: 'Città', descrizione: 'Nome della città.' },
      ID_CANALE, ID_AREA,
    ],
    campiLiberi: true,
    campi: [
      testo('id', 'Identificativo'), testo('nome', 'Nome'), testo('ragioneSociale', 'Ragione sociale'), testo('indirizzo', 'Indirizzo'), testo('cap', 'CAP'),
      testo('citta', 'Città'), testo('provincia', 'Provincia'), testo('regione', 'Regione'), testo('telefono', 'Telefono'),
      testo('canale.id', 'Canale (id)'), testo('canale.nome', 'Canale'), testo('area.id', 'Area (id)'), testo('area.nome', 'Area'),
      numero('coordinate.lat', 'Latitudine'), numero('coordinate.lon', 'Longitudine'),
    ],
    leggi: async (s, p, idGdo) => {
      const ricerca = typeof p.cerca === 'string' ? p.cerca.toLowerCase() : '';
      return (await s.puntiVendita.elenca(idGdo))
        .filter(pv => {
          const canale = pv.canale as { id?: string } | null;
          const area = pv.area as { id?: string } | null;
          return confrontaTesto(pv.regione, p.regione) && confrontaTesto(pv.provincia, p.provincia) && confrontaTesto(pv.citta, p.citta)
            && (typeof p.idCanale !== 'string' || canale?.id === p.idCanale) && (typeof p.idArea !== 'string' || area?.id === p.idArea)
            && (ricerca === '' || [pv.nome, pv.citta, pv.indirizzo, pv.ragioneSociale].some(v => String(v ?? '').toLowerCase().includes(ricerca)));
        })
        .slice(0, MAX_RIGHE_LETTE);
    },
  },
  {
    codice: 'volantini_punto_vendita',
    titolo: 'Volantini di un punto vendita',
    descrizione: 'I volantini attivi di un punto vendita, con i file da scaricare.',
    parametri: [{ nome: 'idPuntoVendita', tipo: 'testo', titolo: 'Punto vendita', obbligatorio: true, descrizione: 'Identificativo del punto vendita.' }],
    campiLiberi: false,
    validita: { dal: 'promo.validita_dal', al: 'promo.validita_al', chiave: 'id_kit' },
    campi: [testo('id_kit', 'Volantino (id)'), testo('titolo_kit', 'Titolo'), testo('promo.id', 'Promozione (id)'), testo('promo.nome', 'Promozione'), data('promo.validita_dal', 'Valido dal'), data('promo.validita_al', 'Valido al')],
    leggi: async (s, p, idGdo) => (await s.puntiVendita.volantiniAttivi(idGdo, p.idPuntoVendita as string)).slice(0, MAX_RIGHE_LETTE),
  },
  {
    codice: 'insight_volantino',
    titolo: 'Insight di un volantino',
    descrizione: 'Le referenze di un volantino con la loro posizione (pagina, ingombro) e i campi degli insight.',
    parametri: [{ nome: 'idKit', tipo: 'testo', titolo: 'Volantino', obbligatorio: true, descrizione: 'Identificativo del volantino (kit).' }],
    campiLiberi: true,
    campi: [
      testo('id', 'Referenza (id)'), numero('posizione.pag', 'Pagina'), numero('posizione.percIngombro', 'Ingombro in %'),
      testo('_volantino.titolo', 'Titolo del volantino'), numero('_volantino.totaleReferenze', 'Referenze del volantino'), numero('_volantino.totalePagine', 'Pagine del volantino'),
      testo('_volantino.nomePromo', 'Promozione'), data('_volantino.validitaDal', 'Valido dal'), data('_volantino.validitaAl', 'Valido al'),
    ],
    leggi: async (s, p, idGdo) => {
      const insight = await s.insight.getFlyerInsights(p.idKit as string, { idGdo });
      const contesto = (insight.contesto ?? {}) as Record<string, unknown>;
      const volantino = {
        idKit: insight.guidIdKitRuntime, titolo: contesto.titolo, nomePromo: contesto.nomePromo ?? null,
        validitaDal: contesto.validitaDal ?? null, validitaAl: contesto.validitaAl ?? null,
        totaleReferenze: insight.totaleReferenze, totalePagine: insight.totalePagine,
      };
      return (Array.isArray(insight.referenze) ? insight.referenze as Record<string, unknown>[] : []).map(r => ({ ...r, _volantino: volantino })).slice(0, MAX_RIGHE_LETTE);
    },
  },
  {
    codice: 'confronto_edizione',
    titolo: 'Confronto con l\'edizione precedente',
    descrizione: 'Il confronto di un volantino con la sua edizione precedente: sintesi, spazio per reparto, prodotti entrati e usciti. Una riga sola, o nessuna se manca l\'edizione precedente.',
    parametri: [{ nome: 'idKit', tipo: 'testo', titolo: 'Volantino', obbligatorio: true, descrizione: 'Identificativo del volantino (kit).' }],
    campiLiberi: true,
    campi: [
      testo('edizione.idKit', 'Edizione precedente (id)'), testo('edizione.titolo', 'Titolo'), data('edizione.validitaDal', 'Valida dal'), data('edizione.validitaAl', 'Valida al'),
      numero('sintesi.referenze.attuale', 'Referenze ora'), numero('sintesi.referenze.precedente', 'Referenze prima'), numero('sintesi.referenze.differenza', 'Differenza referenze'),
      numero('sintesi.scontoMedio.attuale', 'Sconto medio ora'), numero('sintesi.scontoMedio.precedente', 'Sconto medio prima'),
    ],
    leggi: async (s, p, idGdo) => {
      const confronto = await s.insight.edizionePrecedente(p.idKit as string, { idGdo });
      return confronto ? [confronto] : [];
    },
  },
];

export const CATALOGO_DATI_API: readonly DatoApi[] = DATI_BASE.map(conValidita);

export const datoDelCatalogo = (codice: string): DatoApi | undefined => CATALOGO_DATI_API.find(d => d.codice === codice);

/** Percorsi dei campi `url` del dato: i valori relativi (/olimpo/...) escono con l'origine del server. */
export const campiUrlDi = (dato: DatoApi): Set<string> => new Set(dato.campi.filter(c => c.tipo === 'url').map(c => c.campo));

/** Rende completo un indirizzo relativo; uno già completo, o un valore che non è un percorso, resta com'è. */
export const urlCompleto = (valore: unknown, origine: string): unknown =>
  typeof valore === 'string' && valore.startsWith('/') && !valore.startsWith('//') ? `${origine.replace(/\/+$/, '')}${valore}` : valore;

/** Descrizione del dato senza la lettura: è quello che vede l'interfaccia. */
export const descrivi = ({ leggi: _leggi, ...resto }: DatoApi) => resto;
