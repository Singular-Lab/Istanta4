import { valoreJson, type FunzioneCalcolata } from "./types";

/**
 * La spiegazione di una funzione dei campi calcolati, per il costruttore e per il riferimento delle API:
 * cosa calcola, che cosa esce, quando vale null e un esempio. L'esempio arriva dal server, che lo
 * verifica nei test con lo stesso calcolo delle chiamate.
 */

/** Il valore di un campo della riga d'esempio, anche annidato (promozione.valida_dal). */
const valoreNellaRiga = (riga: Record<string, unknown>, percorso: string): unknown =>
  percorso.split(".").reduce<unknown>((v, s) => (v && typeof v === "object" ? (v as Record<string, unknown>)[s] : undefined), riga);

/** L'esempio della funzione in una riga: "prezzo = 1.5, prezzo_barrato = 2 → 25". */
export function EsempioFunzione({ funzione }: { funzione: FunzioneCalcolata }) {
  const { riga, argomenti, risultato } = funzione.esempio;
  return (
    <span>
      Esempio:{" "}
      {argomenti.map((a, i) => (
        <span key={i}>
          {i > 0 && ", "}
          {"campo" in a ? (
            <>
              <code className="font-mono">{a.campo}</code> = <code className="font-mono">{valoreJson(valoreNellaRiga(riga, a.campo))}</code>
            </>
          ) : (
            <code className="font-mono">{valoreJson(a.valore)}</code>
          )}
        </span>
      ))}{" "}
      dà <code className="font-mono">{valoreJson(risultato)}</code>
    </span>
  );
}

/** Cosa calcola la funzione, che cosa esce, quando vale null, e un esempio vero. */
export function SpiegazioneFunzione({ funzione }: { funzione: FunzioneCalcolata }) {
  return (
    <div className="space-y-1 rounded-control bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-darkmode-700 dark:text-slate-300">
      <p>{funzione.descrizione}</p>
      <p>
        {funzione.risultato} Vale <code className="font-mono">null</code> se {funzione.nullo}.
      </p>
      <p>
        <EsempioFunzione funzione={funzione} />
      </p>
    </div>
  );
}
