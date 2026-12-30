import { Radio, RadioGroup } from "@headlessui/react";
import { FORME_PAGINA, ETICHETTA_FORMA_PAGINA, type FormaPagina } from "../../../../lib/sitoWeb/veste/tipi";
import { SPIEGA_FORMA_PAGINA } from "./etichette";

/** Il disegno di ogni forma: titolo, prodotti e prezzi come stanno in cima alla pagina. */
const DISEGNI: Readonly<Record<FormaPagina, JSX.Element>> = {
  coppia: (
    <>
      <rect x="4" y="6" width="14" height="6" rx="1.5" opacity=".45" />
      <rect x="4" y="15" width="16" height="17" rx="2" />
      <rect x="28" y="15" width="16" height="17" rx="2" />
      <path d="M24 20v7M20.5 23.5h7" stroke="currentColor" strokeWidth="1.8" />
    </>
  ),
  percentuale: (
    <>
      <text x="4" y="27" fontSize="21" fontWeight="800">
        %
      </text>
      <rect x="27" y="6" width="17" height="11" rx="2" />
      <rect x="27" y="20" width="17" height="11" rx="2" opacity=".45" />
    </>
  ),
  sottocosto: (
    <>
      <rect x="4" y="5" width="40" height="8" rx="2" opacity=".45" />
      <rect x="4" y="16" width="12" height="16" rx="2" />
      <rect x="18" y="16" width="12" height="16" rx="2" />
      <rect x="32" y="16" width="12" height="16" rx="2" />
    </>
  ),
  grande: (
    <>
      <rect x="4" y="6" width="15" height="26" rx="2" opacity=".45" />
      <text x="21" y="29" fontSize="25" fontWeight="800">
        9
      </text>
      <rect x="36" y="11" width="8" height="8" rx="1.5" />
    </>
  ),
  festa: (
    <>
      <circle cx="13" cy="16" r="9" opacity=".45" />
      <rect x="25" y="9" width="5" height="21" rx="2" />
      <rect x="32" y="5" width="6" height="25" rx="2" />
      <rect x="40" y="12" width="4" height="18" rx="2" />
    </>
  ),
};

/** Le cinque forme della pagina, con la spiegazione di quella scelta. */
export function SceltaForma({ valore, consigliata, onScelta }: { valore: FormaPagina; consigliata: FormaPagina; onScelta: (forma: FormaPagina) => void }) {
  return (
    <div>
      <RadioGroup value={valore} onChange={onScelta} aria-label="Forma della pagina" className="grid grid-cols-5 gap-1.5">
        {FORME_PAGINA.map(forma => (
          <Radio
            key={forma}
            value={forma}
            aria-label={ETICHETTA_FORMA_PAGINA[forma]}
            className="flex cursor-pointer flex-col items-center gap-1 rounded-control border border-slate-200 bg-white px-0.5 py-2 text-slate-600 transition-colors hover:border-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 data-[checked]:border-primary data-[checked]:bg-primary/5 data-[checked]:text-primary"
          >
            <svg viewBox="0 0 48 36" fill="currentColor" aria-hidden="true" className="h-9 w-full">
              {DISEGNI[forma]}
            </svg>
            <span className="text-center text-2xs leading-tight">{ETICHETTA_FORMA_PAGINA[forma]}</span>
          </Radio>
        ))}
      </RadioGroup>
      <p className="mt-2 text-sm text-slate-600">
        {SPIEGA_FORMA_PAGINA[valore]} {valore === consigliata && "È quella che va meglio con queste offerte."}
      </p>
    </div>
  );
}
