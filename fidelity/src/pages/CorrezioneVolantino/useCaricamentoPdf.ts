import { useSocket } from "@/hooks/useSocket";
import { annullaCaricamento, avviaCaricamento, completaCaricamento, leggiCaricamento, leggiUltimoCaricamento } from "@/query/correzioneVolantino";
import { decodificaPayloadSocket } from "@/utils/importPuntiVendita";
import { useCallback, useEffect, useRef, useState } from "react";
import { nomeFileValido, stessoFile } from "../../../lib/correzioneVolantino/caricamento";
import { eventoCaricamentoPdf, type StatoCaricamentoPdf } from "../../../lib/correzioneVolantino/tipi";
import { InvioAParti, type AvanzamentoInvio, type InviaParte } from "./caricamentoAParti";
import { controllaFilePdf } from "./filePdf";
import { inviaParteXhr } from "./inviaParteXhr";

/**
 * Il caricamento del PDF nuovo del volantino (spec correzione-volantino): sceglie il file, riprende
 * quello lasciato a metà (anche dopo una ricarica della pagina, scegliendo di nuovo lo stesso file),
 * manda le parti con InvioAParti e poi segue il server che lo manda a Olimpo (fase invio), con gli
 * eventi socket e, se non arrivano, rileggendo lo stato ogni pochi secondi.
 */

/** Ogni quanto si rilegge lo stato durante l'invio a Olimpo, se gli eventi socket non arrivano. */
export const INTERVALLO_RILETTURA_MS = 2000;

/** Le fasi del server che la pagina mostra; confermato e annullato sono chiusi. */
const FASI_APERTE = new Set<StatoCaricamentoPdf["fase"]>(["caricamento", "invio", "pronto", "errore"]);

const messaggioDi = (errore: unknown, ripiego: string): string =>
  errore instanceof Error && errore.message ? errore.message : ripiego;

export interface CaricamentoPdf {
  /** L'ultimo caricamento dell'utente per il volantino, se è ancora aperto. */
  caricamento: StatoCaricamentoPdf | null;
  /** L'invio delle parti da questa pagina; null se non è partito (o dopo una ricarica della pagina). */
  invio: AvanzamentoInvio | null;
  errore: string | null;
  /** Si prepara o si chiude il caricamento sul server (prima e dopo l'invio delle parti). */
  occupato: boolean;
  scegliFile: (file: File) => Promise<void>;
  pausa: () => void;
  riprendi: () => void;
  /** Annulla il caricamento in corso, o scarta il PDF pronto: le parti e il file sul server si cancellano. */
  annulla: () => Promise<void>;
  /** Il caricamento è stato confermato (sostituzione fatta): la pagina non lo mostra più. */
  chiudi: () => void;
}

export function useCaricamentoPdf(idKit: string, inviaParte: InviaParte = inviaParteXhr): CaricamentoPdf {
  const socket = useSocket();
  const [caricamento, setCaricamento] = useState<StatoCaricamentoPdf | null>(null);
  const [invio, setInvio] = useState<AvanzamentoInvio | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  const [occupato, setOccupato] = useState(false);
  const motore = useRef<InvioAParti | null>(null);
  const montato = useRef(true);

  useEffect(() => {
    montato.current = true;
    return () => {
      montato.current = false;
      // Lasciando la pagina l'invio si ferma: si riprende scegliendo di nuovo lo stesso file
      motore.current?.pausa();
    };
  }, []);

  // All'apertura: il caricamento lasciato a metà o pronto da confermare
  useEffect(() => {
    if (!idKit) return;
    let attivo = true;
    leggiUltimoCaricamento(idKit)
      .then(stato => {
        if (attivo && !motore.current) setCaricamento(stato && FASI_APERTE.has(stato.fase) ? stato : null);
      })
      .catch(() => undefined);
    return () => {
      attivo = false;
    };
  }, [idKit]);

  const mandaParti = useCallback(async (invioAParti: InvioAParti) => {
    setErrore(null);
    const fase = await invioAParti.avvia();
    if (fase !== "completato" || motore.current !== invioAParti || !montato.current) return;
    setOccupato(true);
    try {
      const stato = await completaCaricamento(invioAParti.idCaricamento);
      if (!montato.current) return;
      motore.current = null;
      setInvio(null);
      setCaricamento(stato);
    } catch (e) {
      if (montato.current) setErrore(messaggioDi(e, "Il PDF caricato non è stato preparato"));
    } finally {
      if (montato.current) setOccupato(false);
    }
  }, []);

  const scegliFile = useCallback(
    async (file: File) => {
      setErrore(null);
      // Nome, dimensione e i primi byte ("%PDF-") prima di mandare qualunque parte
      const problema = await controllaFilePdf(file);
      if (!montato.current) return;
      if (problema) {
        setErrore(problema);
        return;
      }
      const nomeFile = nomeFileValido(file.name) as string;
      const descrizione = { nomeFile, dimensione: file.size, ultimaModifica: file.lastModified };
      motore.current?.pausa();
      motore.current = null;
      setInvio(null);
      setOccupato(true);
      let stato: StatoCaricamentoPdf;
      try {
        // Lo stesso file lasciato a metà riparte dalle parti mancanti; il server riconosce anche lui lo stesso file
        const ultimo = await leggiUltimoCaricamento(idKit);
        stato = ultimo && ultimo.fase === "caricamento" && stessoFile(ultimo, descrizione) ? ultimo : await avviaCaricamento({ idKit, ...descrizione });
      } catch (e) {
        if (montato.current) {
          setErrore(messaggioDi(e, "Il caricamento non è partito"));
          setOccupato(false);
        }
        return;
      }
      if (!montato.current) return;
      setOccupato(false);
      setCaricamento(stato);
      if (stato.fase !== "caricamento") return;
      const invioAParti = new InvioAParti({
        id: stato.id,
        file,
        dimensione: stato.dimensione,
        dimensioneParte: stato.dimensioneParte,
        parti: stato.parti,
        ricevute: stato.ricevute,
        inviaParte,
        onAvanzamento: avanzamento => {
          if (montato.current && motore.current === invioAParti) setInvio(avanzamento);
        },
      });
      motore.current = invioAParti;
      setInvio(invioAParti.avanzamento);
      await mandaParti(invioAParti);
    },
    [idKit, inviaParte, mandaParti]
  );

  const pausa = useCallback(() => motore.current?.pausa(), []);

  const riprendi = useCallback(() => {
    if (motore.current) void mandaParti(motore.current);
  }, [mandaParti]);

  const annulla = useCallback(async () => {
    motore.current?.annulla();
    motore.current = null;
    setInvio(null);
    setErrore(null);
    const id = caricamento?.id;
    if (!id) {
      setCaricamento(null);
      return;
    }
    setOccupato(true);
    try {
      await annullaCaricamento(id);
      if (montato.current) setCaricamento(null);
    } catch (e) {
      if (montato.current) setErrore(messaggioDi(e, "Il caricamento non è stato annullato"));
    } finally {
      if (montato.current) setOccupato(false);
    }
  }, [caricamento?.id]);

  const chiudi = useCallback(() => {
    motore.current = null;
    setInvio(null);
    setErrore(null);
    setCaricamento(null);
  }, []);

  // Fase invio: il server manda il file a Olimpo e ne dice l'avanzamento
  const idCaricamento = caricamento?.id ?? null;
  const inInvio = caricamento?.fase === "invio";
  useEffect(() => {
    if (!idCaricamento || !inInvio) return;
    let attivo = true;
    const aggiorna = (dato: unknown) => {
      const nuovo = decodificaPayloadSocket<Partial<StatoCaricamentoPdf> | null>(dato);
      if (!attivo || !nuovo || typeof nuovo !== "object") return;
      setCaricamento(precedente => (precedente && precedente.id === idCaricamento ? { ...precedente, ...nuovo } : precedente));
    };
    const rileggi = () => {
      leggiCaricamento(idCaricamento)
        .then(stato => {
          if (attivo) setCaricamento(precedente => (precedente && precedente.id === idCaricamento ? stato : precedente));
        })
        .catch(() => undefined);
    };
    const progresso = eventoCaricamentoPdf(idCaricamento, "progress");
    const fine = eventoCaricamentoPdf(idCaricamento, "complete");
    socket?.on(progresso, aggiorna);
    socket?.on(fine, aggiorna);
    socket?.on("connect", rileggi);
    const timer = setInterval(rileggi, INTERVALLO_RILETTURA_MS);
    return () => {
      attivo = false;
      clearInterval(timer);
      socket?.off(progresso, aggiorna);
      socket?.off(fine, aggiorna);
      socket?.off("connect", rileggi);
    };
  }, [socket, idCaricamento, inInvio]);

  return { caricamento, invio, errore, occupato, scegliFile, pausa, riprendi, annulla, chiudi };
}
