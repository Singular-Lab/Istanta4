import { testoPrezzo } from "../../lib/sitoWeb/offerte";
import { testoGiorno, testoPeriodo } from "../../lib/sitoWeb/percorsi";
import type { OffertaPubblica, UnitaPrezzo } from "../../lib/sitoWeb/tipi";
import { CIFRE } from "./stile";

/** "1,99 €": da solo solo dove l'unita' e' gia' scritta accanto, come per un barrato. */
export const testoEuro = (prezzo: number): string => testoPrezzo(prezzo, "pezzo").replace(" al pezzo", "");

/** Il prezzo di un'offerta per chi lavora; null se non ne ha uno. */
export const testoPrezzoOfferta = ({ prezzo, prezzoIncerto, unita }: Pick<OffertaPubblica, "prezzo" | "prezzoIncerto" | "unita">): string | null => {
  if (prezzoIncerto) return "prezzo solo come è stampato";
  return prezzo === null ? null : testoPrezzo(prezzo, unita);
};

/** Al posto del prezzo che non si puo' scrivere; null se il box non ne stampa uno. */
export const testoSenzaPrezzo = ({
  etichettaMeccanica,
  prezzoIncerto,
  haRitaglio,
}: Pick<OffertaPubblica, "etichettaMeccanica" | "prezzoIncerto" | "haRitaglio">): string | null => {
  if (etichettaMeccanica !== null || !prezzoIncerto) return etichettaMeccanica;
  return haRitaglio ? "Prezzo nel box stampato" : "Prezzo nel volantino";
};

/** Che cosa serve per avere il prezzo, da scrivere dopo l'importo: " con la carta e i punti (50)"; vuoto se vale per tutti. */
export const testoPerChi = ({ conCarta, punti }: Pick<OffertaPubblica, "conCarta" | "punti">): string => {
  const serve = [conCarta && "la carta", punti !== null && `i punti (${punti})`].filter(Boolean);
  return serve.length > 0 ? ` con ${serve.join(" e ")}` : "";
};

/** "Valida dal 5 all'11 gennaio" per le date proprie, null se l'offerta segue quelle del volantino. */
export const testoValidita = ({ dal, al }: Pick<OffertaPubblica, "dal" | "al">): string | null => {
  if (dal !== null && al !== null) return `Valida ${testoPeriodo(dal, al)}`;
  if (dal !== null) return `Valida ${testoGiorno("dal", dal)}`;
  return al === null ? null : `Valida fino ${testoGiorno("al", al)}`;
};

/** Marca, tipo e formato su una riga. */
export const testoDettagli = ({ marca, tipo, formato }: Pick<OffertaPubblica, "marca" | "tipo" | "formato">): string =>
  [marca, tipo, formato].filter(Boolean).join(", ");

/** "-32%", arrotondato per difetto: mai uno sconto piu' alto del vero. Null se non c'e' o non arriva all'1%. */
export const testoSconto = (sconto: number | null): string | null => (sconto === null || sconto < 1 ? null : `-${Math.floor(sconto)}%`);

/** Si scrive gigante solo uno sconto intero e di due cifre: gli altri stanno, in piccolo, accanto al prezzo. */
export const isScontoGigante = (sconto: number): boolean => Number.isInteger(sconto) && sconto >= 1 && sconto < 100;

/** Da mille euro in su le cifre si stringono: stanno nello stesso posto di un prezzo normale. */
const stringi = (euro: string): string => (euro.length < 5 ? "" : euro.length === 5 ? "text-[.85em]" : "text-[.7em]");

const INTERLINEA = "leading-[.8] sm:leading-[.8] lg:leading-[.8] xl:leading-[.8]";

interface PrezzoProps extends Pick<OffertaPubblica, "unita"> {
  prezzo: number;
  /** La grandezza degli euro (font-size) e il colore: il resto e' in proporzione. */
  className: string;
}

/**
 * Il prezzo come nel volantino: gli euro grandi, i centesimi in basso con il simbolo sopra, l'unita'
 * accanto. Chi ascolta la pagina sente il prezzo intero, non i pezzi. Con l'interlinea a 0,8 le cifre
 * di ogni misura poggiano sul fondo della riga; ripetuta, perche' le grandezze di Tailwind ne portano una loro.
 */
export function Prezzo({ prezzo, unita, className }: PrezzoProps) {
  const intero = testoPrezzo(prezzo, unita);
  const [euro, resto] = intero.split(",");
  const [centesimi, simbolo, ...misura] = resto.split(" ");
  return (
    <p className={`flex flex-wrap items-end gap-x-1.5 font-bold ${INTERLINEA} ${CIFRE} ${className}`}>
      <span className="sr-only">{intero}</span>
      <span aria-hidden="true" className={`flex ${stringi(euro)}`}>
        {euro}
        <span className="flex flex-col justify-between pt-[.08em]">
          <span className="pl-[.35em] text-[.3em]">{simbolo}</span>
          <span className="text-[.54em]">,{centesimi}</span>
        </span>
      </span>
      <span aria-hidden="true" className="whitespace-nowrap text-[length:max(.22em,.875rem)] leading-none">
        {misura.join(" ")}
      </span>
    </p>
  );
}

/** Uno sconto di testoSconto in grande, con il segno di percentuale piu' piccolo. */
export function Sconto({ testo, className }: { testo: string; className: string }) {
  return (
    <p className={`font-bold ${INTERLINEA} ${CIFRE} ${className}`}>
      <span className="sr-only">Sconto {testo}</span>
      <span aria-hidden="true">
        {testo.slice(0, -1)}
        <span className="text-[.74em]">%</span>
      </span>
    </p>
  );
}

/** L'importo prima dell'offerta. */
export function Barrato({ barrato, unita, className = "" }: { barrato: number; unita: UnitaPrezzo; className?: string }) {
  return (
    <p className={`font-bold leading-none ${CIFRE} ${className}`}>
      <span className="sr-only">Prezzo prima dell'offerta </span>
      <s>{unita === "pezzo" ? testoEuro(barrato) : testoPrezzo(barrato, unita)}</s>
    </p>
  );
}
