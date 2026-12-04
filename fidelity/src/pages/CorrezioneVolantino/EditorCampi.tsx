import Alert from "@/components/Base/Alert";
import Button from "@/components/Base/Button";
import { FormInput, FormSelect, FormTextarea } from "@/components/Base/Form";
import IconButton from "@/components/Base/IconButton";
import Lucide from "@/components/Base/Lucide";
import Segmenti from "@/components/Base/Segmenti";
import Sezione from "@/components/Base/Sezione";
import { eConflitto, useAnteprimaLettura, useSalvaCampi } from "@/query/correzioneVolantino";
import { formatNumero } from "@/utils/format";
import { twMerge } from "@/utils/twMerge";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { urlFotoOlimpo } from "../../../lib/olimpo/url";
import type { CampiReferenza, CampoLettura, ReferenzaDaCorreggere } from "../../../lib/correzioneVolantino/tipi";
import {
  bozzaDaCampi,
  datoCambiato,
  FONTE_FOTO,
  FONTE_GRUPPO,
  FONTE_MECCANICA,
  fonteDato,
  fonteVoce,
  fraLeFonti,
  modificheDellaBozza,
  nessunaModifica,
  numeroModifiche,
  problemaDellaBozza,
  voceCambiata,
  type BozzaCampi,
  type VoceCompilata,
  type VoceDato,
} from "./bozzaCampi";
import { contieneTesto, schedaDelleFonti, type SchedaCampi } from "./fontiLeggibili";
import { ETICHETTA_LETTURA, LetturaAnteprima } from "./LetturaAnteprima";
import { PuntoDaSalvare } from "./PuntoDaSalvare";
import { useEsito } from "./useEsito";

/** L'anteprima della lettura parte quando si smette di scrivere per tanto. */
const ATTESA_ANTEPRIMA_MS = 400;

/** Il valore dopo `ms` senza cambi: le richieste partono quando si smette di scrivere. */
function useRitardato<T>(valore: T, ms: number): T {
  const [ritardato, setRitardato] = useState(valore);
  useEffect(() => {
    const timer = setTimeout(() => setRitardato(valore), ms);
    return () => clearTimeout(timer);
  }, [valore, ms]);
  return ritardato;
}

/** I campi da cui viene il valore della lettura sotto il puntatore. */
const CLASSE_EVIDENZA = "bg-amber-50 ring-1 ring-amber-300 dark:bg-amber-500/10";

function CampoValore({ voce, onTesto }: { voce: VoceDato; onTesto: (testo: string) => void }) {
  const etichetta = `Valore di ${voce.chiave || "campo nuovo"}`;
  if (voce.tipo === "complesso") {
    return (
      <pre aria-label={etichetta} className="max-h-40 overflow-auto rounded-control bg-slate-50 p-2 text-2xs text-slate-600 dark:bg-darkmode-800 dark:text-slate-300">
        {voce.testo}
      </pre>
    );
  }
  if (voce.tipo === "booleano") {
    return (
      <FormSelect formSelectSize="sm" aria-label={etichetta} value={voce.testo} disabled={voce.rimossa} onChange={evento => onTesto(evento.target.value)}>
        <option value="true">Sì</option>
        <option value="false">No</option>
      </FormSelect>
    );
  }
  if (voce.testo.length > 60 || voce.testo.includes("\n")) {
    return <FormTextarea formTextareaSize="sm" rows={3} aria-label={etichetta} value={voce.testo} disabled={voce.rimossa} onChange={evento => onTesto(evento.target.value)} />;
  }
  return (
    <FormInput
      formInputSize="sm"
      aria-label={etichetta}
      inputMode={voce.tipo === "numero" ? "decimal" : undefined}
      value={voce.testo}
      disabled={voce.rimossa}
      onChange={evento => onTesto(evento.target.value)}
    />
  );
}

function etichettaVoce(voce: VoceCompilata, posto: number): string {
  return voce.label_name || voce.paragraph_name || `Testo ${posto + 1}`;
}

/** Titolo di un gruppo dentro una scheda dei campi, con il segno se ha correzioni da salvare. */
function TitoloGruppo({ titolo, cambiato, azioni }: { titolo: string; cambiato?: boolean; azioni?: ReactNode }) {
  return (
    <div className="flex min-h-7 items-center justify-between gap-2">
      <h4 className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-200">
        {titolo}
        {cambiato && <PuntoDaSalvare etichetta="modificato" />}
      </h4>
      {azioni}
    </div>
  );
}

/** Il valore della lettura i cui campi sono mostrati, con le sue fonti. */
interface FiltroFonti {
  campo: CampoLettura;
  fonti: ReadonlySet<string>;
}

interface EditorCampiProps {
  idKit: string;
  riga: ReferenzaDaCorreggere;
  /** Volantino non pubblicato: i campi e la lettura si vedono, niente si cambia. */
  solaLettura?: boolean;
  /** Intestazione del box (nome, dettagli, chiusura): la lettura sta sotto, nella stessa sezione. */
  titolo: ReactNode;
  descrizione?: ReactNode;
  azioni?: ReactNode;
  /** La scelta della riga del box, fra l'intestazione e la lettura. */
  sceltaRiga?: ReactNode;
  /** La sezione della posizione, fra la lettura e i campi. */
  posizione?: ReactNode;
  /** Le eliminazioni, in fondo e lontane dai salvataggi. */
  eliminazioni?: ReactNode;
}

/**
 * Il pannello di una riga del box (spec correzione-volantino, "Campi del box con la lettura
 * aggiornata"), dall'alto: come Fidelity legge il box, la posizione, i campi grezzi divisi in schede
 * (campi dati, testi impaginati, meccanica e foto) con la ricerca, e la barra di salvataggio che
 * resta in vista. Si salva solo ciò che è cambiato. Dalla lettura, "Mostra i campi" filtra l'editor
 * ai campi da cui viene un valore.
 */
export function EditorCampi({ idKit, riga, solaLettura = false, titolo, descrizione, azioni, sceltaRiga, posizione, eliminazioni }: EditorCampiProps) {
  const esito = useEsito();
  const salva = useSalvaCampi(idKit);
  // La riga da cui è partita la bozza: le modifiche si calcolano e si salvano su quella
  const [base, setBase] = useState<{ versione: string; campi: CampiReferenza }>(() => ({ versione: riga.versione, campi: riga.campi }));
  const [bozza, setBozza] = useState<BozzaCampi>(() => bozzaDaCampi(riga.campi));
  const [fonti, setFonti] = useState<ReadonlySet<string>>(() => new Set());
  const [nuovaFoto, setNuovaFoto] = useState("");
  const [scheda, setScheda] = useState<SchedaCampi>("dati");
  const [ricerca, setRicerca] = useState("");
  const [filtro, setFiltro] = useState<FiltroFonti | null>(null);

  const modifiche = useMemo(() => modificheDellaBozza(base.campi, bozza), [base, bozza]);
  const cambiata = !nessunaModifica(modifiche);
  const quante = numeroModifiche(modifiche);
  const problema = problemaDellaBozza(bozza, modifiche);
  const rigaCambiata = riga.versione !== base.versione;

  const riparti = (campi: CampiReferenza, versione: string) => {
    setBase({ versione, campi });
    setBozza(bozzaDaCampi(campi));
  };
  // La riga è cambiata (salvataggio, nuova sincronizzazione, un'altra scheda): senza modifiche in corso si riparte da lì
  if (rigaCambiata && !cambiata) riparti(riga.campi, riga.versione);

  const anteprimaDa = useRitardato(problema ? null : modifiche, ATTESA_ANTEPRIMA_MS);
  const anteprima = useAnteprimaLettura(idKit, riga.id, base.versione, anteprimaDa);
  const inAggiornamento = anteprima.isFetching || (!problema && anteprimaDa !== modifiche);

  const aggiornaDato = (id: string, cambio: Partial<VoceDato>) =>
    setBozza(attuale => ({ ...attuale, dati: attuale.dati.map(voce => (voce.id === id ? { ...voce, ...cambio } : voce)) }));
  const aggiornaVoce = (posto: number, cambio: Partial<VoceCompilata>) =>
    setBozza(attuale => ({ ...attuale, voci: attuale.voci.map((voce, indice) => (indice === posto ? { ...voce, ...cambio } : voce)) }));
  const aggiungiDato = () => {
    // Il campo nuovo deve vedersi: niente filtri che lo nascondano
    setFiltro(null);
    setRicerca("");
    setBozza(attuale => ({
      ...attuale,
      dati: [...attuale.dati, { id: `nuovo-${attuale.dati.length}-${Date.now()}`, chiave: "", esistente: false, tipo: "testo", originale: null, testo: "", rimossa: false }],
    }));
  };
  const togliDato = (voce: VoceDato) =>
    voce.esistente
      ? aggiornaDato(voce.id, { rimossa: !voce.rimossa })
      : setBozza(attuale => ({ ...attuale, dati: attuale.dati.filter(altra => altra.id !== voce.id) }));
  const aggiungiVoce = () => {
    setFiltro(null);
    setRicerca("");
    setBozza(attuale => ({
      ...attuale,
      voci: [...attuale.voci, { indice: null, label_name: "", paragraph_name: "", testoOriginale: "", testo: "", complessa: false }],
    }));
  };
  const aggiungiFoto = () => {
    const guid = nuovaFoto.trim();
    if (!guid) return;
    setBozza(attuale => (attuale.foto.includes(guid) ? attuale : { ...attuale, foto: [...attuale.foto, guid] }));
    setNuovaFoto("");
  };

  const filtra = (campo: CampoLettura, elenco: readonly string[]) => {
    if (filtro?.campo === campo) {
      setFiltro(null);
      return;
    }
    setFiltro({ campo, fonti: new Set(elenco) });
    setRicerca("");
    const destinazione = schedaDelleFonti(elenco);
    if (destinazione) setScheda(destinazione);
  };

  const salvaCampi = () => {
    if (!cambiata || problema) return;
    salva.mutate(
      { idRiga: riga.id, versione: base.versione, modifiche },
      {
        onSuccess: aggiornata => {
          riparti(aggiornata.campi, aggiornata.versione);
          esito.riuscito("Campi salvati");
        },
        onError: errore => esito.fallito("Campi non salvati", errore),
      }
    );
  };

  const evidenziata = (fonte: string) => fraLeFonti(fonti, fonte);
  const gruppo = Array.isArray(riga.campi.group_elements) ? riga.campi.group_elements.length : 0;

  // Le voci che si vedono: quelle del valore scelto nella lettura, o quelle che contengono il testo cercato.
  // Le voci nuove si vedono sempre, finché si scrivono.
  const datiVisibili = bozza.dati.filter(voce => {
    if (!voce.esistente) return true;
    if (filtro) return fraLeFonti(filtro.fonti, fonteDato(voce.chiave));
    return contieneTesto(voce.chiave, ricerca) || contieneTesto(voce.testo, ricerca);
  });
  const vociVisibili = bozza.voci
    .map((voce, posto) => ({ voce, posto }))
    .filter(({ voce, posto }) => {
      if (voce.indice === null) return true;
      if (filtro) return fraLeFonti(filtro.fonti, fonteVoce(voce.indice));
      return contieneTesto(etichettaVoce(voce, posto), ricerca) || contieneTesto(voce.testo, ricerca);
    });
  const meccanicaCambiata = bozza.meccanica !== (typeof base.campi.meccanica === "string" ? base.campi.meccanica : "");
  const fotoCambiate = modifiche.foto !== undefined;
  const datiCambiati = bozza.dati.some(datoCambiato);
  const vociCambiate = bozza.voci.some(voceCambiata);

  return (
    <>
      <Sezione compatta titolo={titolo} descrizione={descrizione} azioni={azioni}>
        <div className="flex flex-col gap-4">
          {sceltaRiga}
          {rigaCambiata && cambiata && (
            <Alert variant="soft-warning" icona="TriangleAlert" titolo="La riga è cambiata nel frattempo" className="px-3 py-2 text-sm">
              <p>Le tue modifiche sono su dati vecchi: ricarica i campi e rifalle.</p>
              <Button size="sm" variant="outline-secondary" className="mt-2" onClick={() => riparti(riga.campi, riga.versione)}>
                Ricarica i campi
              </Button>
            </Alert>
          )}
          <LetturaAnteprima
            lettura={anteprima.data}
            inAggiornamento={inAggiornamento}
            errore={problema ?? (anteprima.isError && !eConflitto(anteprima.error) ? anteprima.error.message || "Anteprima non disponibile" : null)}
            voci={bozza.voci}
            filtro={filtro?.campo ?? null}
            onFiltra={filtra}
            onFonti={elenco => setFonti(new Set(elenco ?? []))}
          />
        </div>
      </Sezione>

      {posizione}

      <Sezione compatta titolo={sceltaRiga ? "Campi della riga" : "Campi"}>
        <div className="flex flex-col gap-4">
          <Segmenti<SchedaCampi>
            etichetta="Campi da mostrare"
            valore={scheda}
            onChange={setScheda}
            opzioni={[
              { valore: "dati", etichetta: "Campi dati", conteggio: bozza.dati.length },
              { valore: "testi", etichetta: "Testi impaginati", conteggio: bozza.voci.length },
              { valore: "altro", etichetta: "Meccanica e foto" },
            ]}
          />

          {scheda !== "altro" &&
            (filtro ? (
              <div className="flex items-center justify-between gap-2 rounded-control bg-slate-50 px-3 py-1.5 text-xs text-slate-600 dark:bg-darkmode-800 dark:text-slate-300">
                <span>
                  Campi di <span className="font-medium text-slate-800 dark:text-slate-100">{ETICHETTA_LETTURA[filtro.campo]}</span>
                </span>
                <IconButton misura="sm" icona="X" etichetta="Mostra tutti i campi" onClick={() => setFiltro(null)} />
              </div>
            ) : (
              <FormInput
                formInputSize="sm"
                type="search"
                aria-label="Cerca un campo"
                placeholder="Cerca un campo"
                value={ricerca}
                onChange={evento => setRicerca(evento.target.value)}
              />
            ))}

          {/* In sola lettura il fieldset disattiva tutti i comandi dei campi */}
          <fieldset disabled={solaLettura} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
            {scheda === "dati" && (
              <div className="flex flex-col gap-2">
                <TitoloGruppo
                  titolo="Campi dati"
                  cambiato={datiCambiati}
                  azioni={
                    !solaLettura && (
                      <Button size="sm" variant="outline-secondary" onClick={aggiungiDato}>
                        <Lucide icon="Plus" aria-hidden="true" className="mr-1 h-3.5 w-3.5" />
                        Aggiungi un campo
                      </Button>
                    )
                  }
                />
                {bozza.dati.length === 0 ? (
                  <p className="text-xs text-slate-500">La riga non ha campi dati.</p>
                ) : datiVisibili.length === 0 ? (
                  <p className="text-xs text-slate-500">{filtro ? "Il valore non viene dai campi dati." : "Nessun campo con questo testo."}</p>
                ) : (
                  <ul className="flex flex-col gap-1" aria-label="Campi dati">
                    {datiVisibili.map(voce => {
                      const cambiato = datoCambiato(voce);
                      return (
                        <li
                          key={voce.id}
                          data-fonte={fonteDato(voce.chiave)}
                          className={twMerge(
                            "grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] items-start gap-2 rounded-control p-1 transition-colors",
                            voce.esistente && evidenziata(fonteDato(voce.chiave)) && CLASSE_EVIDENZA
                          )}
                        >
                          {voce.esistente ? (
                            <span
                              className={twMerge(
                                "flex items-start gap-1.5 pt-1.5 font-mono text-xs text-slate-600 [overflow-wrap:anywhere] dark:text-slate-300",
                                voce.rimossa && "text-slate-400 line-through"
                              )}
                            >
                              <span className="flex h-4 w-1.5 flex-none items-center">{cambiato && <PuntoDaSalvare etichetta="modificato" />}</span>
                              <span className="min-w-0">{voce.chiave}</span>
                            </span>
                          ) : (
                            <FormInput
                              formInputSize="sm"
                              aria-label="Nome del campo nuovo"
                              placeholder="Nome del campo"
                              className="font-mono"
                              value={voce.chiave}
                              onChange={evento => aggiornaDato(voce.id, { chiave: evento.target.value })}
                            />
                          )}
                          <CampoValore voce={voce} onTesto={testo => aggiornaDato(voce.id, { testo })} />
                          {!solaLettura ? (
                            <IconButton
                              misura="sm"
                              icona={voce.rimossa ? "Undo2" : "Trash2"}
                              etichetta={voce.rimossa ? `Rimetti ${voce.chiave}` : `Togli ${voce.chiave || "il campo nuovo"}`}
                              className={voce.rimossa ? undefined : "hover:text-danger"}
                              onClick={() => togliDato(voce)}
                            />
                          ) : (
                            <span aria-hidden="true" className="w-7" />
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            {scheda === "testi" && (
              <div className="flex flex-col gap-2">
                <TitoloGruppo
                  titolo="Testi impaginati"
                  cambiato={vociCambiate}
                  azioni={
                    !solaLettura && (
                      <Button size="sm" variant="outline-secondary" onClick={aggiungiVoce}>
                        <Lucide icon="Plus" aria-hidden="true" className="mr-1 h-3.5 w-3.5" />
                        Aggiungi un testo
                      </Button>
                    )
                  }
                />
                {bozza.voci.length === 0 ? (
                  <p className="text-xs text-slate-500">La riga non ha testi impaginati.</p>
                ) : vociVisibili.length === 0 ? (
                  <p className="text-xs text-slate-500">{filtro ? "Il valore non viene dai testi impaginati." : "Nessun testo con questo nome."}</p>
                ) : (
                  <ul className="flex flex-col gap-2" aria-label="Testi impaginati">
                    {vociVisibili.map(({ voce, posto }) => (
                      <li
                        key={voce.indice ?? `nuova-${posto}`}
                        className={twMerge(
                          "flex flex-col gap-1 rounded-control p-1 transition-colors",
                          voce.indice !== null && evidenziata(fonteVoce(voce.indice)) && CLASSE_EVIDENZA
                        )}
                      >
                        {voce.indice === null ? (
                          <div className="grid grid-cols-2 gap-2">
                            <FormInput
                              formInputSize="sm"
                              aria-label="Nome dell'etichetta"
                              placeholder="Etichetta"
                              value={voce.label_name}
                              onChange={evento => aggiornaVoce(posto, { label_name: evento.target.value })}
                            />
                            <FormInput
                              formInputSize="sm"
                              aria-label="Nome del paragrafo"
                              placeholder="Paragrafo"
                              value={voce.paragraph_name}
                              onChange={evento => aggiornaVoce(posto, { paragraph_name: evento.target.value })}
                            />
                          </div>
                        ) : (
                          <span className="flex items-center gap-1.5 font-mono text-xs text-slate-600 dark:text-slate-300">
                            {voceCambiata(voce) && <PuntoDaSalvare etichetta="modificato" />}
                            {etichettaVoce(voce, posto)}
                          </span>
                        )}
                        {voce.complessa ? (
                          <pre className="max-h-40 overflow-auto rounded-control bg-slate-50 p-2 text-2xs text-slate-600 dark:bg-darkmode-800 dark:text-slate-300">{voce.testo}</pre>
                        ) : (
                          <FormTextarea
                            formTextareaSize="sm"
                            rows={2}
                            aria-label={`Testo di ${etichettaVoce(voce, posto)}`}
                            value={voce.testo}
                            onChange={evento => aggiornaVoce(posto, { testo: evento.target.value })}
                          />
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {scheda === "altro" && (
              <>
                <div className={twMerge("flex flex-col gap-2 rounded-control p-1 transition-colors", evidenziata(FONTE_MECCANICA) && CLASSE_EVIDENZA)}>
                  <TitoloGruppo titolo="Meccanica" cambiato={meccanicaCambiata} />
                  <FormInput
                    formInputSize="sm"
                    aria-label="Meccanica"
                    value={bozza.meccanica}
                    onChange={evento => setBozza(attuale => ({ ...attuale, meccanica: evento.target.value }))}
                  />
                </div>

                <div className={twMerge("flex flex-col gap-2 rounded-control p-1 transition-colors", evidenziata(FONTE_FOTO) && CLASSE_EVIDENZA)}>
                  <TitoloGruppo titolo="Foto" cambiato={fotoCambiate} />
                  {bozza.foto.length > 0 && (
                    <ul className="flex flex-col gap-1.5" aria-label="Foto della riga">
                      {bozza.foto.map(guid => (
                        <li key={guid} className="flex items-center gap-2">
                          <img
                            src={urlFotoOlimpo(guid, { performante: true })}
                            alt=""
                            loading="lazy"
                            className="h-10 w-10 flex-none rounded-control border border-slate-200 object-contain"
                          />
                          <span className="min-w-0 flex-1 font-mono text-2xs text-slate-600 [overflow-wrap:anywhere]">{guid}</span>
                          {!solaLettura && (
                            <IconButton
                              misura="sm"
                              icona="Trash2"
                              etichetta={`Togli la foto ${guid}`}
                              className="hover:text-danger"
                              onClick={() => setBozza(attuale => ({ ...attuale, foto: attuale.foto.filter(altra => altra !== guid) }))}
                            />
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {!solaLettura && (
                    <div className="flex gap-2">
                      <FormInput
                        formInputSize="sm"
                        aria-label="Identificativo Olimpo della foto da aggiungere"
                        placeholder="Identificativo Olimpo della foto"
                        value={nuovaFoto}
                        onChange={evento => setNuovaFoto(evento.target.value)}
                        onKeyDown={evento => {
                          if (evento.key === "Enter") {
                            evento.preventDefault();
                            aggiungiFoto();
                          }
                        }}
                      />
                      <Button size="sm" variant="outline-secondary" disabled={!nuovaFoto.trim()} onClick={aggiungiFoto}>
                        Aggiungi
                      </Button>
                    </div>
                  )}
                </div>

                {gruppo > 0 && (
                  <p className={twMerge("rounded-control p-1 text-xs text-slate-500 transition-colors", evidenziata(FONTE_GRUPPO) && CLASSE_EVIDENZA)}>
                    {gruppo === 1 ? "1 prodotto del gruppo, non si modifica qui" : `${formatNumero(gruppo)} prodotti del gruppo, non si modificano qui`}
                  </p>
                )}
              </>
            )}
          </fieldset>

          {/* La barra resta in fondo alla finestra finché i campi sono in vista: il salvataggio è sempre a portata */}
          {!solaLettura && (
            <div className="sticky bottom-0 z-10 -mx-4 -mb-4 flex flex-wrap items-center gap-2 rounded-b-card border-t border-slate-200 bg-white px-4 py-3 dark:border-darkmode-400 dark:bg-darkmode-600">
              <p className="mr-auto flex min-w-0 items-center gap-2 text-xs" aria-live="polite">
                {cambiata && problema ? (
                  <span className="text-danger">{problema}</span>
                ) : cambiata ? (
                  <>
                    <PuntoDaSalvare etichetta="" />
                    <span className="text-slate-700 dark:text-slate-200">{quante === 1 ? "1 modifica da salvare" : `${formatNumero(quante)} modifiche da salvare`}</span>
                  </>
                ) : (
                  <span className="text-slate-500">Nessuna modifica</span>
                )}
              </p>
              <Button size="sm" variant="outline-secondary" disabled={!cambiata || salva.isPending} onClick={() => riparti(base.campi, base.versione)}>
                Annulla le modifiche
              </Button>
              <Button size="sm" variant="primary" disabled={!cambiata || Boolean(problema) || salva.isPending} loading={salva.isPending} onClick={salvaCampi}>
                <Lucide icon="Save" aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
                Salva i campi
              </Button>
            </div>
          )}
        </div>
      </Sezione>

      {eliminazioni}
    </>
  );
}
