import { BadRequestError } from '../../../lib/errors';
import type { LoghiReferenza, OrigineStorico } from '../../../lib/types';
import type { SyncJsonPluginPayload, SyncJsonPluginRef } from '../agenzia_lib/types';

/** Un logo della referenza come lo salva Istanta: attivo, con l'immagine di Olimpo in guidId. */
export type LogoReferenza = LoghiReferenza & { attiva: true };

/**
 * I loghi e i bolli di un box del plugin (foto_extra) nella forma di quelli che Istanta assegna
 * alle referenze, letta da WebPliant, API esterne e insight (spec import-storico-volantino,
 * "Loghi e bolli delle referenze dello storico"). Si tengono solo quelli caricati su Olimpo, con
 * sigla e tipo: un logo non caricato ha guid_id vuoto e non si puo' mostrare. Mai un errore: un
 * logo scartato non ferma la sincronizzazione.
 */
export function loghiDelPlugin(fotoExtra: unknown): LogoReferenza[] {
  if (!Array.isArray(fotoExtra)) return [];
  return fotoExtra.flatMap((voce: unknown) => {
    if (voce === null || typeof voce !== 'object') return [];
    const { sigla, tipo, guid_id: guidIdPlugin, guidId: guidIdIstanta } = voce as Record<string, unknown>;
    const guidId = typeof guidIdPlugin === 'string' && guidIdPlugin.trim() !== '' ? guidIdPlugin : guidIdIstanta;
    if (typeof guidId !== 'string' || guidId.trim() === '') return [];
    if (typeof sigla !== 'string' || sigla.trim() === '') return [];
    if (typeof tipo !== 'number' || !Number.isFinite(tipo)) return [];
    return [{ tipo, sigla: sigla.trim(), guidId: guidId.trim(), attiva: true as const }];
  });
}

// ─── Box doppi ──────────────────────────────────────────────────────

/** I campi con il codice della referenza, coi nomi di DB1, FP e Istanta. */
const CAMPI_CODICE = ['Referenza.Codice', 'codice_referenza', 'codice'] as const;
/** I campi che dicono di che prodotto si tratta: codice, descrizione o prezzo. */
const CAMPI_PRODOTTO = [
  ...CAMPI_CODICE, 'descrizione_uno', 'descrizione1', 'Descrizioni.Descrizione1', 'prezzo', 'prezzo_offerta',
] as const;

const datiDi = (valore: unknown): Record<string, unknown> =>
  valore !== null && typeof valore === 'object' && !Array.isArray(valore) ? valore as Record<string, unknown> : {};

const conValore = (dati: Record<string, unknown>, campi: readonly string[]): boolean => campi.some((campo) => {
  const valore = dati[campo];
  return typeof valore === 'number' ? Number.isFinite(valore) : typeof valore === 'string' && valore.trim() !== '';
});

const conCodice = (ref: SyncJsonPluginRef): boolean => conValore(datiDi(ref.dataFields), CAMPI_CODICE);

/** Senza codice, descrizione e prezzo, ne' un elemento del gruppo col codice: il mastro della pagina non basta. */
const senzaDatiDelProdotto = (ref: SyncJsonPluginRef): boolean =>
  !conValore(datiDi(ref.dataFields), CAMPI_PRODOTTO)
  && !(Array.isArray(ref.groupElements) && ref.groupElements.some((elemento) => conValore(datiDi(elemento), CAMPI_CODICE)));

/** Il box di una referenza: codice box, pagina e posizione. Null senza codice box o senza pagina e posizione complete. */
function posizioneDelBox(ref: SyncJsonPluginRef): string | null {
  const codiceBox = String(ref.groupId ?? '').trim();
  const posizione = [ref.pag, ref.x, ref.y, ref.w, ref.h];
  if (codiceBox === '' || !posizione.every((valore) => typeof valore === 'number' && Number.isFinite(valore))) return null;
  return [codiceBox, ...posizione].join('|');
}

/**
 * Le referenze senza i box doppi (spec import-storico-volantino, "Box doppi nell'import dello
 * storico"): quando lo stesso box arriva due volte, nella stessa pagina e posizione, una volta
 * senza dati del prodotto e una volta col codice, resta solo quella col codice. Succede ai kit
 * dell'Elba: DB1 mette ogni box nella lista senza abbinamento e lo rimanda abbinato fra i fuori
 * listino, e il plugin li invia tutti e due. Una referenza senza dati e senza un doppione col
 * codice resta, e cosi' due referenze col codice nella stessa posizione.
 */
export function senzaBoxDoppi(refs: readonly SyncJsonPluginRef[]): { refs: SyncJsonPluginRef[]; scartate: number } {
  const boxConCodice = new Set(refs.filter(conCodice).map(posizioneDelBox).filter((posizione): posizione is string => posizione !== null));
  const tenute = refs.filter((ref) => {
    const posizione = posizioneDelBox(ref);
    return posizione === null || !boxConCodice.has(posizione) || !senzaDatiDelProdotto(ref);
  });
  return { refs: tenute, scartate: refs.length - tenute.length };
}

/**
 * Verifica che il report del plugin sia coerente con le referenze finali, sul payload come
 * arriva, poi toglie i box doppi: il report conta fra le referenze da listino solo quelle
 * salvate, e `scartate` dice quante ne sono state tolte.
 */
export function validaImportFinale(payload: SyncJsonPluginPayload): {
  refs: SyncJsonPluginRef[];
  report: Omit<OrigineStorico, 'importatoIl' | 'nomeFile'>;
  scartate: number;
} {
  const refs = payload.refs as SyncJsonPluginRef[];
  const report = payload.reportStorico as Omit<OrigineStorico, 'importatoIl' | 'nomeFile'>;
  const compilati = report.boxFuoriListino.filter((box) => !box.ignorato);
  const totaleCompilati = compilati.reduce((totale, box) => totale + box.referenze.length, 0);
  if (
    report.nonImpaginate.length > 0 && !report.lasciapassareNonImpaginate ||
    report.referenzeDaListino! + totaleCompilati !== refs.length ||
    report.totaleFuoriListino !== totaleCompilati ||
    report.fuoriListinoIgnorati !== report.boxFuoriListino.filter((box) => box.ignorato).length ||
    new Set(report.boxFuoriListino.map((box) => box.codiceBox)).size !== report.boxFuoriListino.length ||
    report.boxFuoriListino.some((box) => box.ignorato ? box.referenze.length !== 0 : box.referenze.length === 0) ||
    compilati.some((box) => refs.filter((ref) => String(ref.groupId) === box.codiceBox).length !== box.referenze.length)
  ) {
    throw new BadRequestError({ message: 'Il report del plugin non e coerente con le referenze finali' });
  }
  const { refs: tenute, scartate } = senzaBoxDoppi(refs);
  return {
    refs: tenute,
    // Le scartate non hanno dati del prodotto: non sono box fuori listino compilati, vengono dal listino
    report: scartate === 0 ? report : { ...report, referenzeDaListino: (report.referenzeDaListino ?? 0) - scartate },
    scartate,
  };
}
