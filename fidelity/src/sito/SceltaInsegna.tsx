import type { IndirizzoPubblico } from "../../lib/sitoWeb/tipi";
import { Icona } from "./Icona";
import { CIFRE, CONTENITORE, FUOCO, RAGGIO_SCHEDA } from "./stile";
import { Titolo } from "./Titolo";

/** Le insegne con le loro aree: solo quelle che hanno un volantino da mostrare. */
export function SceltaInsegna({ indirizzi }: { indirizzi: readonly IndirizzoPubblico[] }) {
  const perInsegna = new Map<string, IndirizzoPubblico[]>();
  for (const indirizzo of indirizzi) perInsegna.set(indirizzo.insegna, [...(perInsegna.get(indirizzo.insegna) ?? []), indirizzo]);

  return (
    <div className={`${CONTENITORE} grid items-start gap-x-6 gap-y-10 py-8 sm:grid-cols-2 sm:py-12 lg:grid-cols-3`}>
      {Array.from(perInsegna, ([insegna, aree]) => (
        <section key={insegna} aria-label={insegna}>
          <Titolo livello="h2" misura="sezione">
            {insegna}
          </Titolo>
          <ul className="mt-4 grid gap-2">
            {aree.map(({ area, href }) => (
              <li key={href}>
                <a
                  href={href}
                  className={`flex min-h-14 items-center justify-between gap-4 border-2 border-stone-200 px-4 py-2 text-2xl font-bold leading-tight hover:border-stone-900 ${CIFRE} ${RAGGIO_SCHEDA} ${FUOCO}`}
                >
                  {area}
                  <Icona nome="avanti" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
