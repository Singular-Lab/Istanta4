import type { ConfrontaContenuti, OffertaPubblica } from './tipi';

const oggetto = (valore: unknown): valore is Record<string, unknown> => valore !== null && typeof valore === 'object';

/** Stesso valore, qualunque sia l'ordine dei campi: il contenuto riletto da jsonb li ha in un ordine diverso. */
const uguali = (a: unknown, b: unknown): boolean => {
  if (!oggetto(a) || !oggetto(b)) return a === b;
  const campi = Object.keys(a);
  return Array.isArray(a) === Array.isArray(b)
    && campi.length === Object.keys(b).length
    && campi.every(campo => uguali(a[campo], b[campo]));
};

const perId = (offerte: readonly OffertaPubblica[]): Map<string, OffertaPubblica> =>
  new Map(offerte.map((offerta): [string, OffertaPubblica] => [offerta.id, offerta]));

/** Cosa cambia sul sito passando da un contenuto all'altro; `prima` null: tutto è nuovo. */
export const confrontaContenuti: ConfrontaContenuti = (prima, dopo) => {
  const diPrima = perId(prima?.offerte ?? []);
  const diDopo = perId(dopo.offerte);
  const cambiate = dopo.offerte.map(nuova => {
    const vecchia = diPrima.get(nuova.id);
    if (!vecchia) return null;
    const campi = (Object.keys(nuova) as Array<keyof OffertaPubblica>).filter(campo => !uguali(vecchia[campo], nuova[campo]));
    return campi.length > 0 ? { prima: vecchia, dopo: nuova, campi } : null;
  });
  return {
    paginePrima: prima ? prima.proporzioni.length : null,
    pagineDopo: dopo.proporzioni.length,
    pdfCambiato: prima !== null && prima.improntaPdf !== dopo.improntaPdf,
    aggiunte: dopo.offerte.filter(offerta => !diPrima.has(offerta.id)),
    tolte: (prima?.offerte ?? []).filter(offerta => !diDopo.has(offerta.id)),
    cambiate: cambiate.filter((voce): voce is NonNullable<typeof voce> => voce !== null),
  };
};
