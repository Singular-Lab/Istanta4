import { hydrateRoot } from "react-dom/client";
import { ID_DATI_SITO, ID_RADICE_SITO, type DatiPagina } from "../../lib/sitoWeb/tipi";
import { PaginaSito } from "./PaginaSito";
import "./sito.css";

/**
 * Avvio del sito delle offerte nel browser. L'HTML lo scrive il server: dentro ID_RADICE_SITO la pagina
 * resa con gli stessi dati, e i dati in ID_DATI_SITO. Se uno dei due manca questo file non fa niente,
 * anche se il bundler lo caricasse dall'anteprima dell'app.
 */

/** Il ricaricamento gia' fatto in questa sessione del browser. */
const CHIAVE_RICARICATO = "sito-offerte-ricaricato";

const radice = document.getElementById(ID_RADICE_SITO);
const testoDati = document.getElementById(ID_DATI_SITO)?.textContent;

if (radice && testoDati) {
  // Dopo un rilascio i file con il vecchio nome non ci sono piu': si ricarica la pagina, una volta sola
  // perche' un file che manca davvero non la ricarichi all'infinito
  window.addEventListener("vite:preloadError", () => {
    try {
      if (sessionStorage.getItem(CHIAVE_RICARICATO)) return;
      sessionStorage.setItem(CHIAVE_RICARICATO, "1");
    } catch {
      // Senza memoria non si saprebbe di aver gia' ricaricato: resta l'avviso al posto dello sfogliabile
      return;
    }
    window.location.reload();
  });

  const dati: DatiPagina = JSON.parse(testoDati);
  hydrateRoot(radice, <PaginaSito dati={dati} />);
}
