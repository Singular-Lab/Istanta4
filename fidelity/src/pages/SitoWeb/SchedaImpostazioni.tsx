import Alert from "@/components/Base/Alert";
import Button from "@/components/Base/Button";
import { useConferma, type OpzioniConferma } from "@/components/Base/ConfirmDialog";
import CampoData from "@/components/Base/Data/CampoData";
import { FormField, FormInput, FormTextarea } from "@/components/Base/Form";
import Lucide from "@/components/Base/Lucide";
import Sezione from "@/components/Base/Sezione";
import { useNotification } from "@/context/NotificationContext";
import { useSalvaImpostazioniSito } from "@/query/sitoWeb";
import { useEffect, useState } from "react";
import { giornoDiRoma } from "../../../lib/pianificazione/lineaDelTempo";
import { testoGiorno } from "../../../lib/sitoWeb/percorsi";
import type { ImpostazioniDaSalvare, ImpostazioniSito } from "../../../lib/sitoWeb/tipi";
import { LUNGHEZZE_MASSIME, problemaImpostazioni, problemaUrlPubblico } from "../../../lib/sitoWeb/validatori";

/* ---------- Bozza e salvataggio: li usano anche lo stile e i ritocchi ---------- */

const uguali = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Un campo cambiato qui vale per intero: basta dove ognuno è una scelta sola. */
const campoPerCampo = <T extends object>(base: T, mia: T, salvati: T): T =>
  (Object.keys(mia) as Array<keyof T>)
    .filter((campo) => !uguali(base[campo], mia[campo]))
    .reduce((dati, campo) => ({ ...dati, [campo]: mia[campo] }), salvati);

/**
 * Le modifiche non salvate, sopra i dati salvati. I dati si rileggono da soli mentre si scrive: le
 * modifiche restano, e se qualcun altro ha cambiato gli stessi dati `cambiatiDaAltri` lo dice. Con un campo che
 * è un elenco serve `unisci`: il campo intero cancellerebbe quello che un altro ha aggiunto.
 */
export function useBozza<T extends object>(salvati: T, unisci: (base: T, mia: T, salvati: T) => T = campoPerCampo) {
  const [locale, setLocale] = useState<{ base: T; bozza: T } | null>(null);
  const attuale = (dati: typeof locale) => (dati && !uguali(dati.base, dati.bozza) ? dati : { base: salvati, bozza: salvati });
  const { base, bozza } = attuale(locale);
  const modificata = !uguali(base, bozza);

  return {
    /** I dati da cui le modifiche sono partite. */
    base,
    bozza,
    modificata,
    cambiatiDaAltri: modificata && !uguali(base, salvati),
    // Sui dati del momento: un logo finisce di caricarsi quando altri campi possono essere già cambiati
    cambia: (campi: Partial<T>) =>
      setLocale((dati) => {
        const { base: partenza, bozza: scritta } = attuale(dati);
        return { base: partenza, bozza: { ...scritta, ...campi } };
      }),
    /** Le proprie modifiche, sopra i dati nuovi degli altri. */
    riallinea: () => setLocale({ base: salvati, bozza: unisci(base, bozza, salvati) }),
    annulla: () => setLocale(null),
  };
}

interface BarraSalvataggioProps {
  /** Quello che impedisce di salvare. */
  problema: string | null;
  cambiatiDaAltri: boolean;
  inCorso: boolean;
  onSalva: () => void;
  onAnnulla: () => void;
  onRiallinea: () => void;
}

/** In fondo alla scheda finché ci sono modifiche da salvare. */
export function BarraSalvataggio({ problema, cambiatiDaAltri, inCorso, onSalva, onAnnulla, onRiallinea }: BarraSalvataggioProps) {
  // Durante il salvataggio i dati nuovi sono i propri
  const altri = cambiatiDaAltri && !inCorso;
  return (
    <div role="region" aria-label="Modifiche da salvare" className="box sticky bottom-0 z-40 flex flex-col gap-3 px-5 py-3 shadow-overlay sm:flex-row sm:items-center">
      <p aria-live="polite" className={altri || problema ? "min-w-0 flex-1 text-sm text-slate-700" : "min-w-0 flex-1 text-sm font-medium text-slate-800"}>
        {altri ? "Mentre scrivevi un'altra persona ha cambiato questi dati." : (problema ?? "Hai modifiche da salvare.")}
      </p>
      <div className="flex flex-none flex-wrap gap-2">
        <Button type="button" variant="outline-secondary" size="sm" onClick={onAnnulla} disabled={inCorso}>
          {altri ? "Usa i dati nuovi" : "Annulla le modifiche"}
        </Button>
        {altri ? (
          <Button type="button" variant="primary" size="sm" onClick={onRiallinea}>
            Tieni le mie modifiche
          </Button>
        ) : (
          <Button type="button" variant="primary" size="sm" onClick={onSalva} loading={inCorso} disabled={!!problema}>
            Salva
          </Button>
        )}
      </div>
    </div>
  );
}

/* ---------- Impostazioni ---------- */

const campiDa = ({ referente, dataAvvio, urlPubblico, legale }: ImpostazioniSito) => ({
  referente: referente ?? "",
  dataAvvio: dataAvvio ?? "",
  urlPubblico: urlPubblico ?? "",
  ragioneSociale: legale.ragioneSociale,
  privacy: legale.privacy,
  note: legale.note,
});
type Campi = ReturnType<typeof campiDa>;

const corpoDa = (campi: Campi, versione: number): ImpostazioniDaSalvare => ({
  versione,
  referente: campi.referente.trim() || null,
  dataAvvio: campi.dataAvvio || null,
  urlPubblico: campi.urlPubblico.trim() || null,
  legale: { ragioneSociale: campi.ragioneSociale.trim(), privacy: campi.privacy.trim(), note: campi.note.trim() },
});

const requisitiDeiCampi = (campi: Campi) => [
  { nome: "Referente", fatto: campi.referente.trim() !== "" },
  { nome: "Ragione sociale", fatto: campi.ragioneSociale.trim() !== "" },
  { nome: "Informativa privacy", fatto: campi.privacy.trim() !== "" },
  { nome: "Indirizzo pubblico", fatto: problemaUrlPubblico(campi.urlPubblico.trim()) === null },
];

/** Quello che serve prima di poter scegliere la data di avvio. */
export const requisitiAvvio = (impostazioni: ImpostazioniSito) => requisitiDeiCampi(campiDa(impostazioni));

export function VoceFatta({ fatto, children }: { fatto: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2 text-sm text-slate-700">
      <Lucide icon={fatto ? "CircleCheck" : "Circle"} aria-hidden="true" className={fatto ? "mt-0.5 h-4 w-4 flex-none text-success" : "mt-0.5 h-4 w-4 flex-none text-slate-400"} />
      <span className="min-w-0">
        {children} <span className="sr-only">{fatto ? "(fatto)" : "(da fare)"}</span>
      </span>
    </li>
  );
}

/** Senza cliente il sito non si può accendere da nessuna parte. */
export function AvvisoSenzaCliente() {
  return (
    <Alert variant="soft-warning" icona="TriangleAlert" titolo="Il sito non si può ancora attivare">
      Questa installazione di Istanta Web Platform non è collegata a un cliente. Chiedi all'assistenza di collegarla: poi potrai scegliere la data di avvio.
    </Alert>
  );
}

/** La domanda prima di salvare una data di avvio diversa. */
const domandaSullaData = (data: string): OpzioniConferma => {
  if (!data) {
    return {
      title: "Spegnere il sito delle offerte?",
      description: "Gli indirizzi smettono di mostrare le offerte, anche quelli dei QR già stampati.",
      subtitle: null,
      confirmLabel: "Spegni il sito",
    };
  }
  const comune = { subtitle: null, confirmVariant: "primary", icona: "Globe" } as const;
  if (data > giornoDiRoma(new Date())) {
    return {
      ...comune,
      title: `Avviare il sito ${testoGiorno("dal", data)}?`,
      description: "Fino a quel giorno il sito dice solo da quando arrivano le offerte. Poi le offerte sono online e nel vecchio editor WebPliant si può solo leggere.",
      confirmLabel: "Salva la data",
    };
  }
  return {
    ...comune,
    title: "Mettere online il sito adesso?",
    description: "Chiunque potrà vedere le offerte dei volantini sul sito. Nel vecchio editor WebPliant si potrà solo leggere.",
    confirmLabel: "Metti online il sito",
  };
};

interface SchedaImpostazioniProps {
  impostazioni: ImpostazioniSito;
  puoModificare: boolean;
  onModifiche: (daSalvare: boolean) => void;
}

/** Referente, dati legali, indirizzo pubblico e data di avvio. */
export function SchedaImpostazioni({ impostazioni, puoModificare, onModifiche }: SchedaImpostazioniProps) {
  const { notifica } = useNotification();
  const { conferma, dialogoConferma } = useConferma();
  const salva = useSalvaImpostazioniSito();
  const { bozza, base, modificata, cambiatiDaAltri, cambia, riallinea, annulla } = useBozza(campiDa(impostazioni));

  useEffect(() => {
    onModifiche(modificata);
    return () => onModifiche(false);
  }, [modificata, onModifiche]);

  const corpo = corpoDa(bozza, impostazioni.versione);
  const problemaUrl = corpo.urlPubblico ? problemaUrlPubblico(corpo.urlPubblico) : null;
  const requisiti = requisitiDeiCampi(bozza);
  const pronta = requisiti.every(({ fatto }) => fatto);
  const { urlProposto } = impostazioni;

  const salvaTutto = async () => {
    if (bozza.dataAvvio !== base.dataAvvio && !(await conferma(domandaSullaData(bozza.dataAvvio)))) return;
    salva.mutate(corpo, {
      onSuccess: () => {
        annulla();
        notifica.successo("Impostazioni del sito salvate", corpo.dataAvvio ? undefined : "Il sito resta spento finché non scegli la data di avvio.");
      },
      onError: (errore) => notifica.errore("Impostazioni non salvate", errore.message),
    });
  };

  const testo = (campo: Exclude<keyof Campi, "dataAvvio">) => ({
    value: bozza[campo],
    onChange: (evento: { target: { value: string } }) => cambia({ [campo]: evento.target.value }),
  });

  return (
    <div className="flex flex-col gap-6">
      <fieldset disabled={!puoModificare || salva.isPending} className="flex min-w-0 flex-col gap-6">
        <Sezione icona="CalendarClock" titolo="Avvio del sito" descrizione="Da questo giorno le offerte dei volantini sono online.">
          {impostazioni.conCliente ? (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <FormField
                etichetta="Data di avvio"
                aiuto={pronta ? "Senza data il sito resta spento." : "Si può scegliere quando l'elenco qui accanto è completo."}
              >
                {/* Campo nuovo a data salvata: il focus che torna dalla finestra di conferma riaprirebbe il calendario */}
                <CampoData key={base.dataAvvio} value={bozza.dataAvvio} onChange={(dataAvvio) => cambia({ dataAvvio })} disabled={!pronta && !bozza.dataAvvio} />
              </FormField>
              <div>
                <p className="mb-2">Prima servono</p>
                <ul className="space-y-1.5">
                  {requisiti.map(({ nome, fatto }) => (
                    <VoceFatta key={nome} fatto={fatto}>
                      {nome}
                    </VoceFatta>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <AvvisoSenzaCliente />
          )}
        </Sezione>

        <Sezione icona="Globe" titolo="Referente e indirizzo pubblico">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <FormField etichetta="Referente" aiuto={`Chi risponde del sito per ${impostazioni.nomeGdo}. Non compare sul sito.`}>
              <FormInput type="text" maxLength={LUNGHEZZE_MASSIME.referente} {...testo("referente")} />
            </FormField>
            <div>
              <FormField
                etichetta="Indirizzo pubblico"
                errore={problemaUrl}
                aiuto="Il dominio con cui i clienti aprono il sito: lo dà chi gestisce i sistemi. Finisce nei QR e nei motori di ricerca: confermalo quando è quello definitivo, perché i QR stampati non si correggono."
              >
                <FormInput type="url" inputMode="url" placeholder="https://offerte.esempio.it" {...testo("urlPubblico")} />
              </FormField>
              {urlProposto && !bozza.urlPubblico && (
                <Button type="button" variant="outline-secondary" size="sm" className="mt-2 max-w-full" onClick={() => cambia({ urlPubblico: urlProposto })}>
                  <span className="truncate">Usa {urlProposto}</span>
                </Button>
              )}
            </div>
          </div>
        </Sezione>

        <Sezione icona="FileText" titolo="Dati legali" descrizione="Si leggono in fondo a ogni pagina del sito. Falli controllare a chi segue la parte legale.">
          <div className="flex flex-col gap-6">
            <FormField etichetta="Ragione sociale" aiuto="Come va scritta sul sito, con sede e partita IVA.">
              <FormTextarea rows={2} maxLength={LUNGHEZZE_MASSIME.ragioneSociale} {...testo("ragioneSociale")} />
            </FormField>
            <FormField etichetta="Informativa privacy" aiuto="Ha una pagina sua. Il sito non usa cookie e non misura le visite.">
              <FormTextarea rows={10} maxLength={LUNGHEZZE_MASSIME.privacy} {...testo("privacy")} />
            </FormField>
            <FormField etichetta="Note a piè di pagina" aiuto="Per esempio il significato del prezzo barrato, le scorte limitate, le offerte con la carta, gli errori di stampa.">
              <FormTextarea rows={4} maxLength={LUNGHEZZE_MASSIME.noteLegali} {...testo("note")} />
            </FormField>
          </div>
        </Sezione>
      </fieldset>

      {modificata && (
        <BarraSalvataggio
          problema={problemaImpostazioni(corpo)}
          cambiatiDaAltri={cambiatiDaAltri}
          inCorso={salva.isPending}
          onSalva={salvaTutto}
          onAnnulla={annulla}
          onRiallinea={riallinea}
        />
      )}
      {dialogoConferma}
    </div>
  );
}
