import { isGiornoIso } from '../consultazione/calendarioPromo';
import { isPercorsoIndirizzo, isUuid, LUNGHEZZA_MASSIMA_SEGMENTO, NOMI_RISERVATI } from './percorsi';
import { FASCE_SITO, FONT_SITO, FORME_SCHEDA, TIPI_RITOCCO, type StileSito } from './tipi';
import { CONTRASTO_PREZZO, CONTRASTO_TESTO, contrasto } from './veste/contrasto';

/**
 * Validatori dei corpi delle API del sito web (percorsi.ts): dicono perché il corpo non va bene, o null.
 * Quelli della regia stanno in regia/validatori.ts.
 * Li usano il server prima di salvare e le pagine per spiegare il problema accanto al campo. Un corpo
 * accettato ha la forma del suo tipo; i campi in più non si salvano.
 */

export const LUNGHEZZE_MASSIME = {
  titolo: 80,
  nomeSito: 80,
  nota: 120,
  motivo: 500,
  referente: 200,
  ragioneSociale: 300,
  noteLegali: 5000,
  privacy: 50_000,
  motto: 80,
} as const;

/** Kit in una sola richiesta di aggiornamento, e modifiche in una sola richiesta di ritocchi. */
export const ELEMENTI_MASSIMI = 500;

export type Campi = Record<string, unknown>;

export const campi = (valore: unknown): Campi | null =>
  valore !== null && typeof valore === 'object' && !Array.isArray(valore) ? (valore as Campi) : null;

export const uno = (elenco: readonly string[], valore: unknown): boolean => typeof valore === 'string' && elenco.indexOf(valore) !== -1;

export const assente = (valore: unknown): boolean => valore === null || valore === undefined;

export const interoFra = (valore: unknown, minimo: number, massimo: number): boolean =>
  typeof valore === 'number' && Number.isInteger(valore) && valore >= minimo && valore <= massimo;

/** Un testo che può essere vuoto, entro la lunghezza massima. */
export const problemaTesto = (valore: unknown, nome: string, massimo: number): string | null => {
  if (typeof valore !== 'string') return `${nome}: scrivi un testo.`;
  return valore.length > massimo ? `${nome}: al massimo ${massimo} caratteri.` : null;
};

export const vuoto = (valore: unknown): boolean => typeof valore !== 'string' || valore.trim() === '';

export const primoProblema = (elenco: readonly unknown[], problema: (voce: unknown) => string | null): string | null => {
  for (const voce of elenco) {
    const trovato = problema(voce);
    if (trovato) return trovato;
  }
  return null;
};

/** La versione letta insieme ai dati: serve a non sovrascrivere le modifiche di un altro. */
export const problemaVersione = (corpo: unknown): string | null =>
  interoFra(campi(corpo)?.versione, 0, Number.MAX_SAFE_INTEGER) ? null : 'Manca la versione dei dati: ricarica la pagina.';

// ─── Stile ──────────────────────────────────────────────────────────

const COLORE = /^#[0-9a-f]{6}$/i;
export const isColore = (valore: unknown): valore is string => typeof valore === 'string' && COLORE.test(valore);

export const isImmagine = (valore: unknown): boolean => {
  const immagine = campi(valore);
  return isUuid(immagine?.id) && isUuid(immagine?.guid);
};

/** Lo stile senza il logo: vale anche per quello dichiarato dalla libreria agenzia. */
export function problemaStile(valore: unknown): string | null {
  const stile = campi(valore) as Partial<Record<keyof StileSito, unknown>> | null;
  if (!stile) return 'Lo stile non è valido.';
  const { marchio, testoMarchio, prezzo, accento } = stile;
  if (![marchio, testoMarchio, prezzo, accento].every(isColore)) {
    return 'Scrivi ogni colore come #rrggbb.';
  }
  if (contrasto(testoMarchio as string, marchio as string) < CONTRASTO_TESTO) {
    return 'Il testo non si legge bene sul colore del marchio: scegli due colori più distanti.';
  }
  if (contrasto(prezzo as string, '#ffffff') < CONTRASTO_PREZZO) {
    return 'Il colore dei prezzi non si legge bene sul bianco: scegline uno più scuro.';
  }
  if (!uno(FONT_SITO, stile.fontTitoli) || !uno(FONT_SITO, stile.fontTesto)) return `Scegli i font fra ${FONT_SITO.join(', ')}.`;
  if (!uno(FORME_SCHEDA, stile.scheda)) return 'Scegli la forma della scheda.';
  return uno(FASCE_SITO, stile.fascia) ? problemaTesto(stile.motto, 'Motto', LUNGHEZZE_MASSIME.motto) : 'Scegli la fascia della testata.';
}

/** Corpo di apiSito.stile. */
export function problemaStileDaSalvare(corpo: unknown): string | null {
  const stile = campi(campi(corpo)?.stile);
  return problemaVersione(corpo)
    ?? problemaStile(stile)
    ?? (assente(stile?.logo) || isImmagine(stile?.logo) ? null : 'Carica di nuovo il logo.')
    ?? (assente(stile?.firma) || isImmagine(stile?.firma) ? null : 'Carica di nuovo la firma.');
}

// ─── Impostazioni ───────────────────────────────────────────────────

/** L'indirizzo pubblico del sito: https, un dominio, nessun percorso (una barra finale non conta). */
export function problemaUrlPubblico(valore: unknown): string | null {
  const problema = "L'indirizzo pubblico comincia con https:// e finisce con il dominio, senza altro dopo: per esempio https://offerte.esempio.it";
  if (typeof valore !== 'string') return problema;
  try {
    const url = new URL(valore);
    const soloDominio = url.protocol === 'https:' && url.hostname.indexOf('.') > 0 && url.href === `${url.origin}/`;
    return soloDominio ? null : problema;
  } catch {
    return problema;
  }
}

/** Corpo di apiSito.impostazioni. La data chiede referente, ragione sociale, privacy e indirizzo pubblico. */
export function problemaImpostazioni(corpo: unknown): string | null {
  const problema = problemaVersione(corpo);
  if (problema) return problema;
  const { referente, dataAvvio, urlPubblico, legale } = corpo as Campi;
  const testi = campi(legale);
  if (!testi) return 'I dati legali non sono validi.';
  const nonValido = (assente(referente) ? null : problemaTesto(referente, 'Referente', LUNGHEZZE_MASSIME.referente))
    ?? problemaTesto(testi.ragioneSociale, 'Ragione sociale', LUNGHEZZE_MASSIME.ragioneSociale)
    ?? problemaTesto(testi.privacy, 'Informativa privacy', LUNGHEZZE_MASSIME.privacy)
    ?? problemaTesto(testi.note, 'Note legali', LUNGHEZZE_MASSIME.noteLegali)
    ?? (assente(urlPubblico) ? null : problemaUrlPubblico(urlPubblico));
  if (nonValido || assente(dataAvvio)) return nonValido;

  if (!isGiornoIso(dataAvvio)) return 'La data di avvio non è una data valida (AAAA-MM-GG).';
  const mancanti = [
    vuoto(referente) && 'il referente',
    vuoto(testi.ragioneSociale) && 'la ragione sociale',
    vuoto(testi.privacy) && "l'informativa privacy",
    vuoto(urlPubblico) && "l'indirizzo pubblico",
  ].filter(Boolean);
  return mancanti.length > 0 ? `Per impostare la data di avvio manca: ${mancanti.join(', ')}.` : null;
}

/** Corpo di apiSito.indirizzo. */
export function problemaPercorso(corpo: unknown): string | null {
  const percorso = campi(corpo)?.percorso;
  if (!isPercorsoIndirizzo(percorso)) {
    return `Scrivi l'indirizzo come insegna/area, con lettere minuscole senza accenti, numeri e trattini. L'insegna non può essere ${  NOMI_RISERVATI.join(', ')  }.`;
  }
  return percorso.split('/').some(parte => parte.length > LUNGHEZZA_MASSIMA_SEGMENTO)
    ? `Insegna e area possono avere al massimo ${LUNGHEZZA_MASSIMA_SEGMENTO} caratteri.`
    : null;
}

// ─── Volantini e ritocchi ───────────────────────────────────────────

const problemaImpronta = (corpo: Campi | null): string | null => (vuoto(corpo?.impronta) ? 'Apri il confronto prima di aggiornare il sito.' : null);

/** Corpo di apiEdizioni.aggiorna. */
export const problemaAggiornamento = (corpo: unknown): string | null => problemaImpronta(campi(corpo));

/** Corpo di apiEdizioni.aggiornaKit. */
export function problemaAggiornamentoKit(corpo: unknown): string | null {
  const kit = campi(corpo)?.kit;
  if (!Array.isArray(kit) || kit.length === 0) return 'Scegli almeno un volantino.';
  if (kit.length > ELEMENTI_MASSIMI) return `Scegli al massimo ${ELEMENTI_MASSIMI} volantini alla volta.`;
  return primoProblema(kit, voce => (isUuid(campi(voce)?.idKit) ? problemaImpronta(campi(voce)) : 'Un volantino scelto non è valido.'));
}

/** Corpo di apiSito.volantino. */
export function problemaModificaVolantino(corpo: unknown): string | null {
  const { ritirato, motivo, nomeSito, inEvidenza } = campi(corpo) ?? {};
  if ([ritirato, nomeSito, inEvidenza].every(valore => valore === undefined)) return 'Indica cosa cambiare del volantino.';
  if ([ritirato, inEvidenza].some(valore => valore !== undefined && typeof valore !== 'boolean')) return 'La modifica del volantino non è valida.';
  if (!assente(motivo) && ritirato !== true) return 'Il motivo si scrive solo quando si toglie il volantino dal sito.';
  return (assente(motivo) ? null : problemaTesto(motivo, 'Motivo', LUNGHEZZE_MASSIME.motivo))
    ?? (assente(nomeSito) ? null : problemaTesto(nomeSito, 'Nome sul sito', LUNGHEZZE_MASSIME.nomeSito));
}

const POSIZIONE = /^[1-9]\d{0,2}$/;
/** Un ritocco non scrive mai prezzi o sconti: sul sito c'è solo quello stampato. */
const PREZZO_O_SCONTO = /[€%]|\beuro\b/i;

const problemaChiaveRitocco = (ritocco: Campi | null): string | null =>
  ritocco && !vuoto(ritocco.chiave) && uno(TIPI_RITOCCO, ritocco.tipo) ? null : 'Un ritocco non è valido: ricarica la pagina.';

const problemaRitocco = (voce: unknown): string | null => {
  const ritocco = campi(voce);
  const problema = problemaChiaveRitocco(ritocco);
  if (problema) return problema;
  const valore = ritocco?.valore;
  switch (ritocco?.tipo) {
    case 'evidenza':
      return typeof valore === 'string' && POSIZIONE.test(valore) ? null : 'La posizione in evidenza è un numero da 1 a 999.';
    case 'nota':
      if (typeof valore !== 'string' || valore.trim() === '') return 'Scrivi la nota.';
      if (PREZZO_O_SCONTO.test(valore)) return 'La nota non può contenere prezzi o sconti: sul sito valgono quelli stampati.';
      return problemaTesto(valore, 'Nota', LUNGHEZZE_MASSIME.nota);
    default:
      return valore === null ? null : 'Un prodotto nascosto non ha un valore.';
  }
};

/** Corpo di apiSito.ritocchi con PUT. */
export function problemaRitocchi(corpo: unknown): string | null {
  const { salva, togli } = campi(corpo) ?? {};
  if (!Array.isArray(salva) || !Array.isArray(togli) || salva.length + togli.length === 0) return 'Indica i ritocchi da salvare o da togliere.';
  if (salva.length + togli.length > ELEMENTI_MASSIMI) return `Salva al massimo ${ELEMENTI_MASSIMI} ritocchi alla volta.`;
  return primoProblema(salva, problemaRitocco) ?? primoProblema(togli, voce => problemaChiaveRitocco(campi(voce)));
}
