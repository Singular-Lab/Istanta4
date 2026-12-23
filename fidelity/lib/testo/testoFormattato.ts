/*
 * Testi scritti con la versione compatta dell'editor (direttive, motivi di rifiuto, note, ricette,
 * formati). Nello stesso campo convivono due forme: testo semplice, com'era prima e com'è ancora
 * quando non c'è formattazione, e HTML con grassetto, corsivo, elenchi e collegamenti.
 * Queste funzioni non usano il DOM: valgono anche sul server.
 */

/** Come comincia un HTML scritto con l'editor: "sconto < 10%" e simili restano testo semplice. */
const INIZIO_FORMATTATO = /^\s*<(p|ul|ol|h[1-6]|blockquote|table|hr)[\s/>]/i;

export const eFormattato = (testo?: string | null): boolean => !!testo && INIZIO_FORMATTATO.test(testo);

const ENTITA: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };
const decodifica = (testo: string): string => testo.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_tutto, nome: string) => ENTITA[nome]);

/** Il collegamento con l'indirizzo fra parentesi, se il testo non è già l'indirizzo. */
const conIndirizzo = (tutto: string, indirizzo: string, testo: string): string =>
  testo.replace(/<[^>]*>/g, '') === indirizzo ? tutto : `${tutto} (${indirizzo})`;

/**
 * Il testo senza formattazione e senza spazi ai lati: una riga per paragrafo e per voce di elenco.
 * Un testo già semplice resta com'è. Con `indirizzi` i collegamenti conservano il loro indirizzo.
 */
export function testoPiano(testo?: string | null, { indirizzi = false } = {}): string {
  if (!testo) return '';
  if (!eFormattato(testo)) return testo.trim();
  const html = indirizzi ? testo.replace(/<a\b[^>]*?\shref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, conIndirizzo) : testo;
  const piano = html
    // Un paragrafo vuoto e un elenco annidato non aggiungono una riga propria
    .replace(/<br\s*\/?>\s*(?=<\/(p|li)>)/gi, '')
    .replace(/<li\b[^>]*>\s*(?=<(ul|ol)\b)/gi, '')
    .replace(/<\/li>\s*(?=<\/(ul|ol)>\s*<\/li>)/gi, '')
    .replace(/<br\s*\/?>|<\/(p|li|h[1-6]|blockquote|tr)>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '- ')
    .replace(/<[^>]*>/g, '');
  return decodifica(piano).trim();
}

/** Il testo su una riga sola, per elenchi, suggerimenti e ricerche. */
export const testoInRiga = (testo?: string | null): string => testoPiano(testo).replace(/\s+/g, ' ');
