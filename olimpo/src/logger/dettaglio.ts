/** Variabile che accende i log di dettaglio delle rotte più chiamate. */
export const VARIABILE_LOG_DETTAGLIO = 'OLIMPO_LOG_DETTAGLIO';

/**
 * Log di dettaglio delle richieste andate a buon fine (miniature, foto, pagine dei PDF):
 * escono solo con OLIMPO_LOG_DETTAGLIO=true. Sono decine di righe per pagina aperta in
 * Fidelity o in Istanta, e in Docker ogni riga su stdout è una scrittura sincrona.
 * Gli errori si scrivono sempre, con console.error.
 */
export function logDettaglio(...argomenti: unknown[]): void {
    if ((process.env[VARIABILE_LOG_DETTAGLIO] ?? '').trim().toLowerCase() === 'true') {
        console.log(...argomenti);
    }
}
