import { useConferma, type OpzioniConferma } from "@/components/Base/ConfirmDialog";
import { useNotification } from "@/context/NotificationContext";
import type { Blocco, PromoInRegia } from "../../../../lib/sitoWeb/regia/tipi";
import type { FaseSito } from "../../../../lib/sitoWeb/tipi";
import { elenca } from "./frasi";
import { SceltaPromozioni } from "./SceltaPromozioni";
import { nomeBlocco } from "./sezioni";
import type { BozzaRegia, Differenze } from "./useBozzaRegia";

/** Non ha salvato un'altra persona: la scelta è su una sezione che nel volantino riletto non c'è più. */
const SEZIONE_SPARITA = "SITO_WEB_CAPITOLO_SUPERATO";

function motivoDi(errore: unknown): string {
  const { code, httpStatus, message } = errore as Error & { code?: string; httpStatus?: number };
  if (httpStatus !== 409 || code === SEZIONE_SPARITA) return message;
  // Se le modifiche si toccano c'è da scegliere, e lo chiede AvvisoConflitto; altrimenti basta riprovare
  return "Un'altra persona ha salvato prima di te. Le tue modifiche sono ancora qui: controllale e riprova.";
}

const testoSpostati = (spostati: readonly Blocco[]): string => {
  const nomi = elenca(spostati.map(blocco => `"${nomeBlocco(blocco)}"`));
  const cheCosa = spostati.length === 1 ? `La sezione ${nomi} è stata spostata` : `Le sezioni ${nomi} sono state spostate`;
  return `${cheCosa} fra "Solo questa" e "Tutte", quindi si decide insieme anche per le sezioni di tutte le promozioni.`;
};

type Domanda = Omit<OpzioniConferma, "description"> & {
  testo: string;
  /** Che cosa succede se vale anche per le sezioni di tutte le promozioni. */
  effetto: string;
};

interface Ingresso {
  bozza: BozzaRegia;
  promo: PromoInRegia;
  fase: FaseSito;
  /** Falso se manca ancora qualcosa: lo dice a chi scrive. */
  completa: () => boolean;
}

/** Salva, pubblica e torna alla pubblicata, con le domande e gli avvisi. */
export function useAzioniRegia({ bozza, promo, fase, completa }: Ingresso) {
  const { showNotification } = useNotification();
  const { conferma, dialogoConferma } = useConferma();

  const esegui = async (azione: () => Promise<void>, riuscita: { titolo: string; dettaglio?: string }, nonRiuscita: string) => {
    try {
      await azione();
      showNotification(riuscita, { variant: "success" });
    } catch (errore) {
      showNotification({ titolo: nonRiuscita, dettaglio: motivoDi(errore) }, { variant: "error" });
    }
  };

  /**
   * Le sezioni di tutte le promozioni si decidono a parte solo se cambia anche questa: da sole sono l'unica cosa
   * da confermare. Con una sezione passata da una parte all'altra non si può: sparirebbe dal sito, o ci sarebbe
   * due volte. Null se si annulla, altrimenti se valgono anche loro.
   */
  const chiedi = async ({ regia, fissi, spostati }: Differenze, { testo, effetto, ...finestra }: Domanda): Promise<boolean | null> => {
    let tutte = !(regia && fissi) || spostati.length > 0;
    const confermata = await conferma({
      ...finestra,
      description: (
        <>
          <p>{testo}</p>
          {spostati.length > 0 && (
            <p className="mt-3">
              {testoSpostati(spostati)} {effetto}
            </p>
          )}
          {!tutte && <SceltaPromozioni effetto={effetto} onScelta={scelta => (tutte = scelta)} />}
        </>
      ),
    });
    return confermata ? tutte : null;
  };

  const salva = async () => {
    if (completa()) await esegui(bozza.salva, { titolo: "Bozza salvata" }, "Bozza non salvata");
  };

  const pubblica = async () => {
    if (!completa()) return;
    const quando = fase === "in-linea" ? "Chi apre il sito vedrà subito queste scelte" : "Il sito non è ancora online: queste scelte si vedranno quando parte";
    const tutte = await chiedi(bozza.daPubblicare, {
      ...(bozza.daPubblicare.regia
        ? { title: "Pubblicare la pagina?", testo: `${quando}, in tutte le aree di ${promo.insegna.nome}.` }
        : { title: "Pubblicare le sezioni di tutte le promozioni?", testo: `${quando}, in ogni volantino di tutte le insegne.` }),
      effetto: "Cambiano in ogni volantino, di tutte le insegne.",
      subtitle: null,
      confirmLabel: "Pubblica",
      confirmVariant: "primary",
      icona: "Globe",
    });
    if (tutte === null) return;
    const dettaglio = tutte ? undefined : "Le sezioni di tutte le promozioni restano nella bozza, da pubblicare.";
    await esegui(() => bozza.pubblica(tutte), { titolo: "Pagina pubblicata", dettaglio }, "Pagina non pubblicata");
  };

  const ripristina = async () => {
    const tutte = await chiedi(bozza.daScartare, {
      ...(bozza.daScartare.regia
        ? { title: "Tornare alla pagina pubblicata?", testo: "Le modifiche fatte dopo l'ultima pubblicazione andranno perse, anche quelle salvate nella bozza." }
        : { title: "Tornare alle sezioni pubblicate?", testo: "Le modifiche alle sezioni di tutte le promozioni andranno perse, anche quelle salvate da un'altra persona." }),
      effetto: "Si perdono anche le loro modifiche, comprese quelle di un'altra persona.",
      confirmLabel: "Torna alla pubblicata",
      icona: "RotateCcw",
    });
    if (tutte === null) return;
    const dettaglio = tutte ? undefined : "Le sezioni di tutte le promozioni restano come sono nella bozza.";
    await esegui(() => bozza.ripristina(tutte), { titolo: "La pagina è tornata a quella pubblicata", dettaglio }, "Modifiche non eliminate");
  };

  return { salva, pubblica, ripristina, dialogoConferma } as const;
}
