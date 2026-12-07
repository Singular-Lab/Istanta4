import dayjs from 'dayjs';
import timezone from 'dayjs/plugin/timezone';
import utc from 'dayjs/plugin/utc';
import { QueryTypes } from 'sequelize';
import { percorsoPromozioneVolantini, STATI_PROMO_CONSULTABILI } from '../../../lib/consultazione/periodi';
import { nomeVolantino } from '../../../lib/insightVolantino/nome';
import { nomeKitConPromo } from '../../../lib/produzione/nomeKit';
import {
  STATO_LAVORAZIONE_KIT_RUNTIME,
  STATO_ORDINI_STAMPA,
  STATO_PROMO,
  TIPO_LAVORAZIONE,
} from '../../../lib/enums';
import {
  gruppiRicercaVeloceVuoti,
  LUNGHEZZA_MINIMA_RICERCA_VELOCE,
  pertinenzaRicerca,
  preparaTestoDaCercare,
  RISULTATI_PER_GRUPPO_RICERCA_VELOCE,
  testoRicercaVeloce,
  type RisultatiGruppoRicercaVeloce,
  type RisultatoRicercaVeloce,
  type RispostaRicercaVeloce,
  type TestoDaCercare,
} from '../../../lib/ricercaVeloce';
import type { AmbitoGdo, ContestoAccesso } from '../accessi/contestoAccesso';
import { RisolutoreAccessi } from '../accessi/RisolutoreAccessi';
import { sequelize } from '../db';
import type { IRicercaVeloceService, RichiedenteRicercaVeloce } from '../interfaces/IRicercaVeloceService';
import { condizioneAmbitoGdo, condizioniKit, NOME_AREA, NOME_CANALE, SOSTITUZIONI_FISSE } from '../repositories/MaterialiRepository';

dayjs.extend(utc);
dayjs.extend(timezone);

/** Le date delle promo sono giorni del calendario italiano, qualunque sia il fuso del server. */
const FUSO_PROMO = 'Europe/Rome';

/** Decide se il contesto apre la pagina (RisolutoreAccessi.puoAprire). */
export type PuoAprirePagina = (contesto: ContestoAccesso, percorso: string) => Promise<boolean>;

const puoAprireConRisolutore: PuoAprirePagina = (contesto, percorso) => RisolutoreAccessi.get().puoAprire(contesto, percorso);

/** Le pagine che aprono i risultati: un gruppo si cerca solo se l'utente ne puo' aprire almeno una. */
const PAGINA = {
  promoInCorso: '/promozioni/in-corso',
  promoStorico: '/promozioni/storico',
  odsInCorso: '/ods-in-corso',
  odsCompletati: '/ods-completati',
  volantini: '/volantini/promozioni/:idPromo',
  puntiVendita: '/punti-vendita',
} as const;

type PaginaRicerca = keyof typeof PAGINA;

/** Promo dello storico (PromoService): valide o archiviate. */
const STATI_PROMO_STORICO: readonly STATO_PROMO[] = [STATO_PROMO.VALIDA, STATO_PROMO.VALIDA_CON_ERRORI, STATO_PROMO.ARCHIVIATA];

/** Promo in corso: tutte le altre, tranne le eliminate. */
const STATI_PROMO_IN_CORSO: readonly STATO_PROMO[] = Object.values(STATO_PROMO)
  .filter(stato => stato !== STATO_PROMO.ELIMINATA && !STATI_PROMO_STORICO.includes(stato));

/** I kit che si lavorano ancora, come nella vecchia ricerca rapida. */
const STATI_KIT_IN_LAVORAZIONE: readonly STATO_LAVORAZIONE_KIT_RUNTIME[] = [
  STATO_LAVORAZIONE_KIT_RUNTIME.IN_LAVORAZIONE,
  STATO_LAVORAZIONE_KIT_RUNTIME.IN_REVISIONE,
];

/** Gli stati in parole, come nei badge dell'interfaccia (src/constants/stati.ts). */
const ETICHETTA_STATO_PROMO: Readonly<Record<STATO_PROMO, string>> = {
  [STATO_PROMO.PIANIFICATA]: 'Pianificata',
  [STATO_PROMO.IN_LAVORAZIONE]: 'In lavorazione',
  [STATO_PROMO.IN_ATTESA_DI_VALIDITA]: 'In attesa di validità',
  [STATO_PROMO.IN_SCADENZA]: 'In scadenza',
  [STATO_PROMO.IN_RITARDO]: 'In ritardo',
  [STATO_PROMO.VALIDA]: 'Valida',
  [STATO_PROMO.VALIDA_CON_ERRORI]: 'Valida con errori',
  [STATO_PROMO.ARCHIVIATA]: 'Archiviata',
  [STATO_PROMO.ELIMINATA]: 'Eliminata',
};

const ETICHETTA_STATO_KIT: Readonly<Record<STATO_LAVORAZIONE_KIT_RUNTIME, string>> = {
  [STATO_LAVORAZIONE_KIT_RUNTIME.IN_LAVORAZIONE]: 'In lavorazione',
  [STATO_LAVORAZIONE_KIT_RUNTIME.IN_LAVORAZIONE_CON_ERRORI]: 'In lavorazione con errori',
  [STATO_LAVORAZIONE_KIT_RUNTIME.IN_REVISIONE]: 'In revisione',
  [STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO]: 'Pubblicato',
  [STATO_LAVORAZIONE_KIT_RUNTIME.ELIMINATO]: 'Eliminato',
};

const ETICHETTA_STATO_ORDINE: Readonly<Record<STATO_ORDINI_STAMPA, string>> = {
  [STATO_ORDINI_STAMPA.IN_REVISIONE]: 'In revisione',
  [STATO_ORDINI_STAMPA.REVISIONATO]: 'Revisionato',
  [STATO_ORDINI_STAMPA.IN_INVIO]: 'Invio in corso',
  [STATO_ORDINI_STAMPA.FINITO]: 'Completato',
  [STATO_ORDINI_STAMPA.ERRORE]: 'Errore',
};

/** Uno stato sconosciuto resta com'e': mai mascherato da uno stato valido. */
const etichetta = <T extends string>(etichette: Readonly<Record<T, string>>, stato: string | null | undefined): string | null =>
  stato ? etichette[stato as T] ?? stato : null;

/** Il giorno di Roma in gg/mm/aaaa; null se manca o non e' una data. */
const giorno = (valore: Date | string | null | undefined): string | null => {
  if (valore === null || valore === undefined || valore === '') return null;
  const data = dayjs(valore);
  return data.isValid() ? data.tz(FUSO_PROMO).format('DD/MM/YYYY') : null;
};

/** Il periodo di validita' "gg/mm/aaaa-gg/mm/aaaa", o il solo giorno che c'e'. */
const periodo = (dal: Date | string | null | undefined, al: Date | string | null | undefined): string | null => {
  const inizio = giorno(dal);
  const fine = giorno(al);
  if (inizio && fine) return `${inizio}-${fine}`;
  return inizio ?? fine;
};

/** Le parti presenti, separate da virgola; null se non ce n'e' nessuna. */
const parti = (...valori: Array<string | null | undefined>): string | null =>
  valori.map(valore => valore?.trim()).filter(Boolean).join(', ') || null;

const millisecondi = (valore: Date | string | null | undefined): number => {
  if (valore === null || valore === undefined) return 0;
  const tempo = new Date(valore).getTime();
  return Number.isFinite(tempo) ? tempo : 0;
};

/** Un contenuto da confrontare con il testo: i campi su cui si cerca e quanto e' recente. */
interface Candidato {
  risultato: RisultatoRicercaVeloce;
  campi: ReadonlyArray<string | null | undefined>;
  /** Millisecondi: a pari pertinenza prima i piu' recenti, poi in ordine alfabetico. */
  recente: number;
}

/** I primi risultati dal piu' pertinente (inizia, contiene, tutte le parole) e il totale trovato. */
function scegliRisultati(cercato: TestoDaCercare, candidati: readonly Candidato[]): RisultatiGruppoRicercaVeloce {
  const trovati: Array<{ candidato: Candidato; pertinenza: number }> = [];
  for (const candidato of candidati) {
    const pertinenza = pertinenzaRicerca(cercato, candidato.campi);
    if (pertinenza !== null) trovati.push({ candidato, pertinenza });
  }
  trovati.sort((a, b) =>
    a.pertinenza - b.pertinenza
    || b.candidato.recente - a.candidato.recente
    || a.candidato.risultato.titolo.localeCompare(b.candidato.risultato.titolo, 'it'));
  return {
    risultati: trovati.slice(0, RISULTATI_PER_GRUPPO_RICERCA_VELOCE).map(({ candidato }) => candidato.risultato),
    totale: trovati.length,
  };
}

type Sostituzioni = Record<string, unknown>;

/** Nome di area e canale come nei filtri dei volantini: senza nome vale il codice. */
const NOME_O_CODICE_AREA = `COALESCE(NULLIF(a.nome_aree, ''), NULLIF(k.nome_area, ''), a.codice_aree, '')`;
const NOME_O_CODICE_CANALE = `COALESCE(NULLIF(c.nome_canali, ''), NULLIF(k.nome_canale, ''), c.codice_canali, '')`;

interface RigaPromo {
  id_promo: string;
  nome_promo: string;
  stato: string;
  validita_dal: Date | null;
  validita_al: Date | null;
}

interface RigaKit {
  id: string;
  id_promo: string;
  titolo: string | null;
  stato: string;
  creato_il: Date | null;
  nome_promo: string;
  nome_formato: string | null;
  nome_canale: string | null;
  nome_area: string | null;
}

interface RigaOrdine {
  id: string;
  stato: string;
  creato_il: Date | null;
  nome_promo: string;
}

interface RigaVolantino {
  id_promo: string;
  nome_promo: string;
  validita_dal: Date | null;
  validita_al: Date | null;
  id_canale: string | null;
  id_area: string | null;
  nome_canale: string;
  nome_area: string;
}

interface RigaPuntoVendita {
  id: string;
  nome: string;
  citta: string | null;
  indirizzo: string | null;
  provincia: string | null;
}

/**
 * Ricerca veloce della barra in alto (spec della ricerca veloce: contenuti della GDO, filtrati con
 * il permesso della pagina che li apre). Ogni gruppo legge solo le righe della GDO e le colonne che
 * servono, poi il testo si confronta qui (minuscole e accenti come nel browser, lib/ricercaVeloce.ts):
 * il database non toglie gli accenti. Nessuna cache: ogni chiamata legge i dati correnti.
 */
export class RicercaVeloceService implements IRicercaVeloceService {
  constructor(private readonly puoAprire: PuoAprirePagina = puoAprireConRisolutore) { }

  async cerca(testo: unknown, { contesto, ambito }: RichiedenteRicercaVeloce): Promise<RispostaRicercaVeloce> {
    const testoCercato = testoRicercaVeloce(testo);
    const vuota: RispostaRicercaVeloce = { testo: testoCercato, gruppi: gruppiRicercaVeloceVuoti() };
    // Senza sessione o senza GDO (e non per piu' GDO) nessun dato; sotto i 2 caratteri non si cerca
    if (!contesto || ambito === 'nessuna' || testoCercato.length < LUNGHEZZA_MINIMA_RICERCA_VELOCE) return vuota;

    const consentite = await this.pagineConsentite(contesto);
    const cercato = preparaTestoDaCercare(testoCercato);
    const [promozioni, kit, ordiniStampa, volantini, puntiVendita] = await Promise.all([
      this.promozioni(cercato, ambito, consentite),
      this.kit(cercato, ambito, consentite),
      this.ordiniStampa(cercato, ambito, consentite),
      this.volantini(cercato, ambito, consentite),
      this.puntiVendita(cercato, ambito, consentite),
    ]);
    return { testo: testoCercato, gruppi: { promozioni, kit, ordiniStampa, volantini, puntiVendita } };
  }

  private async pagineConsentite(contesto: ContestoAccesso): Promise<Record<PaginaRicerca, boolean>> {
    const chiavi = Object.keys(PAGINA) as PaginaRicerca[];
    const esiti = await Promise.all(chiavi.map(chiave => this.puoAprire(contesto, PAGINA[chiave])));
    return Object.fromEntries(chiavi.map((chiave, i) => [chiave, esiti[i]])) as Record<PaginaRicerca, boolean>;
  }

  private async seleziona<T extends object>(sql: string, sostituzioni: Sostituzioni): Promise<T[]> {
    return sequelize.query<T>(sql, { replacements: sostituzioni, type: QueryTypes.SELECT });
  }

  /** Promo non eliminate: in corso o nello storico, secondo la pagina che l'utente puo' aprire. */
  private async promozioni(cercato: TestoDaCercare, ambito: AmbitoGdo, consentite: Record<PaginaRicerca, boolean>): Promise<RisultatiGruppoRicercaVeloce> {
    const stati = [
      ...(consentite.promoInCorso ? STATI_PROMO_IN_CORSO : []),
      ...(consentite.promoStorico ? STATI_PROMO_STORICO : []),
    ];
    if (stati.length === 0) return { risultati: [], totale: 0 };

    const sostituzioni: Sostituzioni = { stati };
    const condizioni = ['p.stato IN (:stati)'];
    const gdo = condizioneAmbitoGdo(ambito, sostituzioni, 'p.gdo');
    if (gdo) condizioni.push(gdo);
    const righe = await this.seleziona<RigaPromo>(
      `SELECT p.id_promo, p.nome_promo, p.stato::text AS stato, p.validita_dal, p.validita_al
         FROM promo p
        WHERE ${condizioni.join(' AND ')}`,
      sostituzioni
    );

    return scegliRisultati(cercato, righe.map(riga => {
      const storico = STATI_PROMO_STORICO.includes(riga.stato as STATO_PROMO);
      return {
        risultato: {
          id: riga.id_promo,
          titolo: riga.nome_promo,
          descrizione: parti(etichetta(ETICHETTA_STATO_PROMO, riga.stato), periodo(riga.validita_dal, riga.validita_al)),
          codice: null,
          percorso: `${storico ? PAGINA.promoStorico : PAGINA.promoInCorso}/dettagli/${encodeURIComponent(riga.id_promo)}`,
        },
        campi: [riga.nome_promo],
        recente: millisecondi(riga.validita_dal),
      };
    }));
  }

  /** Kit in lavorazione o in revisione delle promo in corso, per nome leggibile e titolo tecnico. */
  private async kit(cercato: TestoDaCercare, ambito: AmbitoGdo, consentite: Record<PaginaRicerca, boolean>): Promise<RisultatiGruppoRicercaVeloce> {
    if (!consentite.promoInCorso) return { risultati: [], totale: 0 };

    const sostituzioni: Sostituzioni = { statiKit: [...STATI_KIT_IN_LAVORAZIONE], statiPromo: [...STATI_PROMO_IN_CORSO] };
    const condizioni = ['k.stato_lavorazione IN (:statiKit)', 'p.stato IN (:statiPromo)'];
    const gdo = condizioneAmbitoGdo(ambito, sostituzioni, 'p.gdo');
    if (gdo) condizioni.push(gdo);
    const righe = await this.seleziona<RigaKit>(
      `SELECT k.id::text AS id, k.id_promo, k.titolo, k.stato_lavorazione::text AS stato, k."createdAt" AS creato_il,
              p.nome_promo,
              COALESCE(NULLIF(fo.nome_formati, ''), fo.codice_formati) AS nome_formato,
              ${NOME_CANALE} AS nome_canale,
              ${NOME_AREA} AS nome_area
         FROM runtime_kit k
         JOIN promo p ON p.id_promo = k.id_promo
         LEFT JOIN formati fo ON fo.id_formati = k.id_formato
         LEFT JOIN aree a ON a.id_aree = k.id_area
         LEFT JOIN canali c ON c.id_canali = k.id_canale
        WHERE ${condizioni.join(' AND ')}`,
      sostituzioni
    );

    return scegliRisultati(cercato, righe.map(riga => {
      // "P2620 Natale, Volantino, Superstore Emilia" (spec interfaccia-operatore, nome leggibile del kit)
      const nome = nomeKitConPromo({
        promo: riga.nome_promo,
        formato: riga.nome_formato,
        insegna: riga.nome_canale,
        area: riga.nome_area,
        titolo: riga.titolo,
      }) ?? riga.titolo ?? 'Kit';
      return {
        risultato: {
          id: riga.id,
          titolo: nome,
          descrizione: etichetta(ETICHETTA_STATO_KIT, riga.stato),
          codice: riga.titolo?.trim() || null,
          percorso: `${PAGINA.promoInCorso}/dettagli/${encodeURIComponent(riga.id_promo)}/kits/${encodeURIComponent(riga.id)}`,
        },
        campi: [nome, riga.titolo],
        recente: millisecondi(riga.creato_il),
      };
    }));
  }

  /**
   * Ordini di stampa delle promo non eliminate, per nome della promo. Completato (FINITO) apre il
   * dettaglio dei completati, ogni altro stato la revisione in corso, come la pagina degli ordini.
   */
  private async ordiniStampa(cercato: TestoDaCercare, ambito: AmbitoGdo, consentite: Record<PaginaRicerca, boolean>): Promise<RisultatiGruppoRicercaVeloce> {
    if (!consentite.odsInCorso && !consentite.odsCompletati) return { risultati: [], totale: 0 };

    const sostituzioni: Sostituzioni = { eliminata: STATO_PROMO.ELIMINATA, finito: STATO_ORDINI_STAMPA.FINITO };
    const condizioni = ['p.stato <> :eliminata'];
    if (!consentite.odsCompletati) condizioni.push('o.stato_ordinistampa <> :finito');
    if (!consentite.odsInCorso) condizioni.push('o.stato_ordinistampa = :finito');
    const gdo = condizioneAmbitoGdo(ambito, sostituzioni, 'p.gdo');
    if (gdo) condizioni.push(gdo);
    const righe = await this.seleziona<RigaOrdine>(
      `SELECT o.id_ordinistampa::text AS id, o.stato_ordinistampa::text AS stato, o.createdat AS creato_il, p.nome_promo
         FROM ordini_stampa o
         JOIN promo p ON p.id_promo = o.id_promo_ordinistampa
        WHERE ${condizioni.join(' AND ')}`,
      sostituzioni
    );

    return scegliRisultati(cercato, righe.map(riga => {
      const completato = riga.stato === STATO_ORDINI_STAMPA.FINITO;
      return {
        risultato: {
          id: riga.id,
          titolo: `Ordine di stampa, ${riga.nome_promo}`,
          descrizione: etichetta(ETICHETTA_STATO_ORDINE, riga.stato),
          codice: null,
          percorso: completato
            ? `${PAGINA.odsCompletati}/dettagli?id=${encodeURIComponent(riga.id)}`
            : `${PAGINA.odsInCorso}/revisione?id=${encodeURIComponent(riga.id)}`,
        },
        campi: [riga.nome_promo],
        recente: millisecondi(riga.creato_il),
      };
    }));
  }

  /**
   * Volantini pubblicati: i kit della consultazione (MaterialiRepository.condizioniKit: promo non
   * eliminate della GDO, formato di tipo volantino, niente kit manuali, solo PUBBLICATO), uno per
   * promo, insegna e area. Si apre il dettaglio della promozione gia' filtrato su insegna e area.
   */
  private async volantini(cercato: TestoDaCercare, ambito: AmbitoGdo, consentite: Record<PaginaRicerca, boolean>): Promise<RisultatiGruppoRicercaVeloce> {
    if (!consentite.volantini) return { risultati: [], totale: 0 };

    const sostituzioni: Sostituzioni = { ...SOSTITUZIONI_FISSE };
    const condizioni = condizioniKit({
      statiPromo: STATI_PROMO_CONSULTABILI,
      statiKit: [STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO],
      tipoLavorazione: TIPO_LAVORAZIONE.VOLANTINO,
      ambitoGdo: ambito,
    }, sostituzioni);
    const righe = await this.seleziona<RigaVolantino>(
      `SELECT p.id_promo, p.nome_promo, p.validita_dal, p.validita_al,
              k.id_canale::text AS id_canale, k.id_area::text AS id_area,
              MAX(${NOME_O_CODICE_CANALE}) AS nome_canale,
              MAX(${NOME_O_CODICE_AREA}) AS nome_area
         FROM runtime_kit k
         JOIN promo p ON p.id_promo = k.id_promo
         JOIN formati fo ON fo.id_formati = k.id_formato
         LEFT JOIN aree a ON a.id_aree = k.id_area
         LEFT JOIN canali c ON c.id_canali = k.id_canale
        WHERE ${condizioni.join(' AND ')}
        GROUP BY p.id_promo, p.nome_promo, p.validita_dal, p.validita_al, k.id_canale, k.id_area`,
      sostituzioni
    );

    return scegliRisultati(cercato, righe.map(riga => {
      const insegnaArea = nomeVolantino({ insegna: riga.nome_canale, area: riga.nome_area });
      const titolo = parti(riga.nome_promo, insegnaArea) ?? riga.nome_promo;
      return {
        risultato: {
          id: [riga.id_promo, riga.id_canale ?? '', riga.id_area ?? ''].join('|'),
          titolo,
          descrizione: periodo(riga.validita_dal, riga.validita_al),
          codice: null,
          percorso: percorsoPromozioneVolantini(riga.id_promo, {
            idCanale: riga.id_canale ?? undefined,
            idArea: riga.id_area ?? undefined,
          }),
        },
        campi: [titolo, riga.nome_promo, riga.nome_canale, riga.nome_area],
        recente: millisecondi(riga.validita_dal),
      };
    }));
  }

  /** Punti vendita della GDO per nome, citta', indirizzo e provincia. */
  private async puntiVendita(cercato: TestoDaCercare, ambito: AmbitoGdo, consentite: Record<PaginaRicerca, boolean>): Promise<RisultatiGruppoRicercaVeloce> {
    if (!consentite.puntiVendita) return { risultati: [], totale: 0 };

    const sostituzioni: Sostituzioni = {};
    // La colonna e' un UUID: confrontata come testo, un id non valido non trova nulla invece di dare errore
    const gdo = condizioneAmbitoGdo(ambito, sostituzioni, 'pv.id_gdo_puntivendita::text');
    const righe = await this.seleziona<RigaPuntoVendita>(
      `SELECT pv.id_puntivendita::text AS id, pv.nome_puntivendita AS nome, pv.citta_puntivendita AS citta,
              pv.indirizzo_puntivendita AS indirizzo, pv.provincia_puntivendita AS provincia
         FROM punti_vendita pv
        ${gdo ? `WHERE ${gdo}` : ''}`,
      sostituzioni
    );

    return scegliRisultati(cercato, righe.map(riga => {
      const provincia = riga.provincia?.trim() ? `(${riga.provincia.trim()})` : null;
      const luogo = [riga.citta?.trim(), provincia].filter(Boolean).join(' ') || null;
      return {
        risultato: {
          id: riga.id,
          titolo: riga.nome,
          descrizione: parti(riga.indirizzo, luogo),
          codice: null,
          percorso: `${PAGINA.puntiVendita}/${encodeURIComponent(riga.id)}`,
        },
        campi: [riga.nome, riga.citta, riga.indirizzo, riga.provincia],
        // A pari pertinenza in ordine alfabetico
        recente: 0,
      };
    }));
  }
}
