import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import clsx from "clsx";
import IconButton from "../IconButton";
import { ANELLO_FOCUS } from "../focus";
import {
  GIORNI_SETTIMANA,
  NOMI_MESI,
  aggiungiGiorni,
  aggiungiMesi,
  componiGiorno,
  fuoriLimiti,
  giornoDellaSettimana,
  giornoPerEsteso,
  giornoValido,
  giorniNelMese,
  neiLimiti,
  oggi as oggiDelBrowser,
  partiGiorno,
  settimaneDelMese,
  type Intervallo,
} from "./date";

export interface CalendarioProps {
  /** Giorno scelto (AAAA-MM-GG). */
  scelto?: string;
  /** Intervallo scelto: i giorni fra dal e al sono evidenziati. */
  intervallo?: Partial<Intervallo>;
  /** Mentre si sceglie la fine di un intervallo, il giorno sotto il puntatore: evidenzia dove arriverebbe. */
  anteprima?: string;
  onPassa?: (giorno: string | null) => void;
  /** Primo e ultimo giorno che si possono scegliere (AAAA-MM-GG). */
  min?: string;
  max?: string;
  onScegli: (giorno: string) => void;
  /** Mesi affiancati: 2 per scegliere un intervallo a cavallo di due mesi. */
  mesi?: 1 | 2;
  /** Porta il focus sul giorno attivo: all'apertura del pannello o quando diventa vero. */
  autoFocus?: boolean;
  /** Nome del calendario per le tecnologie assistive. */
  etichetta?: string;
  /** Oggi, per i test; altrimenti quello del browser. */
  oggi?: string;
}

const ANNI_PRIMA = 100;
const ANNI_DOPO = 10;

/** Il mese di un giorno, AAAA-MM. */
const meseDi = (giorno: string) => giorno.slice(0, 7);
const spostaMese = (mese: string, n: number) => meseDi(aggiungiMesi(`${mese}-01`, n));

const SELETTORE =
  "h-8 rounded-control border border-slate-300 bg-white py-0 pl-2 pr-7 text-sm font-medium text-slate-800 hover:border-slate-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 dark:border-darkmode-400 dark:bg-darkmode-800 dark:text-slate-200";

/**
 * Calendario di uno o due mesi, da lunedì, fatto per Fidelity: si naviga con frecce, Pagina su/giù
 * (mese, con Maiusc l'anno), Inizio e Fine (settimana); Invio o spazio scelgono. Non tiene il valore:
 * lo dice a chi lo usa con onScegli.
 */
export default function Calendario({
  scelto,
  intervallo,
  anteprima,
  onPassa,
  min,
  max,
  onScegli,
  mesi = 1,
  autoFocus = false,
  etichetta = "Calendario",
  oggi: oggiFisso,
}: CalendarioProps) {
  const oggi = oggiFisso ?? oggiDelBrowser();
  const partenza = neiLimiti(
    [scelto, intervallo?.al, intervallo?.dal].find((g): g is string => giornoValido(g)) ?? oggi,
    min,
    max
  );
  // Il primo mese in vista: quello del giorno di partenza; con due mesi e un intervallo, quello d'inizio
  const vistaPer = (giorno: string) => {
    const dalIntervallo = intervallo?.dal;
    const inizio = giornoValido(dalIntervallo) ? meseDi(dalIntervallo) : null;
    if (mesi === 1 || !inizio || inizio > meseDi(giorno)) return meseDi(giorno);
    return meseDi(giorno) <= spostaMese(inizio, mesi - 1) ? inizio : spostaMese(meseDi(giorno), -(mesi - 1));
  };
  const [attivo, setAttivo] = useState(partenza);
  const [primoMese, setPrimoMese] = useState(() => vistaPer(partenza));
  const ultimoMese = spostaMese(primoMese, mesi - 1);
  const visibile = (giorno: string, primo = primoMese) => meseDi(giorno) >= primo && meseDi(giorno) <= spostaMese(primo, mesi - 1);

  // Un valore cambiato da fuori (scritto nel campo) porta il calendario su di sé
  const [partenzaVista, setPartenzaVista] = useState(partenza);
  if (partenza !== partenzaVista) {
    setPartenzaVista(partenza);
    setAttivo(partenza);
    if (!visibile(partenza)) setPrimoMese(vistaPer(partenza));
  }

  const contenitore = useRef<HTMLDivElement>(null);
  const spostaFocus = useRef(false);
  const focusSuAttivo = () => contenitore.current?.querySelector<HTMLButtonElement>(`[data-giorno="${attivo}"]`)?.focus();

  useEffect(() => {
    if (autoFocus) focusSuAttivo();
    // Solo quando autoFocus diventa vero: il resto lo segue spostaFocus
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFocus]);

  useEffect(() => {
    if (!spostaFocus.current) return;
    spostaFocus.current = false;
    focusSuAttivo();
  });

  /** Va al giorno (dentro i limiti), mostrando il suo mese se non si vede. */
  const vaiA = (giorno: string, focus = true) => {
    const g = neiLimiti(giorno, min, max);
    setAttivo(g);
    if (!visibile(g)) setPrimoMese(g < `${primoMese}-01` ? meseDi(g) : spostaMese(meseDi(g), -(mesi - 1)));
    spostaFocus.current = focus;
  };

  /** Mostra altri mesi; il giorno attivo, se esce dalla vista, li segue. */
  const mostraDa = (primo: string) => {
    setPrimoMese(primo);
    if (!visibile(attivo, primo)) {
      const p = partiGiorno(attivo)!;
      const [anno, mese] = primo.split("-").map(Number);
      setAttivo(neiLimiti(componiGiorno(anno, mese, Math.min(p.giorno, giorniNelMese(anno, mese))) as string, min, max));
    }
  };

  const tasto = (evento: KeyboardEvent<HTMLDivElement>) => {
    const spostamenti: Record<string, () => string> = {
      ArrowLeft: () => aggiungiGiorni(attivo, -1),
      ArrowRight: () => aggiungiGiorni(attivo, 1),
      ArrowUp: () => aggiungiGiorni(attivo, -7),
      ArrowDown: () => aggiungiGiorni(attivo, 7),
      Home: () => aggiungiGiorni(attivo, -giornoDellaSettimana(attivo)),
      End: () => aggiungiGiorni(attivo, 6 - giornoDellaSettimana(attivo)),
      PageUp: () => aggiungiMesi(attivo, evento.shiftKey ? -12 : -1),
      PageDown: () => aggiungiMesi(attivo, evento.shiftKey ? 12 : 1),
    };
    const sposta = spostamenti[evento.key];
    if (!sposta || !(evento.target as HTMLElement).dataset.giorno) return;
    evento.preventDefault();
    vaiA(sposta());
  };

  const [annoPrimo, mesePrimo] = primoMese.split("-").map(Number);
  const annoOggi = Number(oggi.slice(0, 4));
  const annoMin = Math.min(annoPrimo, partiGiorno(min)?.anno ?? annoOggi - ANNI_PRIMA);
  const annoMax = Math.max(annoPrimo, partiGiorno(max)?.anno ?? annoOggi + ANNI_DOPO);
  const anni = Array.from({ length: annoMax - annoMin + 1 }, (_, i) => annoMin + i);

  // Estremi dell'intervallo evidenziato: con l'anteprima arriva fin dove punta il mouse
  const dal = giornoValido(intervallo?.dal) ? intervallo?.dal : undefined;
  const fine = giornoValido(intervallo?.al) ? intervallo?.al : dal && anteprima && giornoValido(anteprima) ? anteprima : undefined;
  const [inizioZona, fineZona] = dal && fine ? (dal <= fine ? [dal, fine] : [fine, dal]) : [undefined, undefined];

  const precedente = (
    <IconButton
      icona="ChevronLeft"
      etichetta="Mese precedente"
      misura="sm"
      suggerimento={false}
      disabled={Boolean(min && aggiungiGiorni(`${primoMese}-01`, -1) < min)}
      onClick={() => mostraDa(spostaMese(primoMese, -1))}
    />
  );
  const successivo = (
    <IconButton
      icona="ChevronRight"
      etichetta="Mese successivo"
      misura="sm"
      suggerimento={false}
      disabled={Boolean(max && `${spostaMese(ultimoMese, 1)}-01` > max)}
      onClick={() => mostraDa(spostaMese(primoMese, 1))}
    />
  );

  return (
    <div ref={contenitore} className="flex select-none gap-5" role="group" aria-label={etichetta} onKeyDown={tasto} onMouseLeave={() => onPassa?.(null)}>
      {Array.from({ length: mesi }, (_, i) => spostaMese(primoMese, i)).map((mese, i) => {
        const [anno, numero] = mese.split("-").map(Number);
        const nome = `${NOMI_MESI[numero - 1]} ${anno}`;
        return (
          <div key={mese} className="w-72">
            <div className="mb-2 flex h-8 items-center gap-1">
              {i === 0 ? precedente : <span className="w-7" aria-hidden="true" />}
              <div className="flex flex-1 items-center justify-center gap-1">
                {i === 0 ? (
                  <>
                    <select aria-label="Mese" className={SELETTORE} value={mesePrimo} onChange={(e) => mostraDa(`${primoMese.slice(0, 4)}-${e.target.value.padStart(2, "0")}`)}>
                      {NOMI_MESI.map((n, m) => (
                        <option key={n} value={m + 1}>
                          {n.charAt(0).toUpperCase() + n.slice(1)}
                        </option>
                      ))}
                    </select>
                    <select aria-label="Anno" className={clsx(SELETTORE, "tabular-nums")} value={annoPrimo} onChange={(e) => mostraDa(`${e.target.value}-${primoMese.slice(5)}`)}>
                      {anni.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </select>
                  </>
                ) : (
                  <span className="text-sm font-medium capitalize text-slate-800 dark:text-slate-200">{nome}</span>
                )}
              </div>
              {i === mesi - 1 ? successivo : <span className="w-7" aria-hidden="true" />}
            </div>
            <div role="grid" aria-label={nome}>
              <div role="row" className="grid grid-cols-7">
                {GIORNI_SETTIMANA.map((g) => (
                  <div key={g.breve} role="columnheader" aria-label={g.nome} className="pb-1 text-center text-xs font-medium text-slate-500 dark:text-slate-400">
                    {g.breve}
                  </div>
                ))}
              </div>
              {settimaneDelMese(anno, numero).map((settimana) => (
                <div key={settimana[0]} role="row" className="grid grid-cols-7">
                  {settimana.map((giorno) => {
                    // I giorni dei mesi accanto restano vuoti: ogni giorno compare una volta sola
                    if (meseDi(giorno) !== mese) return <div key={giorno} role="gridcell" className="h-10" />;
                    const escluso = fuoriLimiti(giorno, min, max);
                    const estremo = giorno === scelto || giorno === inizioZona || giorno === fineZona;
                    const dentro = Boolean(inizioZona && fineZona && giorno > inizioZona && giorno < fineZona);
                    return (
                      <div key={giorno} role="gridcell" aria-selected={estremo || dentro} className={clsx("p-0.5", dentro && "bg-primary/10 dark:bg-slate-500/20")}>
                        <button
                          type="button"
                          data-giorno={giorno}
                          tabIndex={giorno === attivo ? 0 : -1}
                          disabled={escluso}
                          aria-label={giornoPerEsteso(giorno)}
                          aria-current={giorno === oggi ? "date" : undefined}
                          onClick={() => {
                            setAttivo(giorno);
                            onScegli(giorno);
                          }}
                          onFocus={() => setAttivo(giorno)}
                          onMouseEnter={() => onPassa?.(giorno)}
                          className={clsx(
                            "flex h-9 w-full items-center justify-center rounded-control text-sm tabular-nums transition-colors duration-100",
                            ANELLO_FOCUS,
                            "focus-visible:ring-offset-0",
                            estremo
                              ? "bg-primary font-semibold text-white"
                              : ["text-slate-800 dark:text-slate-200", "[&:hover:not(:disabled)]:bg-slate-100 dark:[&:hover:not(:disabled)]:bg-darkmode-400/50"],
                            giorno === oggi && !estremo && "font-semibold text-primary ring-1 ring-inset ring-primary/40 dark:text-slate-100",
                            escluso && "cursor-not-allowed line-through opacity-40"
                          )}
                        >
                          {partiGiorno(giorno)!.giorno}
                        </button>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
