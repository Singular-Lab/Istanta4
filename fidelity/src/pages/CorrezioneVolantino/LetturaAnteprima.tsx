import IconButton from "@/components/Base/IconButton";
import Spinner from "@/components/Base/Spinner";
import { formatNumero, VALORE_ASSENTE } from "@/utils/format";
import { twMerge } from "@/utils/twMerge";
import { useId } from "react";
import { CAMPI_LETTURA, type CampoLettura, type LetturaBox, type ValoreLetto } from "../../../lib/correzioneVolantino/tipi";
import type { VoceCompilata } from "./bozzaCampi";
import { schedaDelleFonti, testoFonti } from "./fontiLeggibili";

export const ETICHETTA_LETTURA: Readonly<Record<CampoLettura, string>> = {
  nome: "Nome",
  marca: "Marca",
  formato: "Formato",
  codice: "Codice",
  ean: "EAN",
  prezzo: "Prezzo",
  barrato: "Prezzo barrato",
  sconto: "Sconto",
  prezzoCalcolato: "Prezzo calcolato",
  meccanica: "Meccanica",
  sottocosto: "Sottocosto",
};

/** I valori numerici da leggere come importi o percentuali; codice ed EAN restano come sono scritti. */
const NUMERICI = new Set<CampoLettura>(["prezzo", "barrato", "sconto", "prezzoCalcolato"]);

function testoLetto(campo: CampoLettura, valore: ValoreLetto["valore"]): string {
  if (valore === null || valore === "") return VALORE_ASSENTE;
  if (typeof valore === "boolean") return valore ? "Sì" : "No";
  if (typeof valore === "number") return NUMERICI.has(campo) ? formatNumero(valore) : String(valore);
  return valore;
}

interface LetturaAnteprimaProps {
  lettura: LetturaBox | undefined;
  /** L'anteprima con le ultime modifiche sta arrivando. */
  inAggiornamento: boolean;
  errore: string | null;
  /** I testi impaginati della riga, per dare un nome alle fonti che vengono da lì. */
  voci: readonly VoceCompilata[];
  /** Il valore i cui campi sono mostrati nell'editor, se c'è. */
  filtro: CampoLettura | null;
  /** Mostra nell'editor solo i campi da cui viene il valore; con il valore già scelto toglie il filtro. */
  onFiltra: (campo: CampoLettura, fonti: readonly string[]) => void;
  /** Le fonti del valore sotto il puntatore o col fuoco, da evidenziare nell'editor; null quando si esce. */
  onFonti: (fonti: readonly string[] | null) => void;
}

const RIGA = "grid grid-cols-[7.5rem_minmax(0,1fr)_auto] items-start gap-x-3 rounded-control px-2 py-1.5";

/**
 * Come Fidelity legge il box con le modifiche in corso, gli stessi valori di insight e consultazione.
 * Sta in cima al pannello: è quello che chi consulta il volantino vede. Ogni valore dice da quali
 * campi viene; passandoci sopra quei campi si evidenziano, e "Mostra i campi" li porta in vista
 * nell'editor, filtrati.
 */
export function LetturaAnteprima({ lettura, inAggiornamento, errore, voci, filtro, onFiltra, onFonti }: LetturaAnteprimaProps) {
  const idTitolo = useId();
  return (
    <section aria-labelledby={idTitolo} className="flex flex-col gap-2">
      <div className="flex min-h-6 items-center justify-between gap-2">
        <h3 id={idTitolo} className="text-sm font-medium text-slate-700 dark:text-slate-200">
          Come la legge Fidelity
        </h3>
        {inAggiornamento && <Spinner size="sm" etichetta="Lettura in aggiornamento" />}
      </div>
      {errore ? (
        <p role="alert" className="text-xs text-danger">
          {errore}
        </p>
      ) : !lettura ? (
        <p className="text-xs text-slate-500">Caricamento...</p>
      ) : (
        <dl className="-mx-2 flex flex-col text-xs" onMouseLeave={() => onFonti(null)}>
          {CAMPI_LETTURA.map(campo => {
            const voce = lettura[campo];
            const fonti = voce?.fonti ?? [];
            const valore = voce?.valore ?? null;
            const assente = valore === null || valore === "";
            const scelto = filtro === campo;
            // Si può portare in vista solo una fonte che l'editor mostra
            const correggibile = schedaDelleFonti(fonti) !== null;
            return (
              <div
                key={campo}
                className={twMerge(RIGA, "transition-colors hover:bg-slate-50 dark:hover:bg-darkmode-400/40", scelto && "bg-slate-100 dark:bg-darkmode-400/60")}
                onMouseEnter={() => onFonti(fonti)}
                onFocus={() => onFonti(fonti)}
                onBlur={() => onFonti(null)}
              >
                <dt className="pt-0.5 text-slate-500">{ETICHETTA_LETTURA[campo]}</dt>
                <dd className="min-w-0">
                  <span className={twMerge("text-sm text-slate-800 [overflow-wrap:anywhere] dark:text-slate-100", NUMERICI.has(campo) && "tabular-nums", assente && "text-slate-400")}>
                    {testoLetto(campo, valore)}
                  </span>
                  <span className="block text-2xs text-slate-500 [overflow-wrap:anywhere]">{testoFonti(fonti, voci)}</span>
                </dd>
                <dd className="-my-0.5 flex w-7 justify-center">
                  {correggibile && (
                    <IconButton
                      misura="sm"
                      icona={scelto ? "ListX" : "ListFilter"}
                      etichetta={scelto ? "Mostra tutti i campi" : `Mostra i campi di ${ETICHETTA_LETTURA[campo]}`}
                      premuto={scelto}
                      onClick={() => onFiltra(campo, fonti)}
                    />
                  )}
                </dd>
              </div>
            );
          })}
          <div className={RIGA}>
            <dt className="pt-0.5 text-slate-500">Prodotti nel box</dt>
            <dd className="text-sm tabular-nums text-slate-800 dark:text-slate-100">{formatNumero(lettura.prodotti)}</dd>
          </div>
        </dl>
      )}
    </section>
  );
}
