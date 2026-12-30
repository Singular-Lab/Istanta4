import { ANELLO_FOCUS } from "@/components/Base/focus";
import { Tab } from "@/components/Base/Headless";
import Lucide from "@/components/Base/Lucide";
import type { SchedaSitoWeb } from "../../../../lib/sitoWeb/percorsi";
import { twMerge } from "@/utils/twMerge";

const VOCI: Readonly<Record<SchedaSitoWeb, { etichetta: string; icona: string }>> = {
  regia: { etichetta: "Regia", icona: "LayoutTemplate" },
  volantini: { etichetta: "Volantini", icona: "Newspaper" },
  insegna: { etichetta: "Insegna", icona: "Store" },
  indirizzi: { etichetta: "Indirizzi e QR", icona: "QrCode" },
  impostazioni: { etichetta: "Impostazioni", icona: "Settings" },
};

/** Le schede dell'ambiente, nella barra. Sul telefono si dividono la larghezza, con l'icona sopra al nome: si vedono tutte senza scorrere. */
export const SchedeAmbiente = ({ schede }: { schede: readonly SchedaSitoWeb[] }) => (
  <Tab.List
    variant="pills"
    className="order-last grid w-full auto-cols-fr grid-flow-col gap-0.5 border-t border-slate-200 py-1 sm:flex sm:justify-center lg:order-none lg:mx-auto lg:w-auto lg:border-0"
  >
    {schede.map(scheda => (
      <Tab key={scheda} fullWidth={false} className={`min-w-0 rounded-control ${ANELLO_FOCUS}`}>
        {({ selected }) => (
          <Tab.Button
            as="span"
            className={twMerge(
              "flex flex-col items-center gap-1 whitespace-normal rounded-control px-0.5 py-1.5 text-center text-xs leading-tight sm:flex-row sm:gap-2 sm:whitespace-nowrap sm:px-3 sm:py-2 sm:text-sm",
              selected ? "bg-primary/10 text-primary" : "hover:bg-slate-100 hover:text-slate-900"
            )}
          >
            <Lucide icon={VOCI[scheda].icona} aria-hidden="true" className="h-4 w-4 flex-none" />
            {VOCI[scheda].etichetta}
          </Tab.Button>
        )}
      </Tab>
    ))}
  </Tab.List>
);
