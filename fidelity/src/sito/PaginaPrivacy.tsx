import { RADICE_SITO } from "../../lib/sitoWeb/percorsi";
import { COLLEGAMENTO, CONTENITORE } from "./stile";
import { Titolo } from "./Titolo";

/** L'informativa scritta dalla GDO: testo semplice, le righe a capo restano. */
export function PaginaPrivacy({ testo }: { testo: string }) {
  return (
    <div className={`${CONTENITORE} py-10 sm:py-14`}>
      <Titolo livello="h1" misura="capitolo">
        Informativa sulla privacy
      </Titolo>
      <p className="mt-6 max-w-prose whitespace-pre-line break-words">{testo}</p>
      <p className="mt-6 flex">
        <a href={RADICE_SITO} className={`py-3 ${COLLEGAMENTO}`}>
          Vai alle offerte
        </a>
      </p>
    </div>
  );
}
