/** Contrasto minimo (WCAG AA) fra testo e fondo, e per i prezzi, che si scrivono sempre grandi. */
export const CONTRASTO_TESTO = 4.5;
export const CONTRASTO_PREZZO = 3;

const luminanza = (colore: string): number => {
  const [r, g, b] = [1, 3, 5].map(inizio => {
    const canale = parseInt(colore.slice(inizio, inizio + 2), 16) / 255;
    return canale <= 0.03928 ? canale / 12.92 : ((canale + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Il rapporto di contrasto WCAG fra due colori #rrggbb, da 1 a 21. */
export const contrasto = (a: string, b: string): number => {
  const [la, lb] = [luminanza(a), luminanza(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

export const BIANCO = '#ffffff';
/** Meno duro del nero su una tinta accesa. */
export const QUASI_NERO = '#16181d';

/** Il colore spostato verso un altro: 0 resta com'è, 1 è l'altro. */
export const verso = (colore: string, meta: string, quanto: number): string => {
  const canale = (inizio: number): string => {
    const [da, a] = [colore, meta].map(voce => parseInt(voce.slice(inizio, inizio + 2), 16));
    return (256 + Math.round(da + (a - da) * quanto)).toString(16).slice(1);
  };
  return `#${canale(1)}${canale(3)}${canale(5)}`;
};

/** Il primo passo verso `meta` che si legge con `altro`. */
export const finoALeggersi = (colore: string, meta: string, altro: string): string => {
  let leggibile = colore;
  for (let passo = 1; contrasto(leggibile, altro) < CONTRASTO_TESTO && passo <= 25; passo += 1) leggibile = verso(colore, meta, passo / 25);
  return leggibile;
};

/** Bianco o quasi nero: quello che si legge meglio sulla tinta. */
export const testoSu = (tinta: string): string =>
  (contrasto(BIANCO, tinta) >= contrasto(QUASI_NERO, tinta) ? BIANCO : QUASI_NERO);

/** La tinta, schiarita o scurita solo quanto basta a leggerci sopra `testo` (BIANCO o QUASI_NERO). */
export const fondoLeggibile = (tinta: string, testo: string = testoSu(tinta)): string =>
  finoALeggersi(tinta, testo === BIANCO ? '#000000' : BIANCO, testo);

/** La tinta, scurita solo quanto basta a leggerla sul bianco. */
export const accentoSulBianco = (tinta: string): string => finoALeggersi(tinta, '#000000', BIANCO);
