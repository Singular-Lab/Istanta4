import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import type { Readable } from 'node:stream';
import { type Transaction, ValidationError } from 'sequelize';
import { applicaModifiche, type ColonneCampi, datiComeOggetto, type EsitoModifiche, problemaDelleModifiche } from '../../../lib/correzioneVolantino/campi';
import {
  aspectRatioDopo,
  colonneDelRiquadro,
  convenzioneDellaPagina,
  convenzioneDellaRiga,
  numero,
  paginaDellaRiga,
  percentualeNelKit,
  problemaDelRiquadro,
  proporzioneDellaRiga,
  riquadroDellaRiga,
  riquadroNellaPagina,
} from '../../../lib/correzioneVolantino/geometria';
import {
  CAMPI_RIGA_PUNTO_VENDITA,
  CODICE_KIT_NON_PUBBLICATO,
  type CampiReferenza,
  type CampoRigaPuntoVendita,
  type EsitoEliminazione,
  type LetturaBox,
  type ModificaCampi,
  type NuovaRigaPuntoVendita,
  type NuovoBox,
  type NuovoCaricamentoPdf,
  type PdfDaCorreggere,
  type PdfPrecedente,
  type ReferenzaDaCorreggere,
  type RichiestaAnteprimaLettura,
  type RichiestaCampi,
  type RichiestaGeometria,
  type RichiestaRigaPuntoVendita,
  type RichiestaSostituzionePdf,
  type RigaPuntoVenditaDaCorreggere,
  type RiquadroPagina,
  type StatoCaricamentoPdf,
  type ValoriRigaPuntoVendita,
  type VolantinoDaCorreggere,
} from '../../../lib/correzioneVolantino/tipi';
import { HttpStatusCode, STATO_LAVORAZIONE_KIT_RUNTIME, STATO_LOG_FILE } from '../../../lib/enums';
import { ApplicationError, BadRequestError, NotFoundError } from '../../../lib/errors';
import type { AmbitoGdo } from '../accessi/contestoAccesso';
import { letturaReferenza as letturaDichiarata } from '../agenzia_lib/lettura-referenza';
import type { IAgenziaLib } from '../agenzia_lib/types';
import config from '../config';
import { sequelize } from '../db/SequelizeConnector';
import { timeoutCategoria } from '../http/clienteHttp';
import { multipartDaFile } from '../http/corpoInStreaming';
import type { IStoriaPuntoVenditaService } from '../interfaces/IStoriaPuntoVenditaService';
import { log } from '../logger';
import { FilesRuntime, FilesRuntimeLog, PuntoVenditaVolantino, Referenze } from '../models';
import { AnalisiKit } from '../models/analisi_kit';
import type { ReferenzeAttributes } from '../models/referenze';
import {
  gdoDelKit,
  geometrieDelKit,
  pdfDelVolantino,
  referenzaDaModificare,
  referenzeDelKit,
  referenzePerId,
  type RigaPuntoVenditaDb,
  type RigaReferenzaDb,
  righeDelBox,
  righePuntiVenditaDelKit,
  rigaPuntoVendita,
  rigaPuntoVenditaDaModificare,
  statoDelKit,
} from '../repositories/CorrezioneVolantinoRepository';
import { type KitInsight, kitNellAmbito } from '../repositories/InsightVolantinoRepository';
import { letturaBox } from '../utils/letturaConFonti';
import { dettagliCorrezionePdf, pdfPrecedenteDalLog, type VoceCorrezionePdf } from '../utils/pdfPrecedente';
import { chiaveIndirizzo, chiaveTelefono } from '../utils/puntoVenditaNormalization';
import type { ContestoReferenza } from '../utils/referenzaStampata';
import { ServerUtils } from '../utils/ServerUtils';
import { caricamentiPdfVolantino, type GestoreCaricamentiPdf, type InvioAOlimpo, type NotificaCaricamento } from './CaricamentiPdfVolantino';

/**
 * La correzione di un volantino da parte del Superadmin (spec correzione-volantino): campi delle
 * referenze, box (posizione, misure, eliminazione, box disegnato), righe della lista dei punti
 * vendita, sostituzione del PDF.
 *
 * Le correzioni modificano direttamente il dato (referenze, punti_vendita_volantino, files_runtime),
 * senza tabelle in più. "Non cancellare tutto": ogni correzione scrive solo le righe e i campi
 * toccati, in una transazione, dopo aver controllato che la riga sia ancora quella che la pagina
 * mostrava (versione o valori di prima: altrimenti 409). Chi corregge lascia la traccia nell'audit log
 * (`traccia`, chiamata a transazione conclusa) con il prima e il dopo; le righe eliminate ci finiscono
 * intere. Il PDF di prima resta nel log del file del kit (files_runtime_log), per poterlo rimettere.
 * Le correzioni non si riapplicano dopo una nuova sincronizzazione del Plugin o di Istanta.
 *
 * Dopo ogni correzione delle referenze si cancella l'analisi del kit (analisi_kit), che si ricalcola
 * alla prossima lettura; dopo una correzione della lista dei PV le righe senza PV si riabbinano.
 */

type Dati = Record<string, unknown>;

/** Il kit da correggere: lo stesso degli insight, nella GDO della richiesta, con il suo stato. */
export type KitDaCorreggere = KitInsight & { pubblicato: boolean };

export const AZIONI_CORREZIONE = [
  'campi',
  'geometria',
  'box_eliminato',
  'box_aggiunto',
  'riga_pv',
  'riga_pv_eliminata',
  'riga_pv_aggiunta',
  'pdf_sostituito',
  'pdf_ripristinato',
] as const;
export type AzioneCorrezione = typeof AZIONI_CORREZIONE[number];

/** Una correzione salvata, per l'audit log: cosa, su quale riga, prima e dopo. */
export interface TracciaCorrezione {
  azione: AzioneCorrezione;
  oggetto: { type: 'Referenza' | 'RigaPuntoVendita' | 'FileKit'; id: string };
  dettagli: Dati;
}

export type RegistraTraccia = (traccia: TracciaCorrezione) => void;

const MASSIMA_LUNGHEZZA_VALORE_PV = 500;
const MASSIMA_LUNGHEZZA_RIGA_PV = 2000;
const MASSIMA_LUNGHEZZA_CODICE_BOX = 100;
/** Cambiando questi campi il collegamento al PV non vale più: la riga si riabbina. */
const CAMPI_DELL_ABBINAMENTO: ReadonlySet<CampoRigaPuntoVendita> = new Set(['localita', 'indirizzo', 'telefono', 'provincia']);
/** Velocità minima su cui si calcola il tempo massimo dell'invio a Olimpo. */
const BYTE_AL_SECONDO_MINIMI = 2 * 1024 * 1024;
const MARGINE_INVIO_MS = 120_000;

interface RispostaOlimpo {
  esito?: boolean;
  error?: string;
  content?: { id?: string; pagine?: number | string | null };
}

const conflitto = (code: string, message: string, details?: Record<string, unknown>) =>
  new ApplicationError({ name: 'CorrezioneVolantinoConflitto', code, message, httpStatus: HttpStatusCode.CONFLICT, details });

const richiestaNonValida = (message: string) => new BadRequestError({ message });

const oggetto = (valore: unknown): Dati => (valore && typeof valore === 'object' && !Array.isArray(valore) ? valore as Dati : {});

const messaggio = (errore: unknown): string => (errore instanceof Error ? errore.message : String(errore));

function testoRichiesto(valore: unknown, nome: string): string {
  if (typeof valore !== 'string' || valore.trim() === '') throw richiestaNonValida(`${nome} mancante`);
  return valore;
}

function paginaRichiesta(valore: unknown): number {
  if (typeof valore !== 'number' || !Number.isInteger(valore) || valore < 1 || valore > 10_000) {
    throw richiestaNonValida('La pagina deve essere un numero intero da 1 in su');
  }
  return valore;
}

function riquadroRichiesto(valore: unknown): RiquadroPagina {
  const problema = problemaDelRiquadro(valore);
  if (problema) throw richiestaNonValida(problema);
  const { x, y, w, h } = valore as RiquadroPagina;
  return riquadroNellaPagina({ x, y, w, h });
}

function modificheRichieste(valore: unknown): ModificaCampi {
  const problema = problemaDelleModifiche(valore);
  if (problema) throw richiestaNonValida(problema);
  return valore as ModificaCampi;
}

/** Un valore di una riga della lista dei PV: testo senza spazi in testa e in coda, vuoto = null. */
const valorePv = (valore: unknown): string | null => {
  if (typeof valore !== 'string') return null;
  const pulito = valore.trim();
  return pulito === '' ? null : pulito;
};

function valoriPvRichiesti(valore: unknown, nome: string): ValoriRigaPuntoVendita {
  if (valore === undefined) return {};
  if (!valore || typeof valore !== 'object' || Array.isArray(valore)) throw richiestaNonValida(`${nome} deve essere un oggetto`);
  const valori: ValoriRigaPuntoVendita = {};
  for (const [campo, dato] of Object.entries(valore as Dati)) {
    if (!(CAMPI_RIGA_PUNTO_VENDITA as readonly string[]).includes(campo)) throw richiestaNonValida(`Campo della riga non correggibile: "${campo.slice(0, 40)}"`);
    if (dato !== null && (typeof dato !== 'string' || dato.length > MASSIMA_LUNGHEZZA_VALORE_PV)) {
      throw richiestaNonValida(`Valore non valido per "${campo}": un testo di al massimo ${MASSIMA_LUNGHEZZA_VALORE_PV} caratteri`);
    }
    valori[campo as CampoRigaPuntoVendita] = valorePv(dato);
  }
  return valori;
}

const colonneCampi = (riga: RigaReferenzaDb): ColonneCampi => ({
  data_fields: riga.data_fields,
  compiled_fields: riga.compiled_fields,
  meccanica: riga.meccanica,
  foto: riga.foto,
});

function applica(attuali: ColonneCampi, modifiche: ModificaCampi): EsitoModifiche {
  try {
    return applicaModifiche(attuali, modifiche);
  } catch (errore) {
    throw richiestaNonValida(messaggio(errore));
  }
}

/** I campi grezzi della riga per la pagina; le voci di compiled_fields restano agli stessi indici. */
function campiDa(riga: RigaReferenzaDb): CampiReferenza {
  return {
    data_fields: datiComeOggetto(riga.data_fields).dati,
    compiled_fields: Array.isArray(riga.compiled_fields)
      ? (riga.compiled_fields as unknown[]).map(voce => (voce && typeof voce === 'object' && !Array.isArray(voce) ? voce as Dati : {}))
      : [],
    meccanica: typeof riga.meccanica === 'string' ? riga.meccanica : '',
    foto: Array.isArray(riga.foto) ? (riga.foto as unknown[]).filter((guid): guid is string => typeof guid === 'string') : [],
    foto_extra: Array.isArray(riga.foto_extra) ? riga.foto_extra as unknown[] : [],
    group_elements: Array.isArray(riga.group_elements) ? riga.group_elements as unknown[] : [],
  };
}

/** La riga com'è nella tabella, senza i valori calcolati dalla lettura: per l'audit log. */
function rigaReferenzaSalvata(riga: RigaReferenzaDb): Dati {
  const { versione: _versione, ...colonne } = riga;
  return colonne;
}

function rigaPuntoVenditaSalvata(riga: RigaPuntoVenditaDb): Dati {
  const { nome_punto_vendita: _nome, ...colonne } = riga;
  return colonne;
}

const GEOMETRIA = ['pag', 'x', 'y', 'w', 'h', 'w_page', 'h_page', 'perc_ingombro', 'aspect_ratio'] as const;
const geometriaDi = (riga: RigaReferenzaDb): Dati => Object.fromEntries(GEOMETRIA.map(colonna => [colonna, (riga as unknown as Dati)[colonna] ?? null]));

function rigaPvDa(riga: RigaPuntoVenditaDb): RigaPuntoVenditaDaCorreggere {
  return {
    id: riga.id,
    posizione: Number(riga.posizione),
    riga: riga.riga,
    regione: riga.regione,
    provincia: riga.provincia,
    gruppo: riga.gruppo,
    localita: riga.localita,
    indirizzo: riga.indirizzo,
    telefono: riga.telefono,
    idPuntoVendita: riga.id_punto_vendita,
    nomePuntoVendita: riga.nome_punto_vendita,
    abbinamento: riga.abbinamento,
  };
}

function pagineDelPdf(pagine: unknown): number {
  const valore = numero(pagine);
  return valore !== null && Number.isInteger(valore) && valore > 0 ? valore : 0;
}

/** Tempo massimo dell'invio a Olimpo: quello delle chiamate lunghe, o di più per un file grande. */
export const tempoMassimoInvio = (dimensione: number): number =>
  Math.max(timeoutCategoria('lunga'), Math.ceil(dimensione / BYTE_AL_SECONDO_MINIMI) * 1000 + MARGINE_INVIO_MS);

/** Valori come Sequelize li accetta per un update (le colonne sono controllate qui). */
type ValoriModello<M extends { update: (...argomenti: never[]) => unknown }> = Parameters<M['update']>[0];

/** Il validatore della riga intera delle referenze (codice_box e data_fields presenti), nel modello. */
const COERENZA_DELLA_RIGA = 'validazioneCoerenza';

/**
 * Scrive alcune colonne di una referenza. Model.update validerebbe anche la coerenza della riga intera
 * su un'istanza fatta delle sole colonne scritte, e fallirebbe sempre ("Il codice_box non può essere
 * vuoto"): qui si validano solo le colonne scritte, con i loro validatori. Un data_fields scritto come
 * testo (righe che lo salvano così) resta testo e non passa dal validatore dell'oggetto.
 */
async function aggiornaReferenza(id: string, valori: object, transaction: Transaction): Promise<void> {
  const colonne = valori as Dati;
  const scritte = new Set(Object.keys(colonne));
  if (typeof colonne.data_fields === 'string') scritte.delete('data_fields');
  const salta = [...Object.keys(Referenze.getAttributes()).filter(colonna => !scritte.has(colonna)), COERENZA_DELLA_RIGA];
  try {
    await Referenze.build(colonne as unknown as ReferenzeAttributes).validate({ skip: salta });
  } catch (errore) {
    if (errore instanceof ValidationError) throw richiestaNonValida(errore.errors[0]?.message ?? errore.message);
    throw errore;
  }
  await Referenze.update(colonne as ValoriModello<typeof Referenze>, { where: { id }, transaction, validate: false });
}

export class CorrezioneVolantinoService {
  constructor(
    private readonly riabbinamento: Pick<IStoriaPuntoVenditaService, 'riabbina'>,
    private readonly agenziaLib: Pick<IAgenziaLib, 'letturaReferenza'> = {},
    private readonly caricamenti: GestoreCaricamentiPdf = caricamentiPdfVolantino,
  ) {}

  // ─── Lettura ────────────────────────────────────────────────────────

  /** Il kit nella GDO della richiesta; 404 se non c'è o non è della GDO. */
  async kit(idKit: string, ambito: AmbitoGdo): Promise<KitDaCorreggere> {
    const [kit, stato] = await Promise.all([kitNellAmbito(idKit, ambito), statoDelKit(idKit)]);
    if (!kit) throw new NotFoundError({ message: 'Volantino non trovato', entityType: 'Volantino', entityId: idKit });
    return { ...kit, pubblicato: stato === STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO };
  }

  /** Si correggono solo i volantini pubblicati: per gli altri nessun dato cambia. */
  private richiediPubblicato(kit: KitDaCorreggere): void {
    if (!kit.pubblicato) throw conflitto(CODICE_KIT_NON_PUBBLICATO, 'Si correggono solo i volantini pubblicati');
  }

  private contesto(kit: KitDaCorreggere): ContestoReferenza {
    return { storico: kit.storico, lettura: letturaDichiarata(this.agenziaLib.letturaReferenza) };
  }

  private referenzaDa(riga: RigaReferenzaDb, contesto: ContestoReferenza): ReferenzaDaCorreggere {
    return {
      id: riga.id,
      versione: riga.versione,
      codiceBox: riga.codice_box ?? '',
      pagina: paginaDellaRiga(riga),
      riquadro: riquadroDellaRiga(riga),
      proporzionePagina: proporzioneDellaRiga(riga),
      campi: campiDa(riga),
      lettura: letturaBox(riga, contesto),
    };
  }

  private async referenze(kit: KitDaCorreggere, ids: readonly string[]): Promise<ReferenzaDaCorreggere[]> {
    const contesto = this.contesto(kit);
    return (await referenzePerId(kit.id, ids)).map(riga => this.referenzaDa(riga, contesto));
  }

  private async referenza(kit: KitDaCorreggere, id: string): Promise<ReferenzaDaCorreggere> {
    const [referenza] = await this.referenze(kit, [id]);
    if (!referenza) throw new NotFoundError({ message: 'Box non trovato', entityType: 'Referenza', entityId: id });
    return referenza;
  }

  /** L'ultimo log del file del kit (files_runtime_log), dove resta il PDF di prima. */
  private async ultimoLogDelFile(idKit: string, nomeFile: string | null, transaction?: Transaction) {
    if (!nomeFile) return null;
    return FilesRuntimeLog.findOne({
      where: { id_kit_runtime: idKit, nome_file: nomeFile },
      order: [['versione', 'DESC']],
      ...(transaction ? { transaction } : {}),
    });
  }

  private async pdfPrecedente(idKit: string, pdf: { nome: string | null; id_olimpo_cloud: string } | null, transaction?: Transaction): Promise<PdfPrecedente | null> {
    if (!pdf) return null;
    const ultimo = await this.ultimoLogDelFile(idKit, pdf.nome, transaction);
    return ultimo ? pdfPrecedenteDalLog(ultimo.logs, pdf.id_olimpo_cloud) : null;
  }

  async volantino(kit: KitDaCorreggere): Promise<VolantinoDaCorreggere> {
    const [referenze, righePv, pdf] = await Promise.all([
      referenzeDelKit(kit.id),
      righePuntiVenditaDelKit(kit.id),
      pdfDelVolantino(kit.id),
    ]);
    const contesto = this.contesto(kit);
    const pagineDelleReferenze = referenze.reduce((massima, riga) => Math.max(massima, paginaDellaRiga(riga) ?? 0), 0);
    const pagineDelFile = pagineDelPdf(pdf?.pages);

    return {
      kit: {
        id: kit.id,
        titolo: kit.titolo,
        nomePromo: kit.nomePromo,
        area: kit.area,
        canale: kit.canale,
        data: kit.data,
        storico: kit.storico,
        idGdo: kit.gdo,
        pubblicato: kit.pubblicato,
      },
      pdf: pdf ? { idFile: pdf.id, nome: pdf.nome, idOlimpo: pdf.id_olimpo_cloud, pagine: pagineDelFile } : null,
      pdfPrecedente: await this.pdfPrecedente(kit.id, pdf),
      pagine: pagineDelFile > 0 ? pagineDelFile : pagineDelleReferenze,
      referenze: referenze.map(riga => this.referenzaDa(riga, contesto)),
      righePuntiVendita: righePv.map(rigaPvDa),
    };
  }

  /** Come Fidelity leggerebbe il box con le modifiche, con le fonti: niente si salva. */
  async anteprimaLettura(kit: KitDaCorreggere, idRiga: string, richiesta: RichiestaAnteprimaLettura): Promise<LetturaBox> {
    const modifiche = modificheRichieste(richiesta?.modifiche);
    const [riga] = await referenzePerId(kit.id, [idRiga]);
    if (!riga) throw new NotFoundError({ message: 'Box non trovato', entityType: 'Referenza', entityId: idRiga });
    const esito = applica(colonneCampi(riga), modifiche);
    return letturaBox({ ...riga, ...esito.colonne }, this.contesto(kit), true);
  }

  // ─── Scritture comuni ───────────────────────────────────────────────

  /** La riga bloccata per la transazione, se è ancora quella che la pagina mostrava. */
  private async rigaDaCorreggere(idKit: string, idRiga: string, versione: string, transaction: Transaction): Promise<RigaReferenzaDb> {
    const riga = await referenzaDaModificare(idKit, idRiga, transaction);
    if (!riga) throw conflitto('CORREZIONE_RIGA_NON_TROVATA', 'Il box non c\'è più: forse il volantino è stato sincronizzato di nuovo. Ricarica la pagina.');
    if (riga.versione !== versione) {
      throw conflitto('CORREZIONE_RIGA_CAMBIATA', 'Il box è stato modificato nel frattempo. Ricarica la pagina e ripeti la correzione.', { versione: riga.versione });
    }
    return riga;
  }

  /** L'analisi del kit (insight) si rifà alla prossima lettura. */
  private async dimenticaAnalisi(idKit: string, transaction: Transaction): Promise<void> {
    await AnalisiKit.destroy({ where: { id_kit_runtime: idKit }, transaction });
  }

  /** Le righe senza PV del kit si riabbinano; un errore non annulla la correzione già salvata. */
  private async riabbinaKit(idGdo: string, idKit: string): Promise<void> {
    try {
      await this.riabbinamento.riabbina(idGdo, { soloKit: [idKit] });
    } catch (errore) {
      log.warn('Riabbinamento dopo la correzione della lista dei PV non riuscito', { idKit, errore: messaggio(errore) });
    }
  }

  /** La traccia si lascia solo a correzione salvata; un errore dell'audit non tocca la risposta. */
  private traccia(registra: RegistraTraccia, traccia: TracciaCorrezione | null): void {
    if (!traccia) return;
    try {
      registra(traccia);
    } catch (errore) {
      log.warn('Traccia della correzione del volantino non registrata', { azione: traccia.azione, errore: messaggio(errore) });
    }
  }

  // ─── Referenze ──────────────────────────────────────────────────────

  async modificaCampi(kit: KitDaCorreggere, idRiga: string, richiesta: RichiestaCampi, registra: RegistraTraccia): Promise<ReferenzaDaCorreggere> {
    this.richiediPubblicato(kit);
    const modifiche = modificheRichieste(richiesta?.modifiche);
    const versione = testoRichiesto(richiesta?.versione, 'versione');
    const traccia = await sequelize.transaction(async (transaction): Promise<TracciaCorrezione | null> => {
      const riga = await this.rigaDaCorreggere(kit.id, idRiga, versione, transaction);
      const esito = applica(colonneCampi(riga), modifiche);
      if (!esito.cambiate) return null;
      await aggiornaReferenza(riga.id, esito.colonne, transaction);
      await this.dimenticaAnalisi(kit.id, transaction);
      return {
        azione: 'campi',
        oggetto: { type: 'Referenza', id: riga.id },
        dettagli: { codiceBox: riga.codice_box, pagina: paginaDellaRiga(riga), prima: esito.prima, dopo: esito.dopo },
      };
    });
    this.traccia(registra, traccia);
    return this.referenza(kit, idRiga);
  }

  /** Sposta o ridimensiona il box: tutte le sue righe, ognuna scritta nella sua convenzione. */
  async modificaGeometria(kit: KitDaCorreggere, idRiga: string, richiesta: RichiestaGeometria, registra: RegistraTraccia): Promise<ReferenzaDaCorreggere[]> {
    this.richiediPubblicato(kit);
    const riquadro = riquadroRichiesto(richiesta?.riquadro);
    const versione = testoRichiesto(richiesta?.versione, 'versione');
    const { ids, traccia } = await sequelize.transaction(async (transaction) => {
      const riga = await this.rigaDaCorreggere(kit.id, idRiga, versione, transaction);
      const pagina = paginaDellaRiga(riga) ?? paginaRichiesta(richiesta.pagina);
      const righe = await righeDelBox(kit.id, riga, transaction);
      const geometrie = await geometrieDelKit(kit.id, transaction);
      const percentuale = percentualeNelKit(geometrie);
      const prima: Dati[] = [];
      const dopo: Dati[] = [];
      for (const rigaDelBox of righe) {
        const convenzione = convenzioneDellaRiga(rigaDelBox, percentuale) ?? convenzioneDellaPagina(geometrie, pagina, null);
        const colonne = colonneDelRiquadro(pagina, riquadro, convenzione);
        const aspectRatio = aspectRatioDopo(rigaDelBox, colonne);
        const nuove = aspectRatio === undefined ? colonne : { ...colonne, aspect_ratio: aspectRatio };
        await aggiornaReferenza(rigaDelBox.id, nuove, transaction);
        prima.push({ id: rigaDelBox.id, ...geometriaDi(rigaDelBox) });
        dopo.push({ id: rigaDelBox.id, ...nuove });
      }
      await this.dimenticaAnalisi(kit.id, transaction);
      const traccia: TracciaCorrezione = {
        azione: 'geometria',
        oggetto: { type: 'Referenza', id: riga.id },
        dettagli: { codiceBox: riga.codice_box, pagina, prima: { riquadro: riquadroDellaRiga(riga), righe: prima }, dopo: { riquadro, righe: dopo } },
      };
      return { ids: righe.map(rigaDelBox => rigaDelBox.id), traccia };
    });
    this.traccia(registra, traccia);
    return this.referenze(kit, ids);
  }

  /**
   * Elimina il box, tutte le sue righe, o con `soloRiga` la sola referenza `idRiga` (una referenza
   * doppia); le righe eliminate restano intere nell'audit log.
   */
  async eliminaBox(kit: KitDaCorreggere, idRiga: string, versioneRichiesta: unknown, soloRiga: boolean, registra: RegistraTraccia): Promise<EsitoEliminazione> {
    this.richiediPubblicato(kit);
    const versione = testoRichiesto(versioneRichiesta, 'versione');
    const { eliminate, traccia } = await sequelize.transaction(async (transaction) => {
      const riga = await this.rigaDaCorreggere(kit.id, idRiga, versione, transaction);
      const righe = soloRiga ? [riga] : await righeDelBox(kit.id, riga, transaction);
      await Referenze.destroy({ where: { id: righe.map(rigaDelBox => rigaDelBox.id) }, transaction });
      await this.dimenticaAnalisi(kit.id, transaction);
      const traccia: TracciaCorrezione = {
        azione: 'box_eliminato',
        oggetto: { type: 'Referenza', id: riga.id },
        dettagli: { codiceBox: riga.codice_box, pagina: paginaDellaRiga(riga), soloRiga, prima: { righe: righe.map(rigaReferenzaSalvata) } },
      };
      return { eliminate: righe.length, traccia };
    });
    this.traccia(registra, traccia);
    return { eliminate };
  }

  /** Un box che il Plugin non ha registrato, disegnato sulla pagina. */
  async aggiungiBox(kit: KitDaCorreggere, richiesta: NuovoBox, registra: RegistraTraccia): Promise<ReferenzaDaCorreggere> {
    this.richiediPubblicato(kit);
    const pagina = paginaRichiesta(richiesta?.pagina);
    const riquadro = riquadroRichiesto(richiesta?.riquadro);
    const modifiche = richiesta.modifiche === undefined ? null : modificheRichieste(richiesta.modifiche);
    const codiceRichiesto = richiesta.codiceBox === undefined || richiesta.codiceBox === null ? '' : String(richiesta.codiceBox).trim();
    if (codiceRichiesto.length > MASSIMA_LUNGHEZZA_CODICE_BOX) throw richiestaNonValida(`Il codice del box può avere al massimo ${MASSIMA_LUNGHEZZA_CODICE_BOX} caratteri`);
    const proporzione = numero(richiesta.proporzionePagina);

    const { id, traccia } = await sequelize.transaction(async (transaction) => {
      if (codiceRichiesto !== '') {
        const presenti = await Referenze.count({ where: { id_runtime_kit: kit.id, pag: pagina, codice_box: codiceRichiesto }, transaction });
        if (presenti > 0) throw conflitto('CORREZIONE_CODICE_BOX_IN_USO', `Nella pagina ${pagina} c'è già un box con il codice ${codiceRichiesto}`);
      }
      const geometrie = await geometrieDelKit(kit.id, transaction);
      const convenzione = convenzioneDellaPagina(geometrie, pagina, proporzione !== null && proporzione > 0 ? proporzione : null);
      const colonne = colonneDelRiquadro(pagina, riquadro, convenzione);
      const campi = modifiche ? applica({ data_fields: {}, compiled_fields: [], meccanica: '', foto: [] }, modifiche).colonne : {};
      const nuova: Omit<ReferenzeAttributes, 'createdAt' | 'updatedAt'> = {
        id: randomUUID(),
        id_runtime_kit: kit.id,
        id_promo: kit.idPromo,
        codice_box: codiceRichiesto !== '' ? codiceRichiesto : `correzione-${randomUUID().slice(0, 8)}`,
        data_fields: oggetto(campi.data_fields),
        compiled_fields: (campi.compiled_fields ?? []) as ReferenzeAttributes['compiled_fields'],
        meccanica: campi.meccanica ?? '',
        foto: campi.foto ?? [],
        foto_extra: [],
        group_elements: [],
        deleted_fields: [],
        ...colonne,
      };
      await Referenze.create(nuova, { transaction });
      await this.dimenticaAnalisi(kit.id, transaction);
      const traccia: TracciaCorrezione = {
        azione: 'box_aggiunto',
        oggetto: { type: 'Referenza', id: nuova.id },
        dettagli: { codiceBox: nuova.codice_box, pagina, dopo: { righe: [nuova] } },
      };
      return { id: nuova.id, traccia };
    });
    this.traccia(registra, traccia);
    return this.referenza(kit, id);
  }

  // ─── Lista dei punti vendita ────────────────────────────────────────

  private async rigaPvDaRestituire(kit: KitDaCorreggere, idRiga: string): Promise<RigaPuntoVenditaDaCorreggere> {
    const riga = await rigaPuntoVendita(kit.id, idRiga);
    if (!riga) throw new NotFoundError({ message: 'Riga della lista dei punti vendita non trovata', entityType: 'RigaPuntoVendita', entityId: idRiga });
    return rigaPvDa(riga);
  }

  /** Corregge i valori di una riga; se cambiano località, indirizzo, telefono o provincia la riga si riabbina. */
  async modificaRigaPv(kit: KitDaCorreggere, idRiga: string, richiesta: RichiestaRigaPuntoVendita, registra: RegistraTraccia): Promise<RigaPuntoVenditaDaCorreggere> {
    this.richiediPubblicato(kit);
    const prima = valoriPvRichiesti(richiesta?.prima, 'prima');
    const dopo = valoriPvRichiesti(richiesta?.dopo, 'dopo');
    const esito = await sequelize.transaction(async (transaction) => {
      const riga = await rigaPuntoVenditaDaModificare(kit.id, idRiga, transaction);
      if (!riga) throw conflitto('CORREZIONE_RIGA_PV_NON_TROVATA', 'La riga non c\'è più: forse la lista è stata sincronizzata di nuovo. Ricarica la pagina.');
      for (const [campo, valore] of Object.entries(prima)) {
        if (valorePv(riga[campo as CampoRigaPuntoVendita]) !== valore) {
          throw conflitto('CORREZIONE_RIGA_PV_CAMBIATA', 'La riga è stata modificata nel frattempo. Ricarica la pagina e ripeti la correzione.');
        }
      }
      const cambi = (Object.entries(dopo) as Array<[CampoRigaPuntoVendita, string | null]>)
        .filter(([campo, valore]) => valorePv(riga[campo]) !== valore);
      if (cambi.length === 0) return null;

      const valori: Dati = Object.fromEntries(cambi);
      if ('indirizzo' in valori) valori.chiave_indirizzo = chiaveIndirizzo(valori.indirizzo);
      if ('telefono' in valori) valori.chiave_telefono = chiaveTelefono(valori.telefono);
      const riabbina = cambi.some(([campo]) => CAMPI_DELL_ABBINAMENTO.has(campo));
      if (riabbina) {
        valori.id_punto_vendita = null;
        valori.abbinamento = null;
      }
      await PuntoVenditaVolantino.update(valori as ValoriModello<typeof PuntoVenditaVolantino>, { where: { id: riga.id }, transaction });
      const traccia: TracciaCorrezione = {
        azione: 'riga_pv',
        oggetto: { type: 'RigaPuntoVendita', id: riga.id },
        dettagli: {
          prima: {
            valori: Object.fromEntries(cambi.map(([campo]) => [campo, riga[campo] ?? null])),
            idPuntoVendita: riga.id_punto_vendita,
            abbinamento: riga.abbinamento,
          },
          dopo: { valori: Object.fromEntries(cambi) },
        },
      };
      return { traccia, daRiabbinare: riabbina ? riga.id_gdo : null };
    });
    if (esito) {
      this.traccia(registra, esito.traccia);
      if (esito.daRiabbinare) await this.riabbinaKit(esito.daRiabbinare, kit.id);
    }
    return this.rigaPvDaRestituire(kit, idRiga);
  }

  /** Elimina una riga della lista; la riga intera resta nell'audit log. */
  async eliminaRigaPv(kit: KitDaCorreggere, idRiga: string, registra: RegistraTraccia): Promise<EsitoEliminazione> {
    this.richiediPubblicato(kit);
    const traccia = await sequelize.transaction(async (transaction): Promise<TracciaCorrezione> => {
      const riga = await rigaPuntoVenditaDaModificare(kit.id, idRiga, transaction);
      if (!riga) throw conflitto('CORREZIONE_RIGA_PV_NON_TROVATA', 'La riga non c\'è più: forse la lista è stata sincronizzata di nuovo. Ricarica la pagina.');
      await PuntoVenditaVolantino.destroy({ where: { id: riga.id }, transaction });
      return { azione: 'riga_pv_eliminata', oggetto: { type: 'RigaPuntoVendita', id: riga.id }, dettagli: { prima: { riga: rigaPuntoVenditaSalvata(riga) } } };
    });
    this.traccia(registra, traccia);
    return { eliminate: 1 };
  }

  /** Una riga della lista stampata che il Plugin non ha letto: in fondo alla lista, poi si abbina. */
  async aggiungiRigaPv(kit: KitDaCorreggere, richiesta: NuovaRigaPuntoVendita, registra: RegistraTraccia): Promise<RigaPuntoVenditaDaCorreggere> {
    this.richiediPubblicato(kit);
    const testo = typeof richiesta?.riga === 'string' ? richiesta.riga.trim() : '';
    if (testo === '') throw richiestaNonValida('Il testo della riga com\'è stampato è obbligatorio');
    if (testo.length > MASSIMA_LUNGHEZZA_RIGA_PV) throw richiestaNonValida(`Il testo della riga può avere al massimo ${MASSIMA_LUNGHEZZA_RIGA_PV} caratteri`);
    const { riga: _testo, ...resto } = richiesta;
    const valori = valoriPvRichiesti(resto, 'valori');

    const { id, idGdo, traccia } = await sequelize.transaction(async (transaction) => {
      const esistenti = await righePuntiVenditaDelKit(kit.id, transaction);
      const idGdo = esistenti[0]?.id_gdo ?? await gdoDelKit(kit.id, transaction);
      if (!idGdo) throw conflitto('CORREZIONE_GDO_DEL_KIT_SCONOSCIUTA', 'Non si sa di quale GDO è il volantino: la riga non si può aggiungere');
      const posizione = esistenti.reduce((massima, riga) => Math.max(massima, Number(riga.posizione) || 0), 0) + 1;
      const nuova = {
        id: randomUUID(),
        id_gdo: idGdo,
        id_kit_runtime: kit.id,
        id_promo: kit.idPromo,
        id_canale: kit.idCanale || null,
        id_area: kit.idArea || null,
        nome_file: esistenti[0]?.nome_file ?? null,
        posizione,
        riga: testo,
        regione: valori.regione ?? null,
        provincia: valori.provincia ?? null,
        gruppo: valori.gruppo ?? null,
        localita: valori.localita ?? null,
        indirizzo: valori.indirizzo ?? null,
        telefono: valori.telefono ?? null,
        chiave_indirizzo: chiaveIndirizzo(valori.indirizzo),
        chiave_telefono: chiaveTelefono(valori.telefono),
        id_punto_vendita: null,
        abbinamento: null,
        createdat: new Date(),
      };
      await PuntoVenditaVolantino.create(nuova, { transaction });
      const traccia: TracciaCorrezione = { azione: 'riga_pv_aggiunta', oggetto: { type: 'RigaPuntoVendita', id: nuova.id }, dettagli: { dopo: { riga: nuova } } };
      return { id: nuova.id, idGdo, traccia };
    });
    this.traccia(registra, traccia);
    await this.riabbinaKit(idGdo, kit.id);
    return this.rigaPvDaRestituire(kit, id);
  }

  // ─── PDF ────────────────────────────────────────────────────────────

  /**
   * Il PDF del volantino diventa quello della voce, nella stessa riga di files_runtime (stesso nome).
   * Il log del file ha una nuova versione, con la storia di prima, la voce che ricorda il PDF di prima
   * e lo stato della versione precedente; senza log, la prima versione nasce accettata, come nella
   * sostituzione dei file del kit (FileManagementService.replaceFileKitRuntime).
   */
  private async cambiaPdf(
    idKit: string,
    file: { id: string; nome: string | null },
    voce: VoceCorrezionePdf,
    testo: string,
    idUtente: string,
    transaction: Transaction,
  ): Promise<void> {
    await FilesRuntime.update(
      { id_olimpo_cloud: voce.idOlimpoDopo, pages: voce.pagineDopo > 0 ? voce.pagineDopo : undefined },
      { where: { id: file.id }, transaction },
    );
    if (!file.nome) return;
    const nuovaVoce = { azione: 'Upload' as const, messaggio: testo, data_notifica: new Date(), utente_notifica: idUtente, dettagli_aggiuntivi: dettagliCorrezionePdf(voce) };
    const ultimo = await this.ultimoLogDelFile(idKit, file.nome, transaction);
    await FilesRuntimeLog.create({
      id: randomUUID(),
      id_kit_runtime: idKit,
      nome_file: file.nome,
      data_registrazione: new Date(),
      versione: ultimo ? ultimo.versione + 1 : 1,
      logs: [...(Array.isArray(ultimo?.logs) ? ultimo.logs : []), nuovaVoce],
      stato: ultimo?.stato ?? STATO_LOG_FILE.ACCETTATO,
    }, { transaction });
  }

  /** Il file del PDF del volantino, bloccato per la transazione. */
  private async fileDelPdf(idKit: string, transaction: Transaction) {
    const attuale = await pdfDelVolantino(idKit, transaction);
    const file = attuale ? await FilesRuntime.findOne({ where: { id: attuale.id }, transaction, lock: transaction.LOCK.UPDATE }) : null;
    if (!file?.id_olimpo_cloud) throw conflitto('CORREZIONE_PDF_ASSENTE', 'Il volantino non ha un PDF da sostituire');
    return { id: file.id, nome: file.nome ?? null, idOlimpo: file.id_olimpo_cloud, pagine: pagineDelPdf(file.pages) };
  }

  /** Il PDF caricato diventa il PDF del volantino (conferma esplicita dopo l'anteprima). */
  async sostituisciPdf(kit: KitDaCorreggere, richiesta: RichiestaSostituzionePdf, idUtente: string, registra: RegistraTraccia): Promise<PdfDaCorreggere> {
    this.richiediPubblicato(kit);
    const idCaricamento = testoRichiesto(richiesta?.idCaricamento, 'idCaricamento');
    const pronto = await this.caricamenti.pronto(idCaricamento, idUtente, kit.id);
    const { pdf, traccia } = await sequelize.transaction(async (transaction) => {
      const file = await this.fileDelPdf(kit.id, transaction);
      if (file.idOlimpo === pronto.idOlimpo) throw conflitto('CORREZIONE_STESSO_PDF', 'Questo PDF è già quello del volantino');
      const voce: VoceCorrezionePdf = {
        tipo: 'sostituzione',
        idOlimpoPrima: file.idOlimpo,
        paginePrima: file.pagine,
        idOlimpoDopo: pronto.idOlimpo,
        pagineDopo: pronto.pagine,
        nomeFile: pronto.nomeFile,
      };
      await this.cambiaPdf(kit.id, file, voce, `Sostituito con ${pronto.nomeFile} (correzione del volantino)`, idUtente, transaction);
      await this.dimenticaAnalisi(kit.id, transaction);
      const traccia: TracciaCorrezione = { azione: 'pdf_sostituito', oggetto: { type: 'FileKit', id: file.id }, dettagli: { ...voce, idCaricamento } };
      return {
        pdf: { idFile: file.id, nome: file.nome, idOlimpo: pronto.idOlimpo, pagine: pronto.pagine > 0 ? pronto.pagine : file.pagine },
        traccia,
      };
    });
    this.traccia(registra, traccia);
    await this.caricamenti.segnaConfermato(idCaricamento).catch(errore =>
      log.warn('Caricamento del PDF non segnato come confermato', { idCaricamento, errore: messaggio(errore) }));
    return pdf;
  }

  /** Rimette il PDF di prima dell'ultima sostituzione, se il volantino ha ancora quello che ha messo. */
  async ripristinaPdf(kit: KitDaCorreggere, idUtente: string, registra: RegistraTraccia): Promise<PdfDaCorreggere> {
    this.richiediPubblicato(kit);
    const { pdf, traccia } = await sequelize.transaction(async (transaction) => {
      const file = await this.fileDelPdf(kit.id, transaction);
      const precedente = await this.pdfPrecedente(kit.id, { nome: file.nome, id_olimpo_cloud: file.idOlimpo }, transaction);
      if (!precedente) {
        throw conflitto('CORREZIONE_PDF_NON_RIPRISTINABILE', 'Non c\'è un PDF di prima da rimettere: il PDF è già stato ripristinato o cambiato da una nuova sincronizzazione');
      }
      const voce: VoceCorrezionePdf = {
        tipo: 'ripristino',
        idOlimpoPrima: file.idOlimpo,
        paginePrima: file.pagine,
        idOlimpoDopo: precedente.idOlimpo,
        pagineDopo: precedente.pagine,
        nomeFile: null,
      };
      await this.cambiaPdf(kit.id, file, voce, 'Ripristinato il PDF precedente (correzione del volantino)', idUtente, transaction);
      await this.dimenticaAnalisi(kit.id, transaction);
      const traccia: TracciaCorrezione = { azione: 'pdf_ripristinato', oggetto: { type: 'FileKit', id: file.id }, dettagli: { ...voce } };
      return {
        pdf: { idFile: file.id, nome: file.nome, idOlimpo: precedente.idOlimpo, pagine: precedente.pagine > 0 ? precedente.pagine : file.pagine },
        traccia,
      };
    });
    this.traccia(registra, traccia);
    return pdf;
  }

  // ─── Caricamento del PDF a parti ────────────────────────────────────

  /** Lo stato con il confronto fra il PDF caricato e quello attuale del volantino. */
  private async conConfronto(stato: StatoCaricamentoPdf): Promise<StatoCaricamentoPdf> {
    if (!stato.nuovoPdf) return stato;
    const pdf = await pdfDelVolantino(stato.idKit);
    return { ...stato, nuovoPdf: { ...stato.nuovoPdf, stessoDelVolantino: pdf?.id_olimpo_cloud === stato.nuovoPdf.idOlimpo } };
  }

  async ultimoCaricamento(kit: KitDaCorreggere, idUtente: string): Promise<StatoCaricamentoPdf | null> {
    const stato = await this.caricamenti.ultimo(kit.id, idUtente);
    return stato ? this.conConfronto(stato) : null;
  }

  async avviaCaricamento(kit: KitDaCorreggere, richiesta: NuovoCaricamentoPdf, idUtente: string): Promise<StatoCaricamentoPdf> {
    this.richiediPubblicato(kit);
    return this.conConfronto(await this.caricamenti.avvia({ ...richiesta, idKit: kit.id }, idUtente, kit.gdo));
  }

  async statoCaricamento(id: string, idUtente: string): Promise<StatoCaricamentoPdf> {
    return this.conConfronto(await this.caricamenti.stato(id, idUtente));
  }

  riceviParte(id: string, indice: number, corpo: Readable, lunghezza: number | null, idUtente: string): Promise<StatoCaricamentoPdf> {
    return this.caricamenti.riceviParte(id, indice, corpo, lunghezza, idUtente);
  }

  annullaCaricamento(id: string, idUtente: string): Promise<StatoCaricamentoPdf> {
    return this.caricamenti.annulla(id, idUtente);
  }

  /**
   * Con tutte le parti arrivate, il PDF parte per Olimpo in background: risponde subito con lo stato
   * (fase "invio"); l'avanzamento e la fine arrivano con `notifica`.
   */
  async completaCaricamento(req: Request, id: string, idUtente: string, notifica: NotificaCaricamento): Promise<StatoCaricamentoPdf> {
    const attuale = await this.caricamenti.stato(id, idUtente);
    const avvisa: NotificaCaricamento = (evento, stato) => {
      if (evento !== 'complete') {
        notifica(evento, stato);
        return;
      }
      void this.conConfronto(stato).then(completo => notifica(evento, completo), () => notifica(evento, stato));
    };
    const { stato, fine } = await this.caricamenti.completa(id, idUtente, this.invioAOlimpo(req, attuale.idKit), avvisa);
    void fine.catch(errore => log.warn('Invio del PDF a Olimpo non concluso', { id, errore: messaggio(errore) }));
    return stato;
  }

  /** Manda il PDF ricomposto a Olimpo leggendolo dal disco, con il meta del file del volantino. */
  invioAOlimpo(req: Request, idKit: string): InvioAOlimpo {
    return async (file, suByte, segnale) => {
      const pdf = await pdfDelVolantino(idKit);
      const meta = pdf?.meta_olimpo_cloud && typeof pdf.meta_olimpo_cloud === 'object'
        ? pdf.meta_olimpo_cloud
        : { direttive: '', isOptional: false };
      const corpo = await multipartDaFile(
        { json_meta_materiale: JSON.stringify({ Id: '', FileHash: file.md5, FileName: file.nomeFile, JsonMeta: meta }) },
        { campo: 'file', percorso: file.percorso, nomeFile: file.nomeFile, tipoContenuto: 'application/pdf' },
        suByte,
      );
      const risposta = await ServerUtils.caricaInStreaming<RispostaOlimpo>(
        req,
        `${config.OLYMPUS_IP_ADDRESS}/materiali/uploadMateriale`,
        corpo,
        { timeoutMs: tempoMassimoInvio(file.dimensione), segnale },
      );
      if (segnale.aborted) throw segnale.reason instanceof Error ? segnale.reason : new Error('Invio annullato');
      const contenuto = risposta.data?.content;
      if (risposta.status < 200 || risposta.status >= 300 || !risposta.data?.esito || !contenuto?.id) {
        const dettaglio = risposta.data?.error ? `: ${risposta.data.error}` : risposta.status ? ` (HTTP ${risposta.status})` : ' (nessuna risposta)';
        throw new Error(`Olimpo non ha accettato il PDF${dettaglio}`);
      }
      return { idOlimpo: String(contenuto.id), pagine: pagineDelPdf(contenuto.pagine) };
    };
  }
}
