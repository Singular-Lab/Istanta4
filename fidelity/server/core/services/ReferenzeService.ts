import dayjs from 'dayjs';
import { Request as ExpressRequest } from 'express';
import { Op, QueryTypes, type WhereOptions } from 'sequelize';
import { v4 as uuidv4 } from 'uuid';
import { Colorize } from '../../../lib/Colorize';
import { FieldType, STATO_LAVORAZIONE_KIT_RUNTIME } from '../../../lib/enums';
import { BadRequestError, DatabaseError, ExternalApiError, NotFoundError, wrapDatabaseError, wrapNotFoundError } from '../../../lib/errors';
import {
  ContenutoAggiuntivoReferenza,
  FilterCondition,
  FilterConditionContesto,
  LoghiReferenza,
  PageLayoutItem,
  ReferenzeIstanta
} from '../../../lib/types';
import config from '../config';
import { guidDaRiferimentoOlimpo, urlFotoOlimpo, urlOlimpo } from '../utils/urlOlimpo';
import { sequelize } from '../db/SequelizeConnector';
import { IReferenzeService } from '../interfaces/IReferenzeService';
import { IWebPliantService } from '../interfaces/IWebPliantService';
import { log } from '../logger';
import { areeDellaGdo, verificaAreaCanaleDelWorkspace } from './areaCanaleDelWorkspace';
import { AnalisiKit } from '../models/analisi_kit';
import { ContenutiAggiuntiviReferenza } from '../models/contenuti_aggiuntivi_referenza';
import { PromoAttributes } from '../models/promo';
import { Referenze } from '../models/referenze';
import { ReferenzeGruppo, type ReferenzeGruppoAttributes } from '../models/referenze_gruppo';
import { RuntimeKit } from '../models/runtime_kit';
import { WorkspaceWebpliant } from '../models/workspace_webpliant';
import type { IPromoRepository } from '../repositories/PromoRepository';
import { normalizePromoModel } from '../utils/PromoModelUtils';
import { ServerUtils } from '../utils/ServerUtils';
import { verificaRisposta } from '../utils/rispostaServizi';
import { giornoDiRoma, visibileNelGiorno } from '../utils/visibilitaWebpliant';

/** Referenza come la restituisce Sequelize con raw: true: colonne snake_case, data_fields anche null. */
type ReferenzaGrezza = ReferenzeIstanta & {
  id_promo?: string | null;
  data_fields?: Record<string, unknown> | null;
};

/** Kit della risposta pubblica di getReferenzeWebPliant: la ricerca usa solo stato e referenze. */
type KitConReferenze = {
  stato_lavorazione?: string | null;
  webpliant?: ReferenzaGrezza[] | null;
};

function datiReferenza(ref: ReferenzeIstanta): Record<string, unknown> | undefined {
  const dati = (ref as ReferenzaGrezza).data_fields;
  return dati && typeof dati === 'object' ? dati : undefined;
}

function codiceReferenza(ref: ReferenzeIstanta): string | undefined {
  const codice = datiReferenza(ref)?.codice_referenza;
  return codice === undefined || codice === null ? undefined : String(codice);
}

function testoValorizzato(valore: unknown): valore is string {
  return typeof valore === 'string' && valore.trim() !== '';
}

/**
 * La prima referenza di ogni data_fields.codice_referenza, nell'ordine di lettura, in un solo
 * passaggio. Il confronto e' quello (===) del filtro con findIndex che sostituisce: "1" e 1 restano
 * distinti, e le referenze senza data_fields o senza codice valgono tutte undefined, quindi resta
 * solo la prima.
 */
export function primaReferenzaPerCodice<T extends { data_fields?: unknown }>(referenze: T[]): T[] {
  const visti = new Set<unknown>();
  const prime: T[] = [];
  for (const referenza of referenze) {
    const codice = (referenza.data_fields as { codice_referenza?: unknown } | null | undefined)?.codice_referenza;
    // NaN !== NaN: findIndex non trovava mai la riga, che restava fuori. Il Set invece lo vedrebbe uguale
    if (Number.isNaN(codice) || visti.has(codice)) continue;
    visti.add(codice);
    prime.push(referenza);
  }
  return prime;
}

/**
 * Le foto di gruppo che la ricerca pubblica puo' abbinare alle referenze dei kit: solo quelle dei
 * loro codici, non l'intera tabella. codice_referenza nel database e' testo e l'abbinamento usa
 * ===, quindi servono solo i codici di tipo stringa; senza codici non c'e' niente da leggere.
 */
async function gruppiDeiCodici(kit: KitConReferenze[]): Promise<ReferenzeGruppoAttributes[]> {
  const codici = new Set<string>();
  for (const k of kit) {
    for (const ref of Array.isArray(k.webpliant) ? k.webpliant : []) {
      const codice = ref?.data_fields?.codice_referenza;
      if (typeof codice === 'string') codici.add(codice);
    }
  }
  if (codici.size === 0) return [];
  const gruppi = await ReferenzeGruppo.findAll({ where: { codice_referenza: { [Op.in]: [...codici] } }, raw: true });
  return gruppi as unknown as ReferenzeGruppoAttributes[];
}

/** Filtro di contesto: confronto senza maiuscole e spazi ai bordi; i valori assenti restano assenti. */
function testoNormalizzato(valore: unknown): string | undefined {
  if (valore === undefined || valore === null) return undefined;
  return String(valore).trim().toLowerCase();
}

/** Valore di un campo in context_promo o context_tracciato (nomeCampo gia' minuscolo e senza spazi). */
function valoreDiContesto(contesto: unknown, nomeCampo: string): unknown {
  if (!Array.isArray(contesto)) return undefined;
  const voce = (contesto as Array<{ nome_field?: unknown; user_value?: unknown } | null>).find(
    (e) => typeof e?.nome_field === 'string' && e.nome_field.trim().toLowerCase() === nomeCampo
  );
  return voce?.user_value;
}

/**
 * Filtri sui data_fields, uguaglianza e appartenenza a un elenco (spec referenze-webpliant, Filtri
 * WebPliant): si confronta il testo, cosi' il codice "00123" non diventa il numero 123. Un campo
 * assente non e' uguale a nulla; true/false si confrontano senza maiuscole, come prima.
 */
function stessoTesto(valoreCampo: unknown, valoreFiltro: unknown): boolean {
  if (valoreCampo === undefined || valoreCampo === null || typeof valoreCampo === 'object') return false;
  const filtro = String(valoreFiltro).trim();
  if (typeof valoreCampo === 'boolean') return String(valoreCampo) === filtro.toLowerCase();
  return String(valoreCampo).trim() === filtro;
}

/**
 * Spec referenze-webpliant, "Referenza presente in piu promo visibili": per ogni codice resta una
 * sola referenza, quella della promo con la validita iniziale piu recente. A parita' di inizio
 * vince la promo con l'id minore e, nella stessa promo (stesso codice in due kit), la referenza
 * con l'id minore: la scelta non dipende dall'ordine in cui il DB restituisce le righe. Le
 * referenze senza codice restano tutte; l'ordine delle superstiti e' quello di partenza.
 */
function unaReferenzaPerCodice(referenze: ReferenzeIstanta[], inizioPromo: Map<string, number>): ReferenzeIstanta[] {
  const inizio = (ref: ReferenzeIstanta) => inizioPromo.get(String((ref as ReferenzaGrezza).id_promo)) ?? Number.NEGATIVE_INFINITY;
  const precede = (a: ReferenzeIstanta, b: ReferenzeIstanta): boolean => {
    if (inizio(a) !== inizio(b)) return inizio(a) > inizio(b);
    const promoA = String((a as ReferenzaGrezza).id_promo ?? '');
    const promoB = String((b as ReferenzaGrezza).id_promo ?? '');
    if (promoA !== promoB) return promoA < promoB;
    return String(a.id) < String(b.id);
  };

  const vincitrici = new Map<string, ReferenzeIstanta>();
  for (const ref of referenze) {
    const codice = codiceReferenza(ref);
    if (codice === undefined) continue;
    const attuale = vincitrici.get(codice);
    if (!attuale || precede(ref, attuale)) vincitrici.set(codice, ref);
  }
  return referenze.filter((ref) => {
    const codice = codiceReferenza(ref);
    return codice === undefined || vincitrici.get(codice) === ref;
  });
}

/**
 * Il modello PG vuole `foto` come array piatto di guidId (stringhe): il plugin manda
 * oggetti { nome, guidId } (il nome serve solo per il retry lato plugin), quindi qui
 * si appiattisce tenendo solo i guidId gia valorizzati — quelli non ancora caricati
 * hanno guidId vuoto e non sono referenziabili in Olimpo, si scartano.
 */
function appiattisciFoto(foto: ReferenzeIstanta['foto']): string[] {
  if (!Array.isArray(foto)) return [];
  return foto
    .map((f: any) => (typeof f === 'string' ? f : f?.guidId))
    .filter((guidId: unknown): guidId is string => typeof guidId === 'string' && guidId.length > 0);
}

/** Converts a ReferenzeIstanta (camelCase) to snake_case for the Referenze PG model */
function referenzaToSnakeCase(ref: ReferenzeIstanta): any {
  return {
    id: ref.id,
    compiled_fields: ref.compiledFields ?? (ref as any).compiled_fields,
    deleted_fields: ref.deletedFields ?? (ref as any).deleted_fields,
    data_fields: ref.dataFields ?? (ref as any).data_fields,
    foto: appiattisciFoto(ref.foto),
    meccanica: ref.meccanica,
    codice_box: ref.codiceBox ?? (ref as any).codice_box,
    foto_extra: ref.fotoExtra ?? (ref as any).foto_extra,
    group_elements: ref.groupElements ?? (ref as any).group_elements,
    id_runtime_kit: ref.guidIdKitRuntime ?? (ref as any).id_runtime_kit,
    id_promo: ref.idPromo ?? (ref as any).id_promo,
    pag: ref.pag,
    x: ref.x,
    y: ref.y,
    w: ref.w,
    h: ref.h,
    w_page: ref.wPage ?? (ref as any).w_page,
    h_page: ref.hPage ?? (ref as any).h_page,
    perc_ingombro: ref.percIngombro ?? (ref as any).perc_ingombro,
    aspect_ratio: ref.aspectRatio ?? (ref as any).aspect_ratio,
    createdAt: ref.createdAt ?? new Date(),
    updatedAt: ref.updatedAt ?? new Date(),
  };
}

/**
 * Sostituisce le referenze di un kit runtime con un nuovo insieme (spec referenze-webpliant,
 * "Sostituzione per runtime"). Cancellazione e inserimento stanno in una sola transazione:
 * se l'inserimento fallisce il kit resta con le referenze di prima, non vuoto.
 * Esportata anche fuori dalla classe perche FileManagementService non ha il service iniettato.
 * Nella stessa transazione si toglie il riepilogo del kit per le pagine dei punti vendita
 * (analisi_kit): si ricalcola dalle referenze nuove alla prossima lettura.
 */
export async function sostituisciReferenzeKit(idKitRuntime: string, referenze: ReferenzeIstanta[]): Promise<any> {
  try {
    return await sequelize.transaction(async (transaction) => {
      await Referenze.destroy({ where: { id_runtime_kit: idKitRuntime }, transaction });
      await AnalisiKit.destroy({ where: { id_kit_runtime: idKitRuntime }, transaction });
      return Referenze.bulkCreate(referenze.map(referenzaToSnakeCase), { transaction });
    });
  } catch (error) {
    throw wrapDatabaseError(error, {
      message: "Errore durante la sostituzione delle referenze del kit",
      operation: 'replace',
      entity: 'ReferenzeIstanta',
      details: { idKitRuntime }
    });
  }
}

// ─── Campi non ancora tradotti ────────────────────────────────────────
// Un campo col nome originale di un mapping si cerca, e si rinomina, dove lo mette
// TraduttoreReferenze: data_fields, elementi dei gruppi, etichette dei testi stampati
// (labelName e label_name) e campi eliminati. Nei campi eliminati il nome tradotto non si
// ripete e l'ordine resta quello di prima. Solo CAST(... AS ...) e niente apici nei commenti
// SQL: `?`, `::` e un apice spaiato confondono le sostituzioni di Sequelize.

const OGGETTO_O_VUOTO = (colonna: string) => `CASE WHEN jsonb_typeof(${colonna}) = 'object' THEN ${colonna} ELSE CAST('{}' AS jsonb) END`;
const ELENCO_O_VUOTO = (colonna: string) => `CASE WHEN jsonb_typeof(${colonna}) = 'array' THEN ${colonna} ELSE CAST('[]' AS jsonb) END`;

/** Una referenza che ha ancora il campo :campo, in uno dei quattro posti. */
const HA_IL_CAMPO = `
  jsonb_exists(${OGGETTO_O_VUOTO('r.data_fields')}, CAST(:campo AS text))
  OR EXISTS (SELECT 1 FROM jsonb_array_elements(${ELENCO_O_VUOTO('r.group_elements')}) e
             WHERE jsonb_typeof(e) = 'object' AND jsonb_exists(e, CAST(:campo AS text)))
  OR EXISTS (SELECT 1 FROM jsonb_array_elements(${ELENCO_O_VUOTO('r.compiled_fields')}) c
             WHERE jsonb_typeof(c) = 'object' AND (c ->> 'labelName' = CAST(:campo AS text) OR c ->> 'label_name' = CAST(:campo AS text)))
  OR CAST(:campo AS varchar) = ANY(r.deleted_fields)`;

/** :campo diventa :tradotto in un oggetto; se :tradotto c'e' gia' vince il suo valore. */
const RINOMINA_CHIAVE = (oggetto: string) => `
  CASE WHEN jsonb_typeof(${oggetto}) = 'object' AND jsonb_exists(${oggetto}, CAST(:campo AS text)) THEN
    CASE WHEN jsonb_exists(${oggetto}, CAST(:tradotto AS text)) THEN ${oggetto} - CAST(:campo AS text)
         ELSE (${oggetto} - CAST(:campo AS text)) || jsonb_build_object(CAST(:tradotto AS text), ${oggetto} -> CAST(:campo AS text)) END
  ELSE ${oggetto} END`;

const SINCRONIZZA_CAMPO = `
  UPDATE referenze r SET
    data_fields = ${RINOMINA_CHIAVE('r.data_fields')},
    group_elements = CASE WHEN jsonb_typeof(r.group_elements) = 'array' THEN
      (SELECT COALESCE(jsonb_agg(${RINOMINA_CHIAVE('g.e')} ORDER BY g.i), CAST('[]' AS jsonb))
       FROM jsonb_array_elements(r.group_elements) WITH ORDINALITY AS g(e, i))
      ELSE r.group_elements END,
    compiled_fields = CASE WHEN jsonb_typeof(r.compiled_fields) = 'array' THEN
      (SELECT COALESCE(jsonb_agg(CASE WHEN jsonb_typeof(g.c) = 'object' THEN g.c
          || CASE WHEN g.c ->> 'labelName' = CAST(:campo AS text) THEN jsonb_build_object('labelName', CAST(:tradotto AS text)) ELSE CAST('{}' AS jsonb) END
          || CASE WHEN g.c ->> 'label_name' = CAST(:campo AS text) THEN jsonb_build_object('label_name', CAST(:tradotto AS text)) ELSE CAST('{}' AS jsonb) END
        ELSE g.c END ORDER BY g.i), CAST('[]' AS jsonb))
       FROM jsonb_array_elements(r.compiled_fields) WITH ORDINALITY AS g(c, i))
      ELSE r.compiled_fields END,
    deleted_fields = CASE WHEN CAST(:campo AS varchar) = ANY(r.deleted_fields) THEN ARRAY(
      SELECT d.nome FROM unnest(array_replace(r.deleted_fields, CAST(:campo AS varchar), CAST(:tradotto AS varchar))) WITH ORDINALITY AS d(nome, i)
      GROUP BY d.nome ORDER BY min(d.i)) ELSE r.deleted_fields END,
    "updatedAt" = now()
  WHERE ${HA_IL_CAMPO}
  RETURNING r.id_runtime_kit`;

/** Per ogni nome originale, quante referenze salvate lo hanno ancora: una sola lettura della tabella. */
export async function contaCampiNonTradotti(campi: string[]): Promise<Record<string, number>> {
  if (!campi.length) return {};
  try {
    const righe = await sequelize.query<{ chiave: string; referenze: number }>(`
      SELECT t.chiave, CAST(count(DISTINCT t.id) AS integer) AS referenze FROM (
        SELECT r.id, k AS chiave FROM referenze r, jsonb_object_keys(${OGGETTO_O_VUOTO('r.data_fields')}) k
        UNION ALL
        SELECT r.id, k FROM referenze r, jsonb_array_elements(${ELENCO_O_VUOTO('r.group_elements')}) e,
          jsonb_object_keys(${OGGETTO_O_VUOTO('e')}) k
        UNION ALL
        SELECT r.id, c ->> 'labelName' FROM referenze r, jsonb_array_elements(${ELENCO_O_VUOTO('r.compiled_fields')}) c WHERE jsonb_typeof(c) = 'object'
        UNION ALL
        SELECT r.id, c ->> 'label_name' FROM referenze r, jsonb_array_elements(${ELENCO_O_VUOTO('r.compiled_fields')}) c WHERE jsonb_typeof(c) = 'object'
        UNION ALL
        SELECT r.id, d FROM referenze r, unnest(r.deleted_fields) d
      ) t WHERE t.chiave IN (:campi) GROUP BY t.chiave`,
      { replacements: { campi }, type: QueryTypes.SELECT }
    );
    return Object.fromEntries(righe.map((r) => [r.chiave, Number(r.referenze)]));
  } catch (error) {
    throw wrapDatabaseError(error, { message: "Errore durante il conteggio dei campi non tradotti", operation: 'get', entity: 'ReferenzeIstanta' });
  }
}

/**
 * Rinomina `campo` in `tradotto` in tutte le referenze che lo hanno, e toglie le analisi
 * salvate dei loro kit (come sostituisciReferenzeKit): tutto in una transazione, quindi o
 * cambiano tutte o nessuna.
 */
export async function sincronizzaCampoNonTradotto(campo: string, tradotto: string): Promise<{ referenze: number; kit: number }> {
  try {
    return await sequelize.transaction(async (transaction) => {
      const [righe] = await sequelize.query(SINCRONIZZA_CAMPO, { replacements: { campo, tradotto }, transaction });
      const kit = [...new Set((righe as Array<{ id_runtime_kit: string }>).map((r) => r.id_runtime_kit))];
      if (kit.length) await AnalisiKit.destroy({ where: { id_kit_runtime: kit }, transaction });
      return { referenze: (righe as unknown[]).length, kit: kit.length };
    });
  } catch (error) {
    throw wrapDatabaseError(error, {
      message: "Errore durante la sincronizzazione del campo: nessuna referenza e' stata modificata",
      operation: 'update',
      entity: 'ReferenzeIstanta',
      details: { campo, tradotto },
    });
  }
}

/**
 * ReferenzeServicePg - Autonomous service for referenze operations
 *
 * Handles all referenze-related business logic including:
 * - CRUD operations on referenze
 * - Search and filtering with Sequelize queries
 * - Contenuti aggiuntivi management
 * - ISTANTA API integration (loghi, addestramenti)
 * - Policy-based filtering engine
 */
/** Maps a raw PG referenza (snake_case) to the camelCase shape expected by the client */
function normalizeReferenzaFromPg(raw: any): ReferenzeIstanta {
  const fotoExtra: any[] = Array.isArray(raw.foto_extra)
    ? raw.foto_extra.map((f: any) => ({
        ...f,
        guidId: f.guidId ?? f.guid_id,
      }))
    : (Array.isArray(raw.fotoExtra) ? raw.fotoExtra : []);

  return {
    ...raw,
    // identity fields that may differ
    guidIdKitRuntime: raw.guidIdKitRuntime ?? raw.id_runtime_kit,
    idPromo:          raw.idPromo          ?? raw.id_promo,
    compiledFields:   raw.compiledFields   ?? raw.compiled_fields  ?? [],
    deletedFields:    raw.deletedFields    ?? raw.deleted_fields   ?? [],
    dataFields:       raw.dataFields       ?? raw.data_fields      ?? {},
    groupElements:    raw.groupElements    ?? raw.group_elements   ?? [],
    fotoExtra,
    codiceBox:        raw.codiceBox        ?? raw.codice_box,
    wPage:            raw.wPage            ?? raw.w_page,
    hPage:            raw.hPage            ?? raw.h_page,
    percIngombro:     raw.percIngombro     ?? raw.perc_ingombro,
    aspectRatio:      raw.aspectRatio      ?? raw.aspect_ratio,
    fotoSingolaForzata: raw.fotoSingolaForzata ?? raw.foto_singola_forzata,
    // keep foto as-is (already transformed before calling this function, or left for the caller)
  } as ReferenzeIstanta;
}

/** Riporta a GUID le foto e le foto extra che arrivano come URL Olimpo. */
export function riferimentiOlimpoComeGuid<T extends object>(data: T): T {
  const guid = (v: unknown) => (typeof v === 'string' ? guidDaRiferimentoOlimpo(v) : v);
  const conGuid = (f: any) => (f && typeof f === 'object' && 'guidId' in f ? { ...f, guidId: guid(f.guidId) } : f);
  const copia: any = { ...data };
  if (Array.isArray(copia.foto)) {
    copia.foto = copia.foto.map((f: unknown) => (typeof f === 'string' ? guid(f) : conGuid(f)));
  }
  for (const campo of ['foto_extra', 'fotoExtra']) {
    if (Array.isArray(copia[campo])) copia[campo] = copia[campo].map(conGuid);
  }
  return copia;
}

export class ReferenzeService implements IReferenzeService {

  constructor(
    private readonly promoRepository: IPromoRepository,
    private readonly webPliantService: IWebPliantService
  ) { }

  // ─── Referenze CRUD ────────────────────────────────────────────────

  async getReferenzaByEAN(ean: string): Promise<ReferenzeIstanta> {
    try {
      const result = await Referenze.findOne({ where: { ean } as any, raw: true });
      if (!result) throw wrapNotFoundError(new Error("Riferimento non trovato"), {
        message: "Riferimento non trovato",
        entityType: "ReferenzeIstanta",
        entityId: ean
      });
      return normalizeReferenzaFromPg(result);
    } catch (error) {
      if (error instanceof NotFoundError) throw error;
      throw wrapDatabaseError(new Error("Errore durante il recupero del riferimento"), {
        message: "Errore durante il recupero del riferimento",
        operation: 'get',
        entity: 'ReferenzeIstanta',
        details: { error }
      });
    }
  }

  async getAllReferenze(): Promise<ReferenzeIstanta[]> {
    try {
      const referenze = await Referenze.findAll({ raw: true }) as unknown as ReferenzaGrezza[];
      return primaReferenzaPerCodice(referenze).map(normalizeReferenzaFromPg);
    } catch (error) {
      throw wrapDatabaseError(new Error("Errore durante il recupero delle referenze"), {
        message: "Errore durante il recupero delle referenze",
        operation: 'get',
        entity: 'ReferenzeIstanta',
        details: { error }
      });
    }
  }

  async getReferenzaById(id: string): Promise<ReferenzeIstanta> {
    try {
      const result = await Referenze.findOne({ where: { id }, raw: true });
      return result ? normalizeReferenzaFromPg(result) : result as unknown as ReferenzeIstanta;
    } catch (error: any) {
      throw wrapDatabaseError(new Error("Errore durante la creazione della referenza"), {
        message: "Errore durante la creazione della referenza",
        operation: 'findOne',
        entity: 'ReferenzeIstanta',
        details: { error }
      });
    }
  }

  async getReferenzaByCodice(codice: string): Promise<ReferenzeIstanta | null> {
    try {
      const result = await Referenze.findOne({
        where: { data_fields: { codice_referenza: codice } } as any,
        raw: true
      }) as unknown as any | null;

      if (result) {
        result.foto = Array.isArray(result.foto)
          ? result.foto
              .map((f: any) => typeof f === "string" ? f : f?.guidId)
              .filter(Boolean)
              .map((riferimento: string) => urlFotoOlimpo(riferimento))
          : [];
      }

      return result ? normalizeReferenzaFromPg(result) : null;
    } catch (error) {
      throw wrapDatabaseError(new Error("Errore durante il recupero della referenza"), {
        message: "Errore durante il recupero della referenza",
        operation: 'findOne',
        entity: 'ReferenzeIstanta',
        details: { codice },
      });
    }
  }

  async updateReferenzaWebpliant(data: ReferenzeIstanta): Promise<any> {
    try {
      // Il frontend rimanda le foto cosi' come le ha ricevute, gia' trasformate in URL:
      // nel DB vanno i GUID, da cui gli URL si ricostruiscono a ogni lettura
      const result = await Referenze.update(riferimentiOlimpoComeGuid(data) as any, { where: { id: data.id } });
      return result;
    } catch (error) {
      throw wrapDatabaseError(new Error("Errore durante l'aggiornamento della referenza"), {
        message: "Errore durante l'aggiornamento della referenza",
        operation: 'updateOne',
        entity: 'ReferenzeIstanta',
        details: { error }
      });
    }
  }




  async updateReferenza(id: string, data: ReferenzeIstanta): Promise<any> {
    try {
      const result = await Referenze.update(data as any, { where: { id } });
      return result;
    } catch (error: any) {
      throw wrapDatabaseError(new Error("Errore durante la creazione della referenza"), {
        message: "Errore durante la creazione della referenza",
        operation: 'updateOne',
        entity: 'ReferenzeIstanta',
        details: { error }
      });
    }
  }

  async sostituisciReferenzeKit(idKitRuntime: string, referenze: ReferenzeIstanta[]): Promise<any> {
    return sostituisciReferenzeKit(idKitRuntime, referenze);
  }

  async contaCampiNonTradotti(campi: string[]): Promise<Record<string, number>> {
    return contaCampiNonTradotti(campi);
  }

  async sincronizzaCampoNonTradotto(campo: string, tradotto: string): Promise<{ referenze: number; kit: number }> {
    return sincronizzaCampoNonTradotto(campo, tradotto);
  }

  // ─── Ricerca ───────────────────────────────────────────────────────

  async ricercaReferenzePromo(data: { query: string; idWorkspace: string; idArea: string; idCanale: string }): Promise<any[]> {
    // Richiesta non valida: 400, non un errore di database
    if (!data || !data.query || typeof data.query !== "string") {
      throw new BadRequestError({ message: "Query non valida" });
    }
    // Ricerca pubblica: senza area e canale non si sa quali kit mostrare (spec referenze-webpliant,
    // Referenze pubbliche per area e canale)
    if (!testoValorizzato(data.idArea) || !testoValorizzato(data.idCanale)) {
      throw new BadRequestError({ message: "Area e canale sono obbligatori per la ricerca" });
    }

    try {
      const searchTerms = data.query.toLowerCase().split(" ");
      const kitTrovati: KitConReferenze[] = await this.webPliantService.getReferenzeWebPliant(data.idWorkspace, new Date(), data.idArea, data.idCanale);
      // Il pubblico cerca solo fra i kit PUBBLICATI (spec referenze-webpliant)
      const kitRuntime = Array.isArray(kitTrovati)
        ? kitTrovati.filter((kit) => kit?.stato_lavorazione === STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO)
        : [];

      if (kitRuntime.length === 0) {
        throw wrapNotFoundError(new Error("Nessuna referenza trovata"), {
          message: "Nessuna referenza trovata",
          entityType: "ReferenzeIstanta",
          entityId: data.idWorkspace
        });
      }

      const refsGruppo = await gruppiDeiCodici(kitRuntime);
      const referenze = await Promise.all(
        kitRuntime.flatMap((kit) =>
          (Array.isArray(kit.webpliant) ? kit.webpliant : []).map(async (ref: any) => {
            ref.foto = ref.foto
              ?.map((f: any) => typeof f === "string" ? f : f?.guidId)
              .filter(Boolean)
              .map((riferimento: string) => urlFotoOlimpo(riferimento, { performante: true })) || [];
            let refGruppo = refsGruppo.find(r => r.codice_referenza === (ref as any).data_fields?.codice_referenza && r.id_area === data.idArea && r.id_canale === data.idCanale);
            if (!refGruppo) {
              refGruppo = refsGruppo.find(r => r.codice_referenza === (ref as any).data_fields?.codice_referenza && r.id_area === undefined && r.id_canale === undefined);
            }
            if (!refGruppo) {
              refGruppo = refsGruppo.find(r => r.codice_referenza === (ref as any).data_fields?.codice_referenza && r.id_area === undefined && r.id_canale === data.idCanale);
            }
            if (!refGruppo) {
              refGruppo = refsGruppo.find(r => r.codice_referenza === (ref as any).data_fields?.codice_referenza && r.id_area === data.idArea && r.id_canale === undefined);
            }
            if (!refGruppo) {
              refGruppo = refsGruppo.find(r => r.codice_referenza === (ref as any).data_fields?.codice_referenza);
            }
            ref.fotoGruppo = refGruppo ? urlOlimpo('/foto/getThumbNailOnDemand', { guidId: refGruppo.guid_id_olympo, performante: true }) : undefined;
            (ref as any).foto_extra = (ref as any).foto_extra?.map((f: LoghiReferenza) => ({
              ...f,
              guidId: urlFotoOlimpo(f.guidId, { performante: true })
            })) || [];
            return ref;
          })
        )
      );

      const calculateScore = (ref: any) => {
        let score = 0;
        const fieldsToCheck = [
          { field: "descrizione_uno", exactMatchWeight: 3, partialMatchWeight: 2 },
          { field: "descrizione_due", exactMatchWeight: 3, partialMatchWeight: 0.8 },
          { field: "descrizione_tre", exactMatchWeight: 2, partialMatchWeight: 0.5 },
          { field: "descrizione_peso", exactMatchWeight: 0.8, partialMatchWeight: 0.1 }
        ];

        const checkSimilarity = (searchTerm: string, fieldValue: string) => {
          if (fieldValue === searchTerm) {
            return { isMatch: true, isExact: true };
          }

          if (fieldValue.includes(searchTerm)) {
            return { isMatch: true, isExact: false };
          }

          const minLength = Math.min(searchTerm.length, fieldValue.length);
          const commonPrefix = minLength >= 4 ? searchTerm.substring(0, 4) === fieldValue.substring(0, 4) : false;

          const isPluralOrSingular =
            (searchTerm.endsWith('o') && fieldValue === `${searchTerm.slice(0, -1)}i`) ||
            (searchTerm.endsWith('i') && fieldValue === `${searchTerm.slice(0, -1)}o`) ||
            (searchTerm.endsWith('a') && fieldValue === `${searchTerm.slice(0, -1)}e`) ||
            (searchTerm.endsWith('e') && fieldValue === `${searchTerm.slice(0, -1)}a`);

          return {
            isMatch: commonPrefix || isPluralOrSingular,
            isExact: false,
            isSimilar: true
          };
        };

        // Referenza senza data_fields: nulla su cui cercare, si salta
        const dataFields = datiReferenza(ref);
        if (!dataFields) return 0;

        for (const searchTerm of searchTerms) {
          for (const { field, exactMatchWeight, partialMatchWeight } of fieldsToCheck) {
            const fieldValue = dataFields[field];

            if (typeof fieldValue !== 'string') continue;

            const fieldWords = fieldValue.toLowerCase().split(/\s+/);

            for (const word of fieldWords) {
              const similarity = checkSimilarity(searchTerm, word);

              if (similarity.isMatch) {
                if (similarity.isExact) {
                  score += searchTerm.length * exactMatchWeight;
                } else if (similarity.isSimilar) {
                  score += searchTerm.length * (partialMatchWeight * 0.8);
                } else {
                  score += searchTerm.length * partialMatchWeight;
                }
              }
            }
          }
        }

        return score;
      };

      const results = referenze
        .map(ref => ({ ref: normalizeReferenzaFromPg(ref), score: calculateScore(ref) }))
        .filter(item => item.score > 0)
        .sort((a, b) => b.score - a.score);

      return results;
    } catch (error) {
      if (error instanceof NotFoundError || error instanceof DatabaseError || error instanceof BadRequestError) throw error;
      throw wrapDatabaseError(new Error("Errore durante la ricerca delle referenze"), {
        message: "Errore durante la ricerca delle referenze",
        operation: 'get',
        entity: 'ReferenzeIstanta',
        details: { error }
      });
    }
  }

  async getAllReferenzePromoInCorso(filtri: {
    idArea?: string,
    idCanale?: string,
    idPromo?: string,
    data_da?: string,
    data_a?: string,
    sigle_reparto?: string[]
  }): Promise<ReferenzeIstanta[]> {
    try {
      if (filtri === undefined) {
        filtri = {}
      }
      const promoInCorso = await this.promoRepository.findAllWithOptions({
        where: {
          ...(filtri.data_da && { validita_dal: { [Op.lte]: dayjs(filtri.data_da).toDate() } }),
          ...(filtri.data_a && { validita_al: { [Op.gte]: dayjs(filtri.data_a).toDate() } })
        } as WhereOptions<PromoAttributes>
      });
      const promoIdsInCorso = promoInCorso.map((promo) => normalizePromoModel(promo).id_promo);
      const kitRuntime = await RuntimeKit.findAll({
        where: { id_promo: { [Op.in]: promoIdsInCorso } },
        raw: true
      }) as unknown as any[];
      if (kitRuntime.length === 0) {
        return []
      }
      let referenze = await Referenze.findAll({
        where: {
          id_runtime_kit: { [Op.in]: kitRuntime.map((kit) => kit.id) },
          ...(filtri.idArea && { id_area: filtri.idArea } as any),
          ...(filtri.idCanale && { id_canale: filtri.idCanale } as any)
        },
        raw: true
      }) as any[];
      if (referenze.length === 0) {
        return []
      }
      if (filtri.sigle_reparto) {
        referenze = referenze.filter((referenza) => {
          return filtri.sigle_reparto?.includes((referenza as any).data_fields["reparto"] as string)
        })
      }
      return referenze.map(normalizeReferenzaFromPg);
    } catch (error) {
      throw new DatabaseError({
        message: "Errore durante il recupero delle referenze delle promozioni in corso",
        operation: 'get',
        entity: 'ReferenzeIstanta',
        cause: error instanceof Error ? error : undefined
      });
    }
  }

  async getFilteredReferenze(
    idWorkspace: string,
    dataSelezionata: Date | string,
    idArea: string | undefined,
    idCanale: string | undefined,
    idPV: string | undefined,
    item: PageLayoutItem,
    isEditor: boolean
  ): Promise<ReferenzeIstanta[]> {
    // Senza l'elemento della pagina non ci sono filtri da applicare: richiesta non valida
    if (!item || typeof item !== 'object') {
      throw new BadRequestError({ message: "Elemento della pagina mancante" });
    }
    // Spec referenze-webpliant, "Referenze pubbliche per area e canale": il carosello e la griglia
    // pubblici sono sempre di un'area e di un canale; all'editor restano facoltativi
    if (!isEditor && (!testoValorizzato(idArea) || !testoValorizzato(idCanale))) {
      throw new BadRequestError({
        message: "Area e canale sono obbligatori per consultare le referenze",
        details: { idWorkspace, idArea: idArea ?? null, idCanale: idCanale ?? null }
      });
    }

    try {
      // Step 1: Verifica esistenza workspace
      const workspace = await WorkspaceWebpliant.findOne({ where: { id: idWorkspace }, raw: true });
      if (!workspace) {
        throw new NotFoundError({
          message: "Workspace non trovato",
          entityType: "WorkspaceDataWebPliant",
          entityId: idWorkspace
        });
      }
      // Area e canale della GDO del workspace, altrimenti 404 e nessuna referenza
      await verificaAreaCanaleDelWorkspace(workspace.id_gdo, idArea, idCanale);

      // Step 2: promo visibili nel giorno della consultazione, a giorni di calendario di Roma come
      // WebPliant (spec referenze-webpliant, Visibilita temporale): l'ultimo giorno di validita e'
      // incluso per intero. Fuori dall'editor una promo si vede in anticipo di offset_visibilita
      // giorni. Il DB fa solo un prefiltro largo (fine validita da un giorno prima), decide
      // visibileNelGiorno.
      const giornoConsultazione = giornoDiRoma(dataSelezionata);
      const promoNonScadute = await this.promoRepository.findAllWithOptions({
        where: {
          validita_al: { [Op.gte]: dayjs(giornoConsultazione).subtract(1, 'day').toDate() }
        } as WhereOptions<PromoAttributes>,
        attributes: ['id_promo', 'validita_dal', 'validita_al', 'offset_visibilita']
      });
      const promoValide = promoNonScadute.map(normalizePromoModel).filter(promo => visibileNelGiorno({
        validitaDal: promo.validita_dal,
        validitaAl: promo.validita_al,
        offsetGiorni: isEditor ? 0 : Number(promo.offset_visibilita) || 0,
      }, giornoConsultazione));

      if (promoValide.length === 0) {
        return [];
      }

      const promoIds = promoValide.map(promo => promo.id_promo);
      const inizioPromo = new Map(promoValide.map(promo => [String(promo.id_promo), dayjs(promo.validita_dal).valueOf()]));

      // Step 3: Ottieni i kit runtime per area/canale. Il pubblico vede solo i kit PUBBLICATI,
      // l'editor anche quelli in lavorazione o in revisione (spec referenze-webpliant)
      const kitRuntimeWhere: any = {
        id_promo: { [Op.in]: promoIds },
        // Senza area (editor) solo le aree della GDO del workspace
        id_area: idArea ? idArea : { [Op.in]: await areeDellaGdo(workspace.id_gdo) },
        ...(idCanale && { id_canale: idCanale }),
        ...(!isEditor && { stato_lavorazione: STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO })
      };
      const kitRuntimeList = await RuntimeKit.findAll({ where: kitRuntimeWhere, raw: true });

      if (kitRuntimeList.length === 0) {
        return [];
      }

      const kitRuntimeIds = kitRuntimeList.map((kit: any) => kit.id);

      // Step 4: Ottieni le referenze per i kit runtime trovati
      const referenzeWhere: any = {
        id_runtime_kit: { [Op.in]: kitRuntimeIds },
        id_promo: { [Op.in]: promoIds }
      };

      let referenze = await Referenze.findAll({ where: referenzeWhere, raw: true }) as unknown as ReferenzeIstanta[];

      // Step 5: Applica filtri contesto se presenti (in JS)
      if (item.content?.filtriContesto) {
        referenze = this.applyContestoFilters(referenze, item.content.filtriContesto);
      }

      // Step 6: Applica filtri nuovi se presenti (in JS)
      if (item.content?.filtersNew) {
        referenze = this.applyFiltersNew(referenze, item.content.filtersNew);
      }

      // Step 7: Applica filtri policy contenuto (in JS)
      referenze = this.applyPolicyFilters(referenze, item, idArea, idCanale, idPV);

      // Step 8: Deduplicazione per codice_referenza: vince la promo con l'inizio piu recente
      referenze = unaReferenzaPerCodice(referenze, inizioPromo);

      // Step 9: Trasforma le foto e normalizza i campi per il client
      referenze = referenze.map((ref) => {
        const raw = ref as any;
        const fotoTransformed = Array.isArray(raw.foto)
          ? raw.foto
              .map((f: any) => typeof f === "string" ? f : f?.guidId)
              .filter(Boolean)
              .map((riferimento: string) => urlFotoOlimpo(riferimento, { performante: true }))
          : [];
        const fotoExtraTransformed = Array.isArray(raw.foto_extra)
          ? raw.foto_extra.map((f: any) => ({
              ...f,
              guidId: urlFotoOlimpo(f.guid_id ?? f.guidId, { performante: true }),
              sigla: f.sigla,
              tipo: f.tipo,
            }))
          : (Array.isArray(raw.fotoExtra) ? raw.fotoExtra : []);
        return normalizeReferenzaFromPg({ ...raw, foto: fotoTransformed, foto_extra: fotoExtraTransformed });
      });

      // Step 10: Limita risultati se editor
      if (isEditor) {
        referenze = referenze.slice(0, 20);
      }

      log.info(`Referenze filtrate trovate: ${referenze.length}`);
      return referenze;

    } catch (error) {
      log.error('Errore nella pipeline getFilteredReferenze', {
        error: error instanceof Error ? error.message : 'Unknown error',
        idWorkspace,
        idArea,
        idCanale
      });
      throw error;
    }
  }

  // ─── Loghi e Immagini ─────────────────────────────────────────────

  async getAllLoghiDaReferenze(req: ExpressRequest): Promise<LoghiReferenza[]> {
    try {
      type LoghiBolli = {
        esito: boolean,
        content: {
          id: string;
          nome: string;
          guidId: string;
          sigla: string;
          dataModifica: string;
          tipo: number;
          escluso: boolean;
        }[];
      };
      const data = verificaRisposta<LoghiBolli>(
        await ServerUtils.sendToFICOApi<LoghiBolli>(
          req,
          `${config.ISTANTA_IP_ADDRESS}/FicoProcess/getLoghiBolli`,
          "GET",
          {},
          undefined,
          undefined,
          { categoria: 'lettura', idempotente: true },
        ),
        'ISTANTA',
        '/FicoProcess/getLoghiBolli'
      );

      if (data.content.length === 0) {
        throw wrapNotFoundError(new Error("Nessun logo trovato"), {
          message: "Nessun logo trovato",
          entityType: "LoghiReferenza",
          entityId: ""
        });
      }

      return data.content.map(r => ({
        guidId: urlOlimpo('/foto/getThumbNailOnDemand', { guidId: r.guidId }),
        sigla: r.sigla,
        tipo: r.tipo,
      }));

    } catch (error) {
      if (error instanceof ExternalApiError) throw error;
      console.error('Errore durante il recupero dei loghi:', error);
      if (error instanceof NotFoundError) {
        throw error;
      }
      throw wrapDatabaseError(new Error("Errore durante il recupero dei loghi"), {
        message: "Errore durante il recupero dei loghi",
        operation: 'get',
        entity: 'LoghiReferenza',
        details: { error }
      });
    }
  }

  async resolveImmaginiGruppo(): Promise<any> {
    try {
      const resultAllRefsConGruppo = await Referenze.findAll({ raw: true }) as unknown as ReferenzeIstanta[];
      if (!resultAllRefsConGruppo || resultAllRefsConGruppo.length === 0) {
        throw wrapNotFoundError(new Error("Nessuna referenza con foto di gruppo trovata"), {
          message: "Nessuna referenza con foto di gruppo trovata",
          entityType: "ReferenzeIstanta",
          entityId: "all"
        });
      }

      log.debug(`Trovate ${resultAllRefsConGruppo.length} referenze con potenziali foto di gruppo`);

      const results: { codiceReferenza: string, inserted: boolean }[] = [];
      for (const r of resultAllRefsConGruppo) {
        const fotoGruppo = (r as any).fotoGruppo;
        if (fotoGruppo !== undefined && fotoGruppo !== null) {
          const inserimentoResult = await ReferenzeGruppo.create({
            id: uuidv4(),
            guid_id_olympo: fotoGruppo,
            codice_referenza: (r as any).data_fields?.codice_referenza
          } as any);

          results.push({
            codiceReferenza: (r as any).data_fields?.codice_referenza as string,
            inserted: !!inserimentoResult
          });
        }
      }

      return {
        totalProcessed: resultAllRefsConGruppo.length,
        inserted: results.filter(r => r.inserted).length,
        details: results
      };
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error;
      } else {
        throw wrapDatabaseError(new Error("Errore durante la risoluzione delle immagini di gruppo"), {
          message: "Errore durante la risoluzione delle immagini di gruppo",
          operation: 'create',
          entity: 'ReferenzeGruppo',
          details: { error }
        });
      }
    }
  }

  // ─── Contenuti Aggiuntivi ─────────────────────────────────────────

  async creaContenutiAggiuntiviReferenza(data: ContenutoAggiuntivoReferenza): Promise<boolean> {
    try {
      if (!data.guidId) {
        data.guidId = uuidv4();
        const result = await ContenutiAggiuntiviReferenza.create({
          id: data.guidId,
          ...(data as any)
        });
        return !!result;
      } else {
        delete (data as any)._id;
        const [affectedCount] = await ContenutiAggiuntiviReferenza.update(
          data as any,
          { where: { id: data.guidId } }
        );
        return affectedCount === 1;
      }
    } catch (error) {
      throw wrapDatabaseError(new Error("Errore durante la creazione/aggiornamento dei contenuti aggiuntivi"), {
        message: "Errore durante la creazione/aggiornamento dei contenuti aggiuntivi",
        operation: 'create',
        entity: 'ContenutoAggiuntivoReferenza',
        details: { error }
      });
    }
  }

  async getAllContenutiAggiuntivi(): Promise<ContenutoAggiuntivoReferenza[]> {
    try {
      const contenuti = await ContenutiAggiuntiviReferenza.findAll({ raw: true }) as unknown as ContenutoAggiuntivoReferenza[];
      return contenuti;
    } catch (error) {
      console.error('Errore durante il recupero dei contenuti aggiuntivi:', error);
      throw wrapDatabaseError(new Error("Errore durante il recupero dei contenuti aggiuntivi"), {
        message: "Errore durante il recupero dei contenuti aggiuntivi",
        operation: 'get',
        entity: 'ContenutoAggiuntivoReferenza',
        details: { error }
      });
    }
  }

  async getContenutiAggiuntiviDaRegolePerReferenza(referenza: ReferenzeIstanta): Promise<ContenutoAggiuntivoReferenza[]> {
    try {
      const allContenuti = await this.getAllContenutiAggiuntivi();
      if (Array.isArray(allContenuti)) {
        const contenutiScelti = allContenuti.filter((contenuto) => {
          if (contenuto.regole && contenuto.regole.length > 0) {
            for (const regola of contenuto.regole) {
              // First check if we're dealing with the special "loghi" field
              if (regola.field === "loghi") {
                const logo = (referenza as any).foto_extra.find((f: any) => (f.guidId ?? f.guid_id) === regola.value);
                if (logo) {
                  return true;
                }
                return false;
              }
              // For normal fields in data_fields
              else if ((referenza as any).data_fields[regola.field] !== undefined) {
                const fieldValue = (referenza as any).data_fields[regola.field];
                const ruleValue = regola.value;

                // Handle array comparisons
                if (Array.isArray(fieldValue)) {
                  switch (regola.operator) {
                    case "equal":
                      // For arrays, check if arrays are identical or if item exists in array
                      if (Array.isArray(ruleValue)) {
                        // Compare two arrays
                        return JSON.stringify(fieldValue.sort()) === JSON.stringify(ruleValue.sort());
                      } else {
                        // Check if single value exists in array
                        return fieldValue.includes(ruleValue);
                      }
                    case "not-equal":
                      if (Array.isArray(ruleValue)) {
                        return JSON.stringify(fieldValue.sort()) !== JSON.stringify(ruleValue.sort());
                      } else {
                        return !fieldValue.includes(ruleValue);
                      }
                    case "contains":
                      // Check if array contains the item
                      return fieldValue.includes(ruleValue);
                    default:
                      // Other operators don't make sense for arrays
                      return false;
                  }
                }
                // Handle numeric comparisons
                else if (typeof fieldValue === 'number' || !isNaN(Number(fieldValue))) {
                  const numFieldValue = Number(fieldValue);
                  const numRuleValue = Number(ruleValue);

                  switch (regola.operator) {
                    case "equal":
                      return numFieldValue === numRuleValue;
                    case "not-equal":
                      return numFieldValue !== numRuleValue;
                    case "greater-than":
                      return numFieldValue > numRuleValue;
                    case "less-than":
                      return numFieldValue < numRuleValue;
                    default:
                      // String operations don't apply to numbers
                      return false;
                  }
                }
                // Handle string comparisons
                else if (typeof fieldValue === 'string') {
                  const strFieldValue = String(fieldValue);
                  const strRuleValue = String(ruleValue);

                  switch (regola.operator) {
                    case "equal":
                      return strFieldValue === strRuleValue;
                    case "not-equal":
                      return strFieldValue !== strRuleValue;
                    case "greater-than":
                      return strFieldValue > strRuleValue;
                    case "less-than":
                      return strFieldValue < strRuleValue;
                    case "contains":
                      return strFieldValue.includes(strRuleValue);
                    case "startsWith":
                      return strFieldValue.startsWith(strRuleValue);
                    case "endsWith":
                      return strFieldValue.endsWith(strRuleValue);
                    default:
                      return false;
                  }
                }
                // Handle boolean values
                else if (typeof fieldValue === 'boolean') {
                  // Convert rule value to boolean for comparison
                  const boolRuleValue = Boolean(ruleValue) === true || ruleValue === 'true';

                  switch (regola.operator) {
                    case "equal":
                      return fieldValue === boolRuleValue;
                    case "not-equal":
                      return fieldValue !== boolRuleValue;
                    default:
                      // Other operations don't make sense for booleans
                      return false;
                  }
                }
                // Default case if type is not handled
                return false;
              }
            }
          }
          return false;
        });
        return contenutiScelti;
      }
      return [];
    } catch (error) {
      console.error('Errore durante il recupero dei contenuti aggiuntivi:', error);
      throw wrapDatabaseError(new Error("Errore durante il recupero dei contenuti aggiuntivi"), {
        message: "Errore durante il recupero dei contenuti aggiuntivi",
        operation: 'get',
        entity: 'ContenutoAggiuntivoReferenza',
        details: { error }
      });
    }
  }

  // ─── ISTANTA & WebPliant data ─────────────────────────────────────

  async getAddestramentiDaIstanta(req: ExpressRequest): Promise<any[]> {
    try {
      type Addestramenti = {
        content: {
          nome: string, id: number, fields: {
            idAddestramento: number,
            idCampo: number,
            indice: number,
            nomeColonna: string,
            nomeColonnaOriginale: string,
            nomeVisualizzato: string
          }[]
        }[], esito: boolean, error: string
      };
      const data = verificaRisposta<Addestramenti>(
        await ServerUtils.sendToFICOApi<Addestramenti>(req, `${config.ISTANTA_IP_ADDRESS}/FicoProcess/getAddestramenti/true`, 'GET', undefined, undefined, undefined, { categoria: 'lettura', idempotente: true }),
        'ISTANTA',
        '/FicoProcess/getAddestramenti'
      );
      return data.content;
    } catch (error) {
      if (error instanceof ExternalApiError) throw error;
      console.error(Colorize.bgRed('Errore durante il recupero degli addestramenti:'), error);
      throw wrapDatabaseError(new Error("Errore durante il recupero degli addestramenti"), {
        message: "Errore durante il recupero degli addestramenti",
        operation: 'sendToFICOApi',
        entity: 'ServerUtils',
        details: { error }
      });
    }
  }

  async getDatiPerWebPliantDisponibili(): Promise<any[]> {
    try {
      const kit = await RuntimeKit.findAll({ where: { files_data: { [Op.ne]: null } } as any, raw: true });
      return kit;
    } catch (error) {
      throw wrapDatabaseError(new Error("Errore durante il recupero dei dati webpliant"), {
        message: "Errore durante il recupero dei dati webpliant",
        operation: 'find',
        entity: 'KitRunTimeModel',
        details: { error }
      });
    }
  }

  // ─── In-Memory Filter Helpers (private) ───────────────────────────
  // Applied in JavaScript after fetching data from PostgreSQL.

  private applyFiltersNew(referenze: ReferenzeIstanta[], filters: Array<FilterCondition[]>): ReferenzeIstanta[] {
    if (!filters || filters.length === 0) return referenze;

    return referenze.filter((ref) => {
      // OR across filter groups
      return filters.some((filterGroup) => {
        if (!filterGroup || filterGroup.length === 0) return false;
        // AND within a filter group
        return filterGroup.every((filter) => {
          const fieldValue = (ref as any).data_fields?.[filter.field.toLowerCase().trim()];
          return this.evaluateSingleFilter(fieldValue, filter);
        });
      });
    });
  }

  private applyContestoFilters(referenze: ReferenzeIstanta[], filters: FilterConditionContesto[]): ReferenzeIstanta[] {
    if (!filters || filters.length === 0) return referenze;

    // Group filters by field name
    const groupedFilters = filters.reduce((accumulator: any, filter: FilterConditionContesto) => {
      const fieldName = filter.nome_field.toLowerCase().trim();
      if (!accumulator[fieldName]) {
        accumulator[fieldName] = [];
      }
      accumulator[fieldName].push(filter);
      return accumulator;
    }, {});

    return referenze.filter((ref) => {
      // AND across field groups
      return Object.keys(groupedFilters).every((fieldName) => {
        const fieldFilters = groupedFilters[fieldName] as FilterConditionContesto[];
        // OR within field group
        return fieldFilters.some((filter) => {
          return this.evaluateContestoFilter(ref, fieldName, filter);
        });
      });
    });
  }

  private evaluateContestoFilter(ref: ReferenzeIstanta, fieldName: string, filter: FilterConditionContesto): boolean {
    // Spec referenze-webpliant, Filtri WebPliant: il valore si cerca in context_promo e in
    // context_tracciato senza distinguere maiuscole e minuscole, su entrambi i lati del confronto
    const filterValue = testoNormalizzato(filter.user_value);

    const dati = datiReferenza(ref);
    const promoValue = valoreDiContesto(dati?.context_promo, fieldName);
    const tracciatoValue = valoreDiContesto(dati?.context_tracciato, fieldName);
    const promoTesto = testoNormalizzato(promoValue);
    const tracciatoTesto = testoNormalizzato(tracciatoValue);

    switch (filter.operator) {
      case 'equals':
        return promoTesto === filterValue || tracciatoTesto === filterValue;
      case 'not_equals':
        return promoTesto !== filterValue && tracciatoTesto !== filterValue;
      // Maggiore e minore restano confronti numerici sul valore originale
      case 'greater_than': {
        const converted = this.convertFilterValue(String(filterValue));
        return (promoValue !== undefined && (promoValue as number) > converted) ||
          (tracciatoValue !== undefined && (tracciatoValue as number) > converted);
      }
      case 'less_than': {
        const converted = this.convertFilterValue(String(filterValue));
        return (promoValue !== undefined && (promoValue as number) < converted) ||
          (tracciatoValue !== undefined && (tracciatoValue as number) < converted);
      }
      default:
        log.warn(`Operatore contesto non supportato: ${filter.operator}`);
        return false;
    }
  }

  private applyPolicyFilters(
    referenze: ReferenzeIstanta[],
    item: PageLayoutItem,
    idArea: string | undefined,
    idCanale: string | undefined,
    idPV: string | undefined
  ): ReferenzeIstanta[] {
    if (!item?.policy || item.policy.locked === false) {
      return referenze;
    }

    const visualizzazione = item.policy.visualizzazione;
    if (!visualizzazione || visualizzazione.length === 0) {
      return referenze;
    }

    return referenze.filter((ref) => {
      return visualizzazione.every((condition: any) => {
        let passesInclusione = true;
        let passesEsclusione = true;

        if (condition.inclusione && condition.inclusione.length > 0) {
          passesInclusione = condition.inclusione.every((inclusione: any) => {
            return this.evaluatePolicyInclusione(ref, inclusione, idArea, idCanale, idPV);
          });
        }

        if (condition.esclusione && condition.esclusione.length > 0) {
          passesEsclusione = condition.esclusione.every((esclusione: any) => {
            return this.evaluatePolicyEsclusione(ref, esclusione, idArea, idCanale, idPV);
          });
        }

        return passesInclusione && passesEsclusione;
      });
    });
  }

  private evaluatePolicyInclusione(
    ref: ReferenzeIstanta,
    inclusione: any,
    idArea: string | undefined,
    idCanale: string | undefined,
    idPV: string | undefined
  ): boolean {
    switch (inclusione.tipo) {
      case FieldType.AREA:
        return idArea ? (ref as any).data_fields?.area === idArea : true;
      case FieldType.CANALE:
        return idCanale ? (ref as any).data_fields?.canale === idCanale : true;
      case FieldType.PUNTO_VENDITA:
        return idPV ? (ref as any).data_fields?.punto_vendita === idPV : true;
      default:
        return true;
    }
  }

  private evaluatePolicyEsclusione(
    ref: ReferenzeIstanta,
    esclusione: any,
    idArea: string | undefined,
    idCanale: string | undefined,
    idPV: string | undefined
  ): boolean {
    switch (esclusione.tipo) {
      case FieldType.AREA:
        return idArea ? (ref as any).data_fields?.area !== idArea : true;
      case FieldType.CANALE:
        return idCanale ? (ref as any).data_fields?.canale !== idCanale : true;
      case FieldType.PUNTO_VENDITA:
        return idPV ? (ref as any).data_fields?.punto_vendita !== idPV : true;
      default:
        return true;
    }
  }

  private evaluateSingleFilter(fieldValue: any, filter: FilterCondition): boolean {
    switch (filter.operator) {
      // Uguaglianza ed elenchi confrontano il testo (codici con zeri iniziali); maggiore e minore
      // restano numerici (spec referenze-webpliant, Filtri WebPliant)
      case 'equals':
        return stessoTesto(fieldValue, filter.value);

      case 'not_equals':
        return !stessoTesto(fieldValue, filter.value);

      case 'greater_than':
        return fieldValue > this.convertFilterValue(filter.value);

      case 'less_than':
        return fieldValue < this.convertFilterValue(filter.value);

      case 'contains':
        return typeof fieldValue === 'string' &&
          fieldValue.toLowerCase().includes(filter.value.toLowerCase());

      case 'not_contains':
        return typeof fieldValue !== 'string' ||
          !fieldValue.toLowerCase().includes(filter.value.toLowerCase());

      case 'in':
        return String(filter.value).split(',').some((v: string) => stessoTesto(fieldValue, v));

      case 'not_in':
        return !String(filter.value).split(',').some((v: string) => stessoTesto(fieldValue, v));

      default:
        log.warn(`Operatore non supportato: ${filter.operator}`);
        return false;
    }
  }

  private convertFilterValue(value: string): any {
    // Conversione boolean
    if (value.toLowerCase() === 'true') return true;
    if (value.toLowerCase() === 'false') return false;

    // Conversione numerica
    if (!isNaN(Number(value)) && value.trim() !== '') {
      return Number(value);
    }

    // Mantieni come stringa
    return value;
  }

  private convertBooleanString(value: any): any {
    if (typeof value === 'string') {
      const lowerValue = value.toLowerCase();
      if (lowerValue === 'true') return true;
      if (lowerValue === 'false') return false;
    }
    return value;
  }
}
