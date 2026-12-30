import Button from "@/components/Base/Button";
import { FormField, FormInput, FormSelect } from "@/components/Base/Form";
import Lucide from "@/components/Base/Lucide";
import Segmenti from "@/components/Base/Segmenti";
import Sezione from "@/components/Base/Sezione";
import { useNotification } from "@/context/NotificationContext";
import { useSalvaStileSito } from "@/query/sitoWeb";
import { useEffect, useMemo } from "react";
import { percorsoFoto } from "../../../lib/sitoWeb/percorsi";
import {
  FONT_SITO,
  STILE_PREDEFINITO,
  type FasciaSito,
  type FontSito,
  type FormaScheda,
  type ImmagineCaricata,
  type ImpostazioniSito,
  type StileConLogo,
} from "../../../lib/sitoWeb/tipi";
import { isColore, LUNGHEZZE_MASSIME, problemaStile, problemaStileDaSalvare } from "../../../lib/sitoWeb/validatori";
import { CampoColore } from "./CampoColore";
import { EsempioInsegna } from "./EsempioInsegna";
import { CaricaImmagine } from "./pagina/CaricaImmagine";
import { BarraSalvataggio, useBozza } from "./SchedaImpostazioni";

const COLORI = ["marchio", "testoMarchio", "prezzo", "accento"] as const;
type CampoDelColore = (typeof COLORI)[number];

/** Il problema di un colore accanto al suo campo: gli altri si danno per buoni, così non coprono il suo. */
const problemaColore = (stile: StileConLogo, campo: CampoDelColore): string | null => {
  if (!isColore(stile[campo])) return "Scrivi il colore come #rrggbb.";
  if (campo === "prezzo") return problemaStile({ ...STILE_PREDEFINITO, prezzo: stile.prezzo });
  if (campo !== "testoMarchio" || !isColore(stile.marchio)) return null;
  return problemaStile({ ...STILE_PREDEFINITO, marchio: stile.marchio, testoMarchio: stile.testoMarchio });
};

interface SchedaInsegnaProps {
  impostazioni: ImpostazioniSito;
  puoModificare: boolean;
  onModifiche: (daSalvare: boolean) => void;
}

/** Quello che non cambia con il volantino: logo, firma, colori, caratteri e forma, con una pagina di esempio accanto. */
export function SchedaInsegna({ impostazioni, puoModificare, onModifiche }: SchedaInsegnaProps) {
  const { notifica } = useNotification();
  const salva = useSalvaStileSito();
  const { bozza, base, modificata, cambiatiDaAltri, cambia, riallinea, annulla } = useBozza(impostazioni.stile);
  const corpo = { versione: impostazioni.versione, stile: bozza };

  useEffect(() => {
    onModifiche(modificata);
    return () => onModifiche(false);
  }, [modificata, onModifiche]);

  // Un colore scritto a metà non cambia l'esempio
  const mostrato = useMemo(
    () => COLORI.reduce((stile, campo) => (isColore(stile[campo]) ? stile : { ...stile, [campo]: base[campo] }), bozza),
    [bozza, base]
  );

  const colore = (campo: CampoDelColore, etichetta: string, aiuto: string) => (
    <FormField etichetta={etichetta} aiuto={aiuto} errore={problemaColore(bozza, campo)}>
      <CampoColore nome={etichetta} valore={bozza[campo]} onChange={valore => cambia({ [campo]: valore })} />
    </FormField>
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <fieldset disabled={!puoModificare || salva.isPending} className="flex min-w-0 flex-col gap-6">
          <Sezione icona="Image" titolo="Logo e firma" descrizione="Il logo sta in alto in ogni pagina, su fondo bianco. La firma chiude la pagina, come in fondo al volantino.">
            <div className="flex flex-col gap-6">
              <SceltaImmagine
                nome="Logo"
                immagine={bozza.logo}
                senza="Senza logo si legge il nome dell'insegna."
                onCambia={logo => cambia({ logo })}
              />
              <SceltaImmagine
                nome="Firma"
                immagine={bozza.firma}
                senza="Senza un'immagine si legge la frase qui sotto."
                onCambia={firma => cambia({ firma })}
              />
              <FormField etichetta="Frase della firma" aiuto="Per esempio il motto dell'insegna. Con la firma disegnata la legge chi non vede l'immagine.">
                <FormInput type="text" maxLength={LUNGHEZZE_MASSIME.motto} value={bozza.motto} onChange={evento => cambia({ motto: evento.target.value })} />
              </FormField>
            </div>
          </Sezione>

          <Sezione
            icona="Palette"
            titolo="Colori"
            descrizione="Il fondo di ogni pagina viene dal volantino. Questi restano sempre gli stessi, e si salvano solo se si leggono bene."
          >
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {colore("marchio", "Marchio", "I pulsanti, e il fondo quando il volantino non si legge.")}
              {colore("testoMarchio", "Testo sul marchio", "Le scritte sopra il colore del marchio.")}
              {colore("accento", "Fascia", "La riga sotto il logo e quella in fondo alla pagina.")}
              {colore("prezzo", "Prezzi", "I prezzi, su fondo bianco.")}
            </div>
          </Sezione>

          <Sezione icona="Type" titolo="Caratteri e forma">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <FormField etichetta="Carattere dei titoli">
                <SceltaFont valore={bozza.fontTitoli} font={FONT_SITO} onChange={fontTitoli => cambia({ fontTitoli })} />
              </FormField>
              <FormField etichetta="Carattere dei testi" aiuto="Allura si usa solo per i titoli: in piccolo non si legge.">
                <SceltaFont
                  valore={bozza.fontTesto}
                  font={FONT_SITO.filter(font => font !== "Allura" || font === bozza.fontTesto)}
                  onChange={fontTesto => cambia({ fontTesto })}
                />
              </FormField>
              <div>
                <p className="mb-2">Fascia sotto il logo</p>
                <Segmenti<FasciaSito>
                  etichetta="Fascia sotto il logo"
                  valore={bozza.fascia}
                  onChange={fascia => cambia({ fascia })}
                  opzioni={[
                    { valore: "arco", etichetta: "Ad arco" },
                    { valore: "diritta", etichetta: "Diritta" },
                    { valore: "nessuna", etichetta: "Nessuna" },
                  ]}
                />
              </div>
              <div>
                <p className="mb-2">Angoli delle schede</p>
                <Segmenti<FormaScheda>
                  etichetta="Angoli delle schede"
                  valore={bozza.scheda}
                  onChange={scheda => cambia({ scheda })}
                  opzioni={[
                    { valore: "arrotondata", etichetta: "Arrotondati" },
                    { valore: "squadrata", etichetta: "Squadrati" },
                  ]}
                />
              </div>
            </div>
          </Sezione>
        </fieldset>

        <Sezione compatta titolo="Come viene" descrizione="Offerte inventate, con le scelte fatte qui." className="xl:sticky xl:top-6">
          <EsempioInsegna stile={mostrato} nomeGdo={impostazioni.nomeGdo} />
        </Sezione>
      </div>

      {modificata && (
        <BarraSalvataggio
          problema={problemaStileDaSalvare(corpo)}
          cambiatiDaAltri={cambiatiDaAltri}
          inCorso={salva.isPending}
          onSalva={() =>
            salva.mutate(corpo, {
              onSuccess: () => {
                annulla();
                notifica.successo("Insegna salvata");
              },
              onError: errore => notifica.errore("Insegna non salvata", errore.message),
            })
          }
          onAnnulla={annulla}
          onRiallinea={riallinea}
        />
      )}
    </div>
  );
}

/** Un'immagine dell'insegna: com'è, cambiarla o toglierla. */
function SceltaImmagine({
  nome,
  immagine,
  senza,
  onCambia,
}: {
  nome: "Logo" | "Firma";
  immagine: ImmagineCaricata | null;
  /** Che cosa succede quando manca. */
  senza: string;
  onCambia: (immagine: ImmagineCaricata | null) => void;
}) {
  const oggetto = nome === "Logo" ? "il logo" : "la firma";
  return (
    <div>
      <p className="mb-2">{nome}</p>
      <div className="flex flex-wrap items-center gap-4">
        {immagine && (
          <div className="flex h-20 w-40 items-center justify-center rounded-control border border-slate-200 bg-bianco p-2">
            <img src={percorsoFoto(immagine.guid, 320)} alt={`${nome}, com'è adesso`} className="max-h-full max-w-full object-contain" />
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap gap-2">
            <CaricaImmagine etichetta={`${immagine ? "Cambia" : "Carica"} ${oggetto}`} icona="Upload" onCaricata={onCambia} />
            {immagine && (
              <Button type="button" variant="outline-secondary" size="sm" onClick={() => onCambia(null)}>
                <Lucide icon="X" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
                Togli {oggetto}
              </Button>
            )}
          </div>
          <p className="text-xs text-slate-500">{immagine ? "" : `${senza} `}PNG, JPEG o WebP, fino a 10 MB.</p>
        </div>
      </div>
    </div>
  );
}

interface SceltaFontProps {
  valore: FontSito;
  font: readonly FontSito[];
  onChange: (font: FontSito) => void;
  id?: string;
  "aria-describedby"?: string;
}

const SceltaFont = ({ valore, font, onChange, ...attributi }: SceltaFontProps) => (
  <FormSelect {...attributi} value={valore} onChange={evento => onChange(evento.target.value as FontSito)}>
    {font.map(nome => (
      <option key={nome} value={nome}>
        {nome}
      </option>
    ))}
  </FormSelect>
);
