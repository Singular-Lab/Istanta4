import { testoGiorno } from "../../lib/sitoWeb/percorsi";
import { CIFRE, CONTENITORE } from "./stile";

const GIORNO = 86_400_000;
const SETTIMANA = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];

/** Un giorno AAAA-MM-GG come istante UTC: i conti sui giorni non dipendono dal fuso di chi guarda. */
const istante = (iso: string): number => Date.parse(`${iso}T00:00:00Z`);

const distanza = (da: string, a: string): number => Math.round((istante(a) - istante(da)) / GIORNO);

/** "giovedì 8 ottobre". */
export const testoConSettimana = (iso: string): string =>
  `${SETTIMANA[new Date(istante(iso)).getUTCDay()]} ${testoGiorno("il", iso).replace(/^(?:il |l')/, "")}`;

/** Un volantino senza titolo si chiama come il suo periodo (nomeDelVolantino). */
const PERIODO = /^(?:dal |dall')\d+(?: [a-z]+)? (?:al |all')\d+ [a-z]+$|^(?:il |l')\d+ [a-z]+$/i;

/** Il nome di un volantino dopo la parola "volantino": un periodo comincia con la minuscola. */
export const nomeNellaFrase = (nome: string): string => (PERIODO.test(nome) ? nome.charAt(0).toLowerCase() + nome.slice(1) : nome);

/**
 * Altri volantini dopo "Anche", ognuno con le parole che lo precedono: "in Buone Feste", "nel volantino dal 17
 * al 29 dicembre". Prima quelli con un titolo.
 */
export function volantiniNellaFrase<T extends { nome: string }>(volantini: readonly T[]): Array<T & { prima: string }> {
  const periodi = volantini.filter(({ nome }) => PERIODO.test(nome));
  const titoli = volantini.filter(({ nome }) => !PERIODO.test(nome));
  const conParole = (gruppo: readonly T[], preposizione: string) =>
    gruppo.map((volantino, indice) => ({ ...volantino, nome: nomeNellaFrase(volantino.nome), prima: indice === 0 ? preposizione : "" }));
  return [...conParole(titoli, "in "), ...conParole(periodi, periodi.length === 1 ? "nel volantino " : "nei volantini ")].map((volantino, indice) => ({
    ...volantino,
    prima: `${indice === 0 ? " " : " e "}${volantino.prima}`,
  }));
}

/** Da qui in giu' gli ultimi giorni si fanno notare. */
const ULTIMI_GIORNI = 3;
/** Oltre un mese le tacche sarebbero fili: resta la barra piena. */
const TACCHE = 31;

function testoQuantoManca(dal: string, al: string, oggi: string): string {
  if (oggi < dal) {
    const giorni = distanza(oggi, dal);
    return giorni === 1 ? "Comincia domani" : `Comincia fra ${giorni} giorni`;
  }
  const giorni = distanza(oggi, al);
  if (giorni < 0) return "Promozione terminata";
  if (giorni === 0) return "Ultimo giorno";
  return giorni === 1 ? "Finisce domani" : `Ancora ${giorni} giorni`;
}

/** Quando vale il volantino: una tacca per giorno, quelle passate spente, quella di oggi alta. */
export function Quando({ dal, al, oggi }: { dal: string; al: string; oggi: string }) {
  const durata = distanza(dal, al) + 1;
  const passati = distanza(dal, oggi);
  const inCorso = passati >= 0 && passati < durata;
  const agliUltimi = inCorso && durata - 1 - passati <= ULTIMI_GIORNI;
  return (
    <div className={`${CONTENITORE} grid gap-x-8 gap-y-2.5 py-5 font-bold sm:flex sm:items-center ${CIFRE}`}>
      <p className="text-balance text-xl leading-tight sm:text-2xl sm:leading-tight">
        {dal === al ? `Solo ${testoConSettimana(dal)}` : `Da ${testoConSettimana(dal)} a ${testoConSettimana(al)}`}
      </p>
      {durata <= TACCHE && (
        <ol aria-hidden="true" className="order-3 flex h-6 flex-1 items-center gap-[3px] sm:order-none sm:gap-1.5">
          {Array.from({ length: durata }, (_, indice) => (
            <li
              key={indice}
              className={`flex-1 rounded-sm ${indice === passati ? "h-6 bg-[color:var(--sito-veste)]" : `h-3 ${indice < passati ? "bg-stone-300" : "bg-[color:var(--sito-veste)] opacity-30"}`}`}
            />
          ))}
        </ol>
      )}
      <p
        className={`w-max text-xl leading-none ${agliUltimi ? "rounded-sm bg-stone-900 px-3 pb-1.5 pt-2 uppercase text-white" : "text-[color:var(--sito-veste)]"}`}
      >
        {testoQuantoManca(dal, al, oggi)}
      </p>
    </div>
  );
}
