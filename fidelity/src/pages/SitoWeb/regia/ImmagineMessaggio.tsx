import Button from "@/components/Base/Button";
import { FormErrore } from "@/components/Base/Form";
import Lucide from "@/components/Base/Lucide";
import Skeleton from "@/components/Base/Skeleton";
import { useEffect, useState } from "react";
import { segmentoDaNome, testoPeriodo } from "../../../../lib/sitoWeb/percorsi";
import type { PromoInRegia } from "../../../../lib/sitoWeb/regia/tipi";
import type { PaginaVolantino } from "../../../../lib/sitoWeb/tipi";
import { scaricaPng } from "../immagini";
import { componiImmagine } from "./immagineMessaggio";

/** Il titolo della pagina con l'insegna e le date, composto nel browser: si guarda e si scarica. */
export function ImmagineMessaggio({ promo, veste, carattere }: { promo: PromoInRegia; veste: PaginaVolantino["veste"]; carattere: string }) {
  const [pronta, setPronta] = useState<{ png: Blob; src: string } | null>(null);
  const [errore, setErrore] = useState(false);
  const nome = promo.promo;
  const insegna = promo.insegna.nome;
  const periodo = testoPeriodo(promo.dal, promo.al);
  // La pagina si ricompone a ogni modifica: l'immagine solo se il suo aspetto è cambiato davvero
  const aspetto = JSON.stringify(veste);

  useEffect(() => {
    let annullata = false;
    let src: string | null = null;
    setErrore(false);
    componiImmagine({ veste: JSON.parse(aspetto), nome, insegna, periodo, carattere })
      .then(png => {
        if (annullata) return;
        src = URL.createObjectURL(png);
        setPronta({ png, src });
      })
      .catch(() => {
        if (annullata) return;
        setPronta(null);
        setErrore(true);
      });
    return () => {
      annullata = true;
      if (src) URL.revokeObjectURL(src);
    };
  }, [aspetto, nome, insegna, periodo, carattere]);

  if (errore) return <FormErrore role="alert">L'immagine non si può comporre. Riapri questa scheda per riprovare.</FormErrore>;
  if (!pronta) return <Skeleton className="aspect-[1200/630] w-full" />;
  return (
    <figure className="flex flex-col items-start gap-3">
      <img src={pronta.src} alt={`${nome}, ${insegna}, ${periodo}`} className="w-full rounded-control border border-slate-200" />
      <Button
        type="button"
        variant="outline-secondary"
        size="sm"
        onClick={() => scaricaPng(pronta.png, segmentoDaNome(`${insegna} ${nome}`) || "messaggio")}
      >
        <Lucide icon="Download" aria-hidden="true" className="mr-1.5 h-4 w-4" />
        Scarica l'immagine
      </Button>
    </figure>
  );
}
