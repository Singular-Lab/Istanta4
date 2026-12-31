/** I dati di una pagina generata dal server, come testo da mettere in un <script>: niente che lo possa chiudere. */
export function serializzaDatiSsr(dati: unknown): string {
  return JSON.stringify(dati).replace(/[<>&\u2028\u2029]/g, carattere =>
    `\\u${carattere.charCodeAt(0).toString(16).padStart(4, '0')}`);
}
