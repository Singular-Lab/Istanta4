import { usePubblicaRegia, useRipristinaRegia, useSalvaBozzaRegia } from "@/query/regiaWeb";
import { useState } from "react";
import { blocchiSpostati } from "../../../../lib/sitoWeb/regia/regia";
import type { Blocco, ContenutoRegia, RegiaAperta, VersioniRegia } from "../../../../lib/sitoWeb/regia/tipi";
import { contenutoDi } from "./contenuto";
import { uguali } from "./unisci";
import { unisciContenuto } from "./unisciContenuto";

export type Scrittura = "salva" | "pubblica" | "ripristina";

/** Che cosa cambia rispetto alla pubblicata: la pagina di questa promozione, le sezioni di tutte le promozioni. */
export interface Differenze {
  regia: boolean;
  fissi: boolean;
  /** I blocchi passati da una parte all'altra: le due cose allora si decidono insieme. */
  spostati: Blocco[];
}

const differenze = (contenuto: ContenutoRegia, pubblicata: ContenutoRegia): Differenze => ({
  regia: !uguali(contenuto.regia, pubblicata.regia),
  fissi: !uguali(contenuto.fissi, pubblicata.fissi),
  spostati: blocchiSpostati(pubblicata, contenuto),
});

const insieme = (a: Differenze, b: Differenze): Differenze => ({
  regia: a.regia || b.regia,
  fissi: a.fissi || b.fissi,
  spostati: [...a.spostati, ...b.spostati.filter(({ id }) => !a.spostati.some(blocco => blocco.id === id))],
});

const isPiuNuova = (a: VersioniRegia, b: VersioniRegia): boolean => a.regia > b.regia || a.sito > b.sito;

const stessaRegia = (a: RegiaAperta, b: RegiaAperta): boolean => uguali(a.bozza, b.bozza) && uguali(a.pubblicata, b.pubblicata);

/**
 * Le modifiche non ancora salvate di una promozione: valgono per tutte le sue aree, quindi restano anche
 * cambiando l'area guardata (`idKit`). Partono dalla regia letta in un certo momento (`partenza`) e si salvano
 * con la sua versione: `letta` si aggiorna da sola con le modifiche degli altri, e la sua versione le
 * sovrascriverebbe senza che nessuno le abbia viste.
 */
export function useBozzaRegia(letta: RegiaAperta, idKit: string) {
  const [partenza, setPartenza] = useState(letta);
  const [contenuto, setContenuto] = useState(() => contenutoDi(letta));
  const [inCorso, setInCorso] = useState<Scrittura | null>(null);
  const salvaBozza = useSalvaBozzaRegia(idKit);
  const pubblicaRegia = usePubblicaRegia(idKit);
  const ripristinaRegia = useRipristinaRegia(idKit);

  const modificata = !uguali(contenuto, contenutoDi(partenza));
  const { pubblicata } = partenza;
  const inBozza = differenze(contenutoDi(partenza), pubblicata);
  const daPubblicare = differenze(contenuto, pubblicata);
  // Durante una propria scrittura la versione nuova è la propria: la prende chi scrive, qui sotto. Una più
  // vecchia è solo un'altra area rimasta in memoria, che si sta già rileggendo
  const superata = inCorso === null && isPiuNuova(letta.versioni, partenza.versioni);
  const senzaPerdite = !modificata || uguali(contenuto, contenutoDi(letta));

  const usaLetta = () => {
    setPartenza(letta);
    setContenuto(contenutoDi(letta));
  };

  // La versione del sito cambia anche con le impostazioni: se la regia è la stessa non c'è niente da chiedere
  if (superata && senzaPerdite) usaLetta();
  else if (superata && stessaRegia(letta, partenza)) setPartenza(letta);

  /** Chi ha continuato a cambiare durante il salvataggio tiene quello che ha fatto. */
  const adotta = (regia: RegiaAperta, inviato: ContenutoRegia) => {
    setPartenza(regia);
    setContenuto(attuale => (attuale === inviato ? contenutoDi(regia) : attuale));
  };

  const scrivi = async (scrittura: Scrittura, azione: () => Promise<void>) => {
    setInCorso(scrittura);
    try {
      await azione();
    } finally {
      setInCorso(null);
    }
  };

  const inviaBozza = async (): Promise<RegiaAperta> => {
    const salvata = await salvaBozza.mutateAsync({ ...contenuto, versioni: partenza.versioni });
    adotta(salvata, contenuto);
    return salvata;
  };

  return {
    contenuto,
    cambia: setContenuto,
    modificata,
    /** Quello che si vede qui e non sul sito. */
    daPubblicare,
    /** Quello che si perde tornando alla pubblicata: anche la bozza salvata, se intanto è stata disfatta. */
    daScartare: insieme(daPubblicare, inBozza),
    /** Un altro ha cambiato la regia: le modifiche locali non si possono salvare sopra le sue. */
    conflitto: superata && !senzaPerdite,
    usaLeSue: usaLetta,
    /** Le modifiche di tutti e due: `unisciContenuto`. */
    uniscile: () => {
      setPartenza(letta);
      setContenuto(unisciContenuto(contenutoDi(partenza), contenuto, contenutoDi(letta)));
    },
    inCorso,
    salva: () => scrivi("salva", async () => void (await inviaBozza())),
    /**
     * Pubblica quello che si vede: le modifiche non salvate si salvano prima. Con `fissi` falso le sezioni di
     * tutte le promozioni restano nella bozza.
     */
    pubblica: (fissi: boolean) =>
      scrivi("pubblica", async () => {
        const { versioni } = modificata ? await inviaBozza() : partenza;
        adotta(await pubblicaRegia.mutateAsync({ versioni, fissi }), contenuto);
      }),
    /** Torna alla pubblicata; con `fissi` falso le sezioni di tutte le promozioni restano come sono qui. */
    ripristina: (fissi: boolean) =>
      scrivi("ripristina", async () => {
        const daChiedere = inBozza.regia || (fissi && inBozza.fissi);
        const regia = daChiedere ? await ripristinaRegia.mutateAsync({ versioni: partenza.versioni, fissi }) : partenza;
        setPartenza(regia);
        setContenuto(attuale => ({ regia: regia.pubblicata.regia, fissi: fissi ? regia.pubblicata.fissi : attuale.fissi }));
      }),
  } as const;
}

export type BozzaRegia = ReturnType<typeof useBozzaRegia>;
/** Cambia il contenuto partendo da quello di adesso. */
export type Cambia = BozzaRegia["cambia"];
