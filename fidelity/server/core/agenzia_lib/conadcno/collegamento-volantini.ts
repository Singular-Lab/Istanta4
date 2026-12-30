import { QueryTypes } from 'sequelize';
import { periodoConsultazioneDellaPromo, percorsoPromozioneVolantini, percorsoVolantini, STATI_PROMO_CONSULTABILI, type PeriodoConsultazione } from '../../../../lib/consultazione/periodi';
import { STATO_LAVORAZIONE_KIT_RUNTIME, TIPO_LAVORAZIONE } from '../../../../lib/enums';
import type { AmbitoGdo } from '../../accessi/contestoAccesso';
import { sequelize } from '../../db';
import { comeRicercaParziale, condizioniKit, SOSTITUZIONI_FISSE } from '../../repositories/MaterialiRepository';
import type { CodiciCollegamentoVolantini } from '../types';
import { codiceIniziativaConadCno } from './codice-iniziativa';

/**
 * Collegamento esterno di CONAD CNO verso i volantini (spec gestione-metodi-accesso):
 *
 *   /api/auth/conadcno/volantini?codicePromo=2701P&codiceCanale=superstore
 *
 * Valgono sia i codici di CONAD CNO sia quelli di Fidelity (P2701, SS); codiceArea e' facoltativo.
 * Qui solo la traduzione dei codici del cliente nella pagina da aprire; l'accesso con Microsoft
 * Entra ID e il ritorno sono in HubController. Si chiama a sessione aperta: legge soltanto le
 * promozioni con volantini pubblicati della GDO dell'utente.
 */

/** Una promozione con un canale e un'area di un suo volantino pubblicato. */
export interface RigaCollegamento {
  id_promo: string;
  nome_promo: string;
  stato_promo: string;
  validita_dal: Date | string | null;
  id_canale: string | null;
  codice_canale: string | null;
  id_area: string | null;
  codice_area: string | null;
}

export type LetturaCollegamento = (ambito: AmbitoGdo, codicePromo?: string) => Promise<RigaCollegamento[]>;

const chiave = (testo: string | null | undefined): string => (testo ?? '').trim().toLowerCase();

/**
 * Codice canale testuale di CONAD CNO (CODICE_CANALE della sua estrazione, mai quello numerico) e
 * codice del canale in Fidelity. Attenzione: "super" e' l'insegna Conad, non Superstore. ecommerce e
 * parafarmacia non hanno un canale in Fidelity, quindi non filtrano.
 */
const CANALI_CONAD_CNO: ReadonlyMap<string, string> = new Map([
  ['superstore', 'SS'],
  ['super', 'CN'],
  ['city', 'CY'],
  ['iper', 'SC'],
  ['petstore', 'PT'],
  ['benessity', 'BY'],
]);

/**
 * I codici del collegamento come li scrive Fidelity: CONAD CNO mette le cifre della promozione prima
 * delle lettere (2701P per P2701). Un codice gia' di Fidelity, o sconosciuto, resta com'e'.
 */
const codiciInFidelity = ({ codicePromo, codiceCanale, codiceArea }: CodiciCollegamentoVolantini): CodiciCollegamentoVolantini => ({
  codicePromo: codicePromo?.replace(/^(\d+)([a-z]+)$/i, '$2$1'),
  codiceCanale: CANALI_CONAD_CNO.get(chiave(codiceCanale)) ?? codiceCanale,
  codiceArea,
});

const leggiRighe: LetturaCollegamento = (ambito, codicePromo) => {
  const sostituzioni: Record<string, unknown> = {};
  const condizioni = condizioniKit({
    statiPromo: STATI_PROMO_CONSULTABILI,
    statiKit: [STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO],
    tipoLavorazione: TIPO_LAVORAZIONE.VOLANTINO,
    ambitoGdo: ambito,
  }, sostituzioni);
  if (codicePromo) {
    // Solo per leggere meno righe: se il codice e' proprio quello lo decide corrispondeAlCodice
    condizioni.push('p.nome_promo ILIKE :nomePromo');
    sostituzioni.nomePromo = comeRicercaParziale(codicePromo);
  }
  return sequelize.query<RigaCollegamento>(
    `SELECT DISTINCT
       p.id_promo, p.nome_promo, p.stato::text AS stato_promo, p.validita_dal,
       k.id_canale::text AS id_canale, c.codice_canali AS codice_canale,
       k.id_area::text AS id_area, a.codice_aree AS codice_area
     FROM runtime_kit k
     JOIN promo p ON p.id_promo = k.id_promo
     JOIN formati fo ON fo.id_formati = k.id_formato
     LEFT JOIN aree a ON a.id_aree = k.id_area
     LEFT JOIN canali c ON c.id_canali = k.id_canale
     WHERE ${condizioni.join(' AND ')}`,
    { replacements: { ...SOSTITUZIONI_FISSE, ...sostituzioni }, type: QueryTypes.SELECT }
  );
};

/** Il codice dell'iniziativa (P2620) o il nome intero della promozione (P2620_KIT_TOSCANA). */
const corrispondeAlCodice = (nomePromo: string, codicePromo: string): boolean =>
  [codiceIniziativaConadCno(nomePromo), nomePromo].some(valore => valore !== null && chiave(valore) === chiave(codicePromo));

const ORDINE_PERIODI: readonly PeriodoConsultazione[] = ['attivi', 'prossimi', 'storico'];

/** Prima la promozione in corso, poi la prossima che inizia, poi la piu' recente fra le concluse. */
function confrontaPromo(a: RigaCollegamento, b: RigaCollegamento): number {
  const periodo = (riga: RigaCollegamento) => ORDINE_PERIODI.indexOf(periodoConsultazioneDellaPromo(riga.stato_promo) ?? 'storico');
  const inizio = (riga: RigaCollegamento) => (riga.validita_dal ? new Date(riga.validita_dal).getTime() : 0);
  if (periodo(a) !== periodo(b)) return periodo(a) - periodo(b);
  const perInizio = ORDINE_PERIODI[periodo(a)] === 'prossimi' ? inizio(a) - inizio(b) : inizio(b) - inizio(a);
  return perInizio || a.id_promo.localeCompare(b.id_promo);
}

/** Gli id di canale e area dai loro codici; un codice che nessuna riga ha non filtra. */
function filtriDa(righe: readonly RigaCollegamento[], { codiceCanale, codiceArea }: CodiciCollegamentoVolantini) {
  return {
    idCanale: codiceCanale ? righe.find(riga => chiave(riga.codice_canale) === chiave(codiceCanale))?.id_canale ?? undefined : undefined,
    idArea: codiceArea ? righe.find(riga => chiave(riga.codice_area) === chiave(codiceArea))?.id_area ?? undefined : undefined,
  };
}

/** Il primo periodo, nell'ordine di ORDINE_PERIODI, che ha una delle righe; senza righe gli Attivi. */
const periodoDelleRighe = (righe: readonly RigaCollegamento[]): PeriodoConsultazione =>
  ORDINE_PERIODI.find(periodo => righe.some(riga => periodoConsultazioneDellaPromo(riga.stato_promo) === periodo)) ?? 'attivi';

/** La vista Volantini del periodo con i parametri indicati, come li legge (?cerca=&canale=&area=). */
function vistaVolantini(periodo: PeriodoConsultazione, parametri: Record<string, string | undefined> = {}): string {
  const query = new URLSearchParams();
  for (const [nome, valore] of Object.entries(parametri)) {
    if (valore) query.set(nome, valore);
  }
  const testo = query.toString();
  return `${percorsoVolantini(periodo)}${testo ? `?${testo}` : ''}`;
}

/**
 * La pagina di Fidelity, sempre interna, a cui portano i codici del collegamento. Chi compone il
 * collegamento non conosce il periodo della promozione: lo si ricava qui dai volantini pubblicati.
 */
export async function paginaCollegamentoVolantini(
  codiciRicevuti: CodiciCollegamentoVolantini,
  ambito: AmbitoGdo,
  leggi: LetturaCollegamento = leggiRighe
): Promise<string> {
  const codici = codiciInFidelity(codiciRicevuti);
  const { codicePromo, codiceCanale, codiceArea } = codici;
  if (!codicePromo) {
    if (!codiceCanale && !codiceArea) return vistaVolantini('attivi');
    const pubblicate = await leggi(ambito);
    const { idCanale, idArea } = filtriDa(pubblicate, codici);
    // Nessun codice riconosciuto: la vista non e' filtrata, quindi nessun periodo da cercare
    if (!idCanale && !idArea) return vistaVolantini('attivi');
    const conFiltri = pubblicate.filter(riga => (!idCanale || riga.id_canale === idCanale) && (!idArea || riga.id_area === idArea));
    return vistaVolantini(periodoDelleRighe(conFiltri), { canale: idCanale, area: idArea });
  }

  // Le promozioni con il codice nel nome: le trova anche la ricerca della vista
  const simili = await leggi(ambito, codicePromo);
  const righe = simili.filter(riga => corrispondeAlCodice(riga.nome_promo, codicePromo));
  if (righe.length === 0) return vistaVolantini(periodoDelleRighe(simili), { cerca: codicePromo });

  // Con piu' promozioni dello stesso codice valgono quelle che hanno un volantino del canale e dell'area chiesti
  const conVolantino = righe.filter(riga =>
    (!codiceCanale || chiave(riga.codice_canale) === chiave(codiceCanale))
    && (!codiceArea || chiave(riga.codice_area) === chiave(codiceArea)));
  const [scelta] = [...(conVolantino.length > 0 ? conVolantino : righe)].sort(confrontaPromo);
  return percorsoPromozioneVolantini(scelta.id_promo, filtriDa(righe.filter(riga => riga.id_promo === scelta.id_promo), codici));
}
