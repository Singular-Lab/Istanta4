/**
 * Conti del caricamento del PDF a parti (spec correzione-volantino, "Caricamento a parti del PDF del
 * volantino"), uguali nel browser e nel server. Funzioni pure.
 *
 * Un PDF a 600 dpi supera spesso i limiti di una richiesta sola (200 MB fra proxy e server): il file si
 * manda in parti da DIMENSIONE_PARTE, una richiesta per parte, e il server le ricompone su disco.
 */

/** 16 MiB: abbastanza piccola da ripartire in fretta dopo un errore, abbastanza grande da non fare mille richieste. */
export const DIMENSIONE_PARTE = 16 * 1024 * 1024;

/** Oltre questa dimensione il caricamento si rifiuta: nessun volantino ci arriva. */
export const DIMENSIONE_MASSIMA_PDF = 4 * 1024 * 1024 * 1024;

/** Un caricamento lasciato a metà si può riprendere per un giorno; poi le parti si cancellano. */
export const DURATA_CARICAMENTO_MS = 24 * 60 * 60 * 1000;

export const numeroParti = (dimensione: number, dimensioneParte: number = DIMENSIONE_PARTE): number =>
  dimensione > 0 && dimensioneParte > 0 ? Math.ceil(dimensione / dimensioneParte) : 0;

/** Byte della parte `indice` (da 0): tutte uguali, l'ultima con il resto. 0 fuori dal file. */
export function dimensioneDellaParte(indice: number, dimensione: number, dimensioneParte: number = DIMENSIONE_PARTE): number {
  const parti = numeroParti(dimensione, dimensioneParte);
  if (!Number.isInteger(indice) || indice < 0 || indice >= parti) return 0;
  return indice < parti - 1 ? dimensioneParte : dimensione - dimensioneParte * (parti - 1);
}

/** Primo e ultimo byte (escluso) della parte nel file. */
export const intervalloDellaParte = (indice: number, dimensione: number, dimensioneParte: number = DIMENSIONE_PARTE): { da: number; a: number } => {
  const da = indice * dimensioneParte;
  return { da, a: da + dimensioneDellaParte(indice, dimensione, dimensioneParte) };
};

/** Le parti ancora da mandare, in ordine. */
export function partiMancanti(parti: number, ricevute: readonly number[]): number[] {
  const arrivate = new Set(ricevute);
  const mancanti: number[] = [];
  for (let indice = 0; indice < parti; indice += 1) if (!arrivate.has(indice)) mancanti.push(indice);
  return mancanti;
}

/** Byte già arrivati al server. */
export function byteRicevuti(ricevute: readonly number[], dimensione: number, dimensioneParte: number = DIMENSIONE_PARTE): number {
  return [...new Set(ricevute)].reduce((totale, indice) => totale + dimensioneDellaParte(indice, dimensione, dimensioneParte), 0);
}

/** Lo stesso file scelto di nuovo: nome, dimensione e ultima modifica uguali. */
export const stessoFile = (
  caricamento: { nomeFile: string; dimensione: number; ultimaModifica: number },
  file: { nomeFile: string; dimensione: number; ultimaModifica: number }
): boolean =>
  caricamento.nomeFile === file.nomeFile && caricamento.dimensione === file.dimensione && caricamento.ultimaModifica === file.ultimaModifica;

/** Il nome del file accettato: un PDF, senza percorso. */
export function nomeFileValido(nome: unknown): string | null {
  if (typeof nome !== 'string') return null;
  const base = nome.split(/[\\/]/).pop()?.trim() ?? '';
  if (base === '' || base.length > 255) return null;
  return /\.pdf$/i.test(base) ? base : null;
}

/**
 * Velocità media degli ultimi campioni (byte al secondo), da coppie { il: ms, byte: totale fino a lì }.
 * Null finché non bastano due campioni distanti almeno mezzo secondo.
 */
export function velocita(campioni: ReadonlyArray<{ il: number; byte: number }>): number | null {
  if (campioni.length < 2) return null;
  const primo = campioni[0];
  const ultimo = campioni[campioni.length - 1];
  const secondi = (ultimo.il - primo.il) / 1000;
  if (secondi < 0.5) return null;
  const byte = ultimo.byte - primo.byte;
  return byte > 0 ? byte / secondi : null;
}

/** Secondi che mancano alla velocità data; null senza una velocità. */
export const secondiRestanti = (byteRestanti: number, byteAlSecondo: number | null): number | null =>
  byteAlSecondo && byteAlSecondo > 0 ? Math.max(0, Math.round(byteRestanti / byteAlSecondo)) : null;

/** "1 h 05 min", "4 min 12 s", "35 s". */
export function durataLeggibile(secondi: number): string {
  const s = Math.max(0, Math.round(secondi));
  const ore = Math.floor(s / 3600);
  const minuti = Math.floor((s % 3600) / 60);
  const resto = s % 60;
  if (ore > 0) return `${ore} h ${String(minuti).padStart(2, '0')} min`;
  if (minuti > 0) return `${minuti} min ${String(resto).padStart(2, '0')} s`;
  return `${resto} s`;
}

/** "512 KB", "16,0 MB", "1,25 GB" (base 1024, virgola decimale). */
export function dimensioneLeggibile(byte: number): string {
  const unita = ['B', 'KB', 'MB', 'GB'];
  let valore = Math.max(0, byte);
  let indice = 0;
  while (valore >= 1024 && indice < unita.length - 1) {
    valore /= 1024;
    indice += 1;
  }
  const cifre = indice <= 1 ? 0 : valore >= 100 ? 0 : valore >= 10 ? 1 : 2;
  return `${valore.toFixed(cifre).replace('.', ',')} ${unita[indice]}`;
}
