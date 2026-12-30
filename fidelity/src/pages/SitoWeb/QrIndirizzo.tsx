import Alert from "@/components/Base/Alert";
import Button from "@/components/Base/Button";
import FormErrore from "@/components/Base/Form/FormErrore";
import Lucide from "@/components/Base/Lucide";
import PulsanteCopia from "@/components/Base/PulsanteCopia";
import { useRef, useState } from "react";
import QRCode from "react-qr-code";
import { segmentoDaNome } from "../../../lib/sitoWeb/percorsi";
import { immaginePronta, pngDi, scaricaPng, telaDi } from "./immagini";

/** Lato dell'immagine scaricata: 17 cm a 300 dpi, abbastanza per un cartello. */
const LATO_PNG = 2048;
/** Il bordo bianco intorno al codice: senza, molti telefoni non lo leggono. */
const MARGINE_PNG = LATO_PNG / 10;

/** Il codice disegnato nella pagina, come PNG da stampare. */
async function pngDelCodice(svg: SVGSVGElement): Promise<Blob> {
  const testo = new XMLSerializer().serializeToString(svg);
  const immagine = await immaginePronta(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(testo)}`);
  const { tela, contesto } = telaDi(LATO_PNG, LATO_PNG);
  contesto.fillStyle = "#ffffff";
  contesto.fillRect(0, 0, LATO_PNG, LATO_PNG);
  contesto.drawImage(immagine, MARGINE_PNG, MARGINE_PNG, LATO_PNG - 2 * MARGINE_PNG, LATO_PNG - 2 * MARGINE_PNG);
  return pngDi(tela);
}

interface QrIndirizzoProps {
  /** L'indirizzo completo; null finché l'indirizzo pubblico del sito non è confermato. */
  url: string | null;
  /** L'insegna e l'area, per il nome del file e per chi non vede il codice. */
  nome: string;
}

/** Il QR di un indirizzo stabile del sito, da scaricare e stampare: resta valido quando cambia il volantino. */
export default function QrIndirizzo({ url, nome }: QrIndirizzoProps) {
  const riquadro = useRef<HTMLDivElement>(null);
  const [inCorso, setInCorso] = useState(false);
  const [errore, setErrore] = useState(false);

  if (!url) {
    return (
      <Alert variant="soft-warning" icona="QrCode" titolo="Il QR non si può ancora scaricare">
        Prima va confermato l'indirizzo pubblico del sito, nelle impostazioni del sito web: un QR stampato con l'indirizzo sbagliato non si corregge.
      </Alert>
    );
  }

  const scarica = async () => {
    const svg = riquadro.current?.querySelector("svg");
    if (!svg) return;
    setInCorso(true);
    setErrore(false);
    try {
      scaricaPng(await pngDelCodice(svg), `qr-${segmentoDaNome(nome) || "sito"}`);
    } catch {
      setErrore(true);
    } finally {
      setInCorso(false);
    }
  };

  return (
    <div className="flex flex-col items-center gap-4">
      {/* Bianco anche nel tema scuro: il codice si inquadra dallo schermo */}
      <div ref={riquadro} className="rounded-control border border-slate-200 bg-bianco p-4">
        <QRCode value={url} size={200} level="M" role="img" aria-label={`QR di ${nome}`} className="h-48 w-48" />
      </div>
      <a href={url} target="_blank" rel="noopener noreferrer" className="max-w-full text-center text-sm text-primary underline [overflow-wrap:anywhere]">
        {url}
      </a>
      <div className="flex flex-wrap justify-center gap-2">
        <Button type="button" variant="primary" onClick={scarica} loading={inCorso}>
          {!inCorso && <Lucide icon="Download" aria-hidden="true" className="mr-2 h-4 w-4" />}
          Scarica il QR
        </Button>
        <PulsanteCopia testo={url} etichetta="Copia l'indirizzo" conTesto misura="md" />
      </div>
      <FormErrore role="alert">{errore && "Il QR non è stato scaricato. Riprova."}</FormErrore>
    </div>
  );
}
