const CON_PROTOCOLLO = /^(https?:\/\/|mailto:|tel:)\S+$/i;
const EMAIL = /^[^\s@:/]+@[^\s@:/]+\.[^\s@:/]{2,}$/;
const SITO = /^(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#]\S*)?$/i;
/** Pagina dello stesso sito, per esempio /webpliant/volantino. */
const PERCORSO = /^\/(?!\/)\S*$/;

/**
 * Indirizzo di un collegamento pronto da salvare: aggiunge https:// a un sito e mailto: a un'email.
 * Restituisce null se l'indirizzo non è una pagina web, un'email o un telefono.
 */
export function normalizzaIndirizzo(testo: string): string | null {
  const indirizzo = testo.trim();
  if (EMAIL.test(indirizzo)) return `mailto:${indirizzo}`;
  if (SITO.test(indirizzo)) return `https://${indirizzo}`;
  if (PERCORSO.test(indirizzo)) return indirizzo;
  if (!CON_PROTOCOLLO.test(indirizzo)) return null;
  return URL.canParse(indirizzo) ? indirizzo : null;
}

/** Vero per un indirizzo già completo: vale per gli indirizzi incollati sopra un testo selezionato. */
export const indirizzoCompleto = (testo: string): boolean => normalizzaIndirizzo(testo) === testo;
