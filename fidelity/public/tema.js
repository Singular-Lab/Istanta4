/**
 * Tema prima che React parta: mette la classe "dark" su <html> quando serve, cosi' la pagina
 * non compare per un istante nel tema sbagliato. File a parte, non in linea: la CSP non ammette
 * script in linea.
 *
 * Stessa logica di src/themes/tema.ts (CHIAVE_TEMA, PERCORSI_SENZA_TEMA, PREFERENZA_TEMA_PREDEFINITA,
 * temaScuro):
 * src/themes/tema.test.ts esegue questo file e lo confronta.
 */
(function () {
  var PERCORSI_SENZA_TEMA = ["/webpliant", "/display", "/webliant/workspace/editor"];
  var percorso = window.location.pathname;
  var escluso = PERCORSI_SENZA_TEMA.some(function (p) {
    return percorso === p || percorso.indexOf(p + "/") === 0;
  });
  if (escluso) return;

  var preferenza = null;
  try {
    preferenza = window.localStorage.getItem("tema");
  } catch (e) {
    preferenza = null;
  }
  // Una preferenza mancante o non valida vale "chiaro" (PREFERENZA_TEMA_PREDEFINITA)
  var sistemaScuro = typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  if (preferenza === "scuro" || (preferenza === "sistema" && sistemaScuro)) {
    document.documentElement.classList.add("dark");
  }
})();
