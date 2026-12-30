import Alert from "@/components/Base/Alert";
import Button from "@/components/Base/Button";
import { FormErrore, FormField, FormInput } from "@/components/Base/Form";
import { Dialog } from "@/components/Base/Headless";
import PageError from "@/components/Base/PageError";
import Segmenti from "@/components/Base/Segmenti";
import Skeleton from "@/components/Base/Skeleton";
import { useNotification } from "@/context/NotificationContext";
import { useCreaGrafica, useElementiCopertina } from "@/query/regiaWeb";
import { useId, useState } from "react";
import type { GraficaDaCreare, RegiaAperta } from "../../../../lib/sitoWeb/regia/tipi";
import { LUNGHEZZE_REGIA, problemaGrafica } from "../../../../lib/sitoWeb/regia/validatori";
import type { GraficaConosciuta } from "../../../../lib/sitoWeb/veste/tipi";
import { commuta } from "./frasi";
import { PezziDellaCopertina, RiquadroSullaCopertina } from "./CopertinaDaSegnare";

type Modo = "riquadro" | "pezzi";

const ISTRUZIONI: Readonly<Record<Modo, string>> = {
  riquadro:
    "Trascina sulla pagina per disegnare un riquadro intorno al titolo. Con la tastiera: le frecce lo spostano, Maiusc e frecce lo allargano o lo stringono. Le foto restano fuori da sole.",
  pezzi: "Tocca i pezzi che fanno il titolo, uno per uno. Toccando di nuovo un pezzo lo togli.",
};

/** Dove si parte quando la lettura non ha trovato niente. */
const RIQUADRO_DI_PARTENZA = { x: 0.15, y: 0.12, w: 0.7, h: 0.25 };

interface IndicaTitoloProps {
  idKit: string;
  veste: RegiaAperta["veste"];
  /** Per quali aree vale; null se ce n'è una sola. */
  dove: string | null;
  onIndicato: (grafica: GraficaConosciuta) => void;
  onChiudi: () => void;
}

/** Il titolo indicato a mano sulla prima pagina, o quello letto da confermare. */
export function IndicaTitolo({ idKit, veste, dove, onIndicato, onChiudi }: IndicaTitoloProps) {
  const { notifica } = useNotification();
  const crea = useCreaGrafica(idKit);
  const idIstruzioni = useId();
  const [modo, setModo] = useState<Modo>("riquadro");
  const [riquadro, setRiquadro] = useState(veste.titolo?.riquadro ?? RIQUADRO_DI_PARTENZA);
  const [scelti, setScelti] = useState<number[]>([]);
  const [testo, setTesto] = useState(veste.grafica?.testo ?? "");
  /** "Non è il titolo": si spiega che cosa succede prima di farlo. */
  const [diServizio, setDiServizio] = useState(false);
  const pezzi = useElementiCopertina(idKit, modo === "pezzi");

  const corpo = (ruolo: GraficaDaCreare["ruolo"]): GraficaDaCreare => ({
    ruolo,
    scelta: modo === "riquadro" ? { tipo: "riquadro", riquadro } : { tipo: "elementi", elementi: [...scelti].sort((a, b) => a - b) },
    testo: testo.trim(),
  });
  const manca = problemaGrafica(corpo("titolo"));

  const usa = () =>
    crea.mutate(corpo("titolo"), {
      onSuccess: grafica => {
        onIndicato(grafica);
        onChiudi();
      },
    });
  const scarta = () =>
    crea.mutate(corpo("servizio"), {
      onSuccess: () => {
        notifica.successo("Riquadro escluso dai titoli", "Il volantino si rilegge: la pagina si aggiorna da sola.");
        onChiudi();
      },
    });

  const copertina = () => {
    const pagina = { src: veste.copertina ?? "", proporzione: veste.proporzione };
    if (modo === "riquadro") return <RiquadroSullaCopertina {...pagina} riquadro={riquadro} onCambia={setRiquadro} idIstruzioni={idIstruzioni} />;
    if (pezzi.data) {
      return (
        <PezziDellaCopertina {...pagina} pezzi={pezzi.data.elementi} scelti={scelti} onTocca={n => setScelti(attuali => commuta(attuali, n))} />
      );
    }
    if (pezzi.isError) {
      return <PageError compatta titolo="Pezzi della pagina non caricati" motivo={pezzi.error.message} onRiprova={() => void pezzi.refetch()} />;
    }
    return <Skeleton className="h-96" />;
  };

  return (
    <Dialog open onClose={onChiudi} size="xl" centered>
      <Dialog.Panel>
        <Dialog.Title onChiudi={onChiudi}>Qual è il titolo?</Dialog.Title>
        <div className="grid gap-6 p-5 md:grid-cols-[minmax(0,1fr)_18rem]">
          {copertina()}
          <div className="flex flex-col gap-5">
            <Segmenti<Modo>
              etichetta="Come indicare il titolo"
              className="w-fit"
              valore={modo}
              onChange={setModo}
              opzioni={[
                { valore: "riquadro", etichetta: "Disegna un riquadro" },
                { valore: "pezzi", etichetta: "Tocca i pezzi" },
              ]}
            />
            <p id={idIstruzioni} className="text-sm text-slate-600">
              {ISTRUZIONI[modo]}
            </p>
            <FormField etichetta="Che cosa c'è scritto" obbligatorio aiuto="Lo sente chi non vede l'immagine, e si legge nei messaggi pronti.">
              <FormInput type="text" maxLength={LUNGHEZZE_REGIA.titolo} value={testo} onChange={({ target }) => setTesto(target.value)} />
            </FormField>
            {diServizio ? (
              <Alert variant="soft-warning" icona="TriangleAlert" titolo="Non è un titolo?" className="px-4 py-3 text-sm">
                <p className="text-slate-700">
                  Quello che hai segnato non sarà più preso come titolo, neanche nei prossimi volantini. Poi questo volantino si rilegge.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button type="button" variant="danger" size="sm" loading={crea.isPending} disabled={problemaGrafica(corpo("servizio")) !== null} onClick={scarta}>
                    Sì, escludilo
                  </Button>
                  <Button type="button" variant="outline-secondary" size="sm" onClick={() => setDiServizio(false)}>
                    No
                  </Button>
                </div>
              </Alert>
            ) : (
              <Button type="button" variant="link" size="sm" className="self-start px-0 text-left" onClick={() => setDiServizio(true)}>
                Non è il titolo, è un riquadro di servizio
              </Button>
            )}
            <FormErrore role="alert">{crea.error?.message}</FormErrore>
          </div>
        </div>
        <Dialog.Footer>
          {dove && <p className="mr-auto self-center text-sm text-slate-500">{dove}</p>}
          <Button type="button" variant="outline-secondary" onClick={onChiudi}>
            Annulla
          </Button>
          <Button type="button" variant="primary" loading={crea.isPending && !diServizio} disabled={manca !== null || crea.isPending} title={manca ?? undefined} onClick={usa}>
            Usa questo titolo
          </Button>
        </Dialog.Footer>
      </Dialog.Panel>
    </Dialog>
  );
}
