import { percorsoParteCaricamento, type StatoCaricamentoPdf } from "../../../lib/correzioneVolantino/tipi";
import { ID_CLIENT } from "../../../lib/identificativiRichiesta";
import { ServerCall } from "../../../lib/server_call";
import { erroreInterruzione, type InviaParte } from "./caricamentoAParti";

/**
 * Manda una parte del PDF al server con XMLHttpRequest: fetch non dice quanti byte sono partiti,
 * l'upload di XMLHttpRequest sì. Stesse intestazioni di sicurezza di ServerCall (token CSRF, cookie
 * di sessione, X-Requested-With); un token CSRF scaduto durante un caricamento lungo si rinnova e la
 * parte si rimanda una volta.
 */

type ErroreParte = Error & { httpStatus?: number; csrf?: boolean };

const leggiJson = (testo: string): unknown => {
  if (!testo) return null;
  try {
    return JSON.parse(testo);
  } catch {
    return null;
  }
};

const messaggioDelServer = (corpo: unknown): string | null => {
  const messaggio = (corpo as { message?: unknown; error?: unknown } | null)?.message ?? (corpo as { error?: unknown } | null)?.error;
  return typeof messaggio === "string" && messaggio.trim() ? messaggio : null;
};

const erroreCsrf = (stato: number, corpo: unknown): boolean => {
  if (stato !== 403) return false;
  const codice = (corpo as { code?: unknown } | null)?.code;
  return (typeof codice === "string" && codice.toUpperCase().startsWith("CSRF")) || /csrf/i.test(messaggioDelServer(corpo) ?? "");
};

function invia(
  token: string | null,
  id: string,
  indice: number,
  parte: Blob,
  onProgresso: (byte: number) => void,
  segnale: AbortSignal
): Promise<StatoCaricamentoPdf | null> {
  return new Promise((risolvi, rifiuta) => {
    if (segnale.aborted) {
      rifiuta(erroreInterruzione());
      return;
    }
    const richiesta = new XMLHttpRequest();
    const interrompi = () => richiesta.abort();
    const chiudi = () => segnale.removeEventListener("abort", interrompi);

    richiesta.open("POST", `${ServerCall.getUrl()}${percorsoParteCaricamento(id, indice)}`);
    richiesta.withCredentials = true;
    richiesta.setRequestHeader("Content-Type", "application/octet-stream");
    richiesta.setRequestHeader("Accept", "application/json");
    richiesta.setRequestHeader("X-Requested-With", "XMLHttpRequest");
    // La scheda che scrive, come nelle altre richieste di scrittura (avvisi in tempo reale)
    richiesta.setRequestHeader("X-Client-Id", ID_CLIENT);
    if (token) richiesta.setRequestHeader("x-csrf-token", token);

    richiesta.upload.onprogress = evento => onProgresso(evento.loaded);
    richiesta.onload = () => {
      chiudi();
      const corpo = leggiJson(richiesta.responseText);
      if (richiesta.status >= 200 && richiesta.status < 300) {
        risolvi(corpo && typeof corpo === "object" ? (corpo as StatoCaricamentoPdf) : null);
        return;
      }
      const errore: ErroreParte = new Error(messaggioDelServer(corpo) ?? `Parte non accettata dal server (${richiesta.status})`);
      errore.httpStatus = richiesta.status;
      errore.csrf = erroreCsrf(richiesta.status, corpo);
      rifiuta(errore);
    };
    richiesta.onerror = () => {
      chiudi();
      rifiuta(new Error("Connessione interrotta durante l'invio"));
    };
    richiesta.ontimeout = () => {
      chiudi();
      rifiuta(new Error("Il server non ha risposto in tempo"));
    };
    richiesta.onabort = () => {
      chiudi();
      rifiuta(erroreInterruzione());
    };
    segnale.addEventListener("abort", interrompi, { once: true });
    richiesta.send(parte);
  });
}

export const inviaParteXhr: InviaParte = async (id, indice, parte, onProgresso, segnale) => {
  const token = (await ServerCall.ensureCSRFToken()) ?? ServerCall.getCSRFToken();
  try {
    return await invia(token, id, indice, parte, onProgresso, segnale);
  } catch (errore) {
    if (!(errore as ErroreParte).csrf) throw errore;
    const nuovo = await ServerCall.ensureCSRFToken(true);
    onProgresso(0);
    return invia(nuovo, id, indice, parte, onProgresso, segnale);
  }
};
