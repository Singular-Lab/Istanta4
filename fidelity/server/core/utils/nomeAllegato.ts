/** Nome del file per Content-Disposition: niente separatori, virgolette o caratteri di controllo. */
export const nomeAllegato = (nome: string): string =>
  [...nome.replace(/[\\/"]/g, '_')].filter(carattere => carattere.charCodeAt(0) >= 32).join('').trim() || 'file.pdf';
