import type { EventoDelGiorno, FaseRiga, RigaLineaDelTempo, VoceLegendaLineaDelTempo } from "@/components/LineaDelTempo";
import { formatNumero } from "@/utils/format";
import type { ReactNode } from "react";
import { giorniFra, giornoBreve, periodoBreve } from "../../../lib/pianificazione/lineaDelTempo";
import type { DatePromo } from "../../../lib/pianificazione/modificheDate";
import { fasiPromo, type PromoPianificazione } from "../../../lib/pianificazione/pianificazione";
import type { KitAvanzamento } from "../../../lib/produzione/avanzamento";

/*
 * Regole della pagina Pianificazione promo (spec avanzamento-produzione, "Pianificazione delle
 * promo"): ogni promozione è una riga con le sue fasi sulla linea del tempo, cioè la lavorazione
 * dalla registrazione alla consegna, la consegna dei materiali, la visibilità anticipata e la validità.
 */

export const LEGENDA_PIANIFICAZIONE: VoceLegendaLineaDelTempo[] = [
  { segno: "lavorazione", etichetta: "In lavorazione, dalla registrazione alla consegna" },
  { segno: "consegna", etichetta: "Consegna dei materiali" },
  { segno: "consegna-allarme", etichetta: "Consegna in ritardo" },
  { segno: "visibilita", etichetta: "Visibile in anticipo" },
  { segno: "validita", etichetta: "Valida" },
];

const giorni = (numero: number) => (numero === 1 ? "1 giorno" : `${formatNumero(numero)} giorni`);

/** La promozione con le date da disegnare (quelle spostate e non ancora salvate, se ce ne sono). */
export function conDate(promo: PromoPianificazione, date: DatePromo, oggi: string): PromoPianificazione {
  if (date.dal === promo.dal && date.al === promo.al && date.consegna === promo.consegna && date.visibileDal === promo.visibileDal) return promo;
  const giorniAllaConsegna = date.consegna === promo.consegna ? promo.giorniAllaConsegna : date.consegna ? giorniFra(oggi, date.consegna) : null;
  return { ...promo, dal: date.dal, al: date.al, consegna: date.consegna, visibileDal: date.visibileDal, giorniAllaConsegna };
}

/**
 * La consegna dei materiali a parole: "In ritardo di 3 giorni" per una promozione In ritardo,
 * altrimenti il giorno e quanto manca.
 */
export function testoConsegna(promo: PromoPianificazione): { testo: string; allarme: boolean } {
  const { consegna } = fasiPromo(promo);
  if (!consegna) return { testo: "Senza data di consegna", allarme: false };
  if (consegna.ritardo !== null) return { testo: `In ritardo di ${giorni(consegna.ritardo)}, consegna il ${giornoBreve(consegna.giorno)}`, allarme: true };
  const mancano = promo.giorniAllaConsegna;
  if (mancano === 0) return { testo: "Consegna oggi", allarme: false };
  if (mancano !== null && mancano > 0) return { testo: `Consegna il ${giornoBreve(consegna.giorno)}, tra ${giorni(mancano)}`, allarme: false };
  return { testo: `Consegna il ${giornoBreve(consegna.giorno)}`, allarme: false };
}

/** "12 kit, 5 pubblicati", "1 kit, nessuno pubblicato", "Nessun kit". */
export function testoKit(kit: readonly Pick<KitAvanzamento, "stato">[]): string {
  if (kit.length === 0) return "Nessun kit";
  const pubblicati = kit.filter(k => k.stato === "PUBBLICATO").length;
  const quanti = `${formatNumero(kit.length)} kit`;
  if (pubblicati === kit.length) return `${quanti}, tutti pubblicati`;
  return `${quanti}, ${pubblicati === 0 ? "nessuno pubblicato" : `${formatNumero(pubblicati)} pubblicati`}`;
}

/** Le fasi della promozione a parole, per le tecnologie assistive. */
export function descrizioneFasi(promo: PromoPianificazione): string {
  const fasi = fasiPromo(promo);
  return [
    `Valida ${periodoBreve(fasi.validita.dal, fasi.validita.al)}`,
    fasi.visibilita && `visibile dal ${giornoBreve(fasi.visibilita.dal)}`,
    fasi.lavorazione && `in lavorazione dal ${giornoBreve(fasi.lavorazione.dal)}`,
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * La riga di una promozione: le fasi sulla barra, la consegna come rombo (rosso se in ritardo); il
 * nome e la barra aprono il dettaglio a lato. Con `prima` (le date salvate, quando quelle disegnate
 * sono cambiate) restano anche le date di partenza, tratteggiate.
 */
export function rigaPianificazione(promo: PromoPianificazione, sottotitolo: ReactNode, modificata = false, prima: DatePromo | null = null): RigaLineaDelTempo {
  const fasi = fasiPromo(promo);
  const righeFasi: FaseRiga[] = [];
  if (fasi.lavorazione) righeFasi.push({ tipo: "lavorazione", ...fasi.lavorazione, etichetta: "In lavorazione" });
  if (fasi.visibilita) righeFasi.push({ tipo: "visibilita", ...fasi.visibilita, etichetta: "Visibile in anticipo" });
  righeFasi.push({ tipo: "validita", ...fasi.validita, etichetta: "Valida" });

  return {
    id: promo.id,
    titolo: promo.nome || "Promozione senza nome",
    sottotitolo,
    descrizione: descrizioneFasi(promo),
    fasi: righeFasi,
    punti: fasi.consegna
      ? [
          {
            giorno: fasi.consegna.giorno,
            etichetta: fasi.consegna.ritardo !== null ? `Consegna, in ritardo di ${giorni(fasi.consegna.ritardo)}` : "Consegna dei materiali",
            allarme: fasi.consegna.ritardo !== null,
          },
        ]
      : [],
    modificata,
    prima: prima && { dal: prima.dal, al: prima.al, consegna: prima.consegna },
  };
}

/** Cosa succede nel giorno a ogni promozione: consegna, visibilità anticipata o validità. */
export function eventiDelGiorno(promozioni: readonly PromoPianificazione[], giorno: string): EventoDelGiorno[] {
  const eventi: EventoDelGiorno[] = [];
  for (const promo of promozioni) {
    const fasi = fasiPromo(promo);
    const nome = promo.nome || "Promozione senza nome";
    if (fasi.consegna?.giorno === giorno) {
      eventi.push({ id: promo.id, nome, cosa: fasi.consegna.ritardo !== null ? "Consegna in ritardo" : "Consegna dei materiali", allarme: fasi.consegna.ritardo !== null });
    }
    if (fasi.validita.dal <= giorno && giorno <= fasi.validita.al) eventi.push({ id: promo.id, nome, cosa: "Valida" });
    else if (fasi.visibilita && fasi.visibilita.dal <= giorno && giorno <= fasi.visibilita.al) eventi.push({ id: promo.id, nome, cosa: "Visibile in anticipo" });
  }
  return eventi;
}
