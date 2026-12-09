import { describe, expect, it } from "vitest";
import type { RispostaInterfaccia } from "../../../utils/paginaInterfacciaApi";
import { paginaStoriaReferenza } from "../interfacciaStoriaReferenza";

// Spec api-per-gdo, "Interfaccia dimostrativa a richiesta": la pagina di storia_referenza, scritta dalle righe
// come escono nel JSON.

type Riga = Record<string, unknown>;
const EAN = "8003170050884";
const FOTO = "data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoEAAQAAsBMJaQAA3AA/vAnAAA=";
const ALTRA_FOTO = "data:image/webp;base64,QUxUUkFGT1RP";

/** Una riga di storia_referenza come esce nel JSON, con i campi del catalogo. */
const riga = (n: number, dal: string, al: string, parziale: Riga = {}): Riga => ({
  id: `box-${n}`, ean: EAN, pilota: true, codice_referenza: "R100", nome: "Olio extravergine", marca: "Sapori", formato: "1 l", gusto: null,
  prezzo_referenza: 5.49, periodo: "storico",
  promozione: { id: `p${n}`, nome: `Promozione ${n}`, codice_iniziativa: `P${n}`, valida_dal: dal, valida_al: al },
  volantino: { id: `v${n}`, codice: `VOL${n}`, nome: "Superstore Emilia" },
  area: { id: "a1", nome: "Emilia" }, canale: { id: "c1", nome: "Superstore" },
  pagina: n + 1, codice_box: `B${n}`, prodotti_nel_box: 1,
  prezzo: 5.49, prezzo_barrato: 7.99, sconto_percentuale: 31.29, prezzo_al_kg: null, punti: null, sottocosto: false, meccanica: "sconto",
  reparto: { codice: "24", nome: "Dispensa" }, linea: null, spazio_percentuale: 4.5, posizione: null,
  immagine: `https://fidelity.test/olimpo/foto/${n}`, immagine_base64: FOTO,
  ...parziale,
});

const risposta = (dati: Riga[], parziale: Partial<RispostaInterfaccia> = {}): RispostaInterfaccia => ({
  dato: "storia_referenza", parametri: { ean: EAN }, dati, pagina: 1, righe_per_pagina: 100, totale: dati.length, totale_pagine: dati.length > 0 ? 1 : 0,
  aggiornato_il: "2026-12-09T11:30:00.000Z", prova: false, ...parziale,
});

/** Tre apparizioni, arrivate non in ordine di tempo: la più vecchia è la 1. */
const TRE = [
  riga(2, "2026-06-01", "2026-06-14", { prezzo: 4.99, sconto_percentuale: 37.57, meccanica: "fidelity", sottocosto: true }),
  riga(1, "2025-10-09", "2025-10-22", { periodo: "storico" }),
  riga(3, "2026-12-01", "2026-12-14", { prezzo: 5.29, prezzo_barrato: null, sconto_percentuale: null, periodo: "attivi", immagine_base64: ALTRA_FOTO }),
];

const tbody = (html: string) => html.slice(html.indexOf("<tbody>"), html.indexOf("</tbody>"));

describe("pagina dimostrativa di storia_referenza", () => {
  it("è un documento HTML autonomo, in italiano, che non esegue script", () => {
    const html = paginaStoriaReferenza(risposta(TRE));

    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(html).toContain('<html lang="it">');
    expect(html).toContain("<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src data:");
    expect(html).not.toMatch(/<script|javascript:|\son[a-z]+=/i);
    expect(html).not.toMatch(/<link|@import|https?:\/\/[^"]*\.(css|js)/i);
  });

  it("in testa la referenza: foto, nome, marca, formato, EAN e codice, dalla riga più recente", () => {
    const html = paginaStoriaReferenza(risposta(TRE));

    expect(html).toContain("<title>Olio extravergine, storia nei volantini</title>");
    expect(html).toContain("<h1>Olio extravergine</h1>");
    expect(html).toContain("Sapori, 1 l");
    expect(html).toContain(`EAN ${EAN}, codice R100`);
    // La foto della riga più recente (la 3), in base64
    expect(html).toContain(`<img class="foto-grande" src="${ALTRA_FOTO}"`);
  });

  it("i numeri della storia: apparizioni, volantini, promozioni, prezzi, sconto medio, sottocosto, periodo e meccaniche", () => {
    const html = paginaStoriaReferenza(risposta(TRE));

    expect(html).toMatch(/Apparizioni<\/p><p class="valore numeri">3<\/p><p class="terziario">in 3 volantini di 3 promozioni/);
    // Il prezzo più recente è quello della promozione che inizia più tardi
    expect(html).toMatch(/Prezzo più recente<\/p><p class="valore numeri">5,29\s€<\/p><p class="terziario">Promozione 3, dal 01\/12\/2026/);
    expect(html).toMatch(/Prezzo più basso e più alto<\/p><p class="valore numeri">4,99\s€ - 5,49\s€/);
    // Sconto medio delle righe che hanno uno sconto: (31,29 + 37,57) / 2
    expect(html).toMatch(/Sconto medio<\/p><p class="valore numeri">34,4 %<\/p><p class="terziario">in sottocosto 1 volta/);
    expect(html).toContain("Dal 09/10/2025 al 14/12/2026.");
    expect(html).toContain("Meccaniche: sconto 2 volte, fidelity 1 volta.");
  });

  it("il grafico ha un punto per apparizione, ciascuno con i suoi dettagli, e il prezzo barrato dove c'è", () => {
    const html = paginaStoriaReferenza(risposta(TRE));

    expect(html.match(/<g class="punto">/g)).toHaveLength(3);
    expect(html.match(/<circle class="barrato"/g)).toHaveLength(2 + 1); // due punti e la legenda
    expect(html).toContain("<title>Promozione 1, 09/10/2025 - 22/10/2025\nSuperstore Emilia, pagina 2\nPrezzo 5,49");
    expect(html).toMatch(/role="img" aria-label="Prezzo nel tempo: 3 apparizioni dal 09\/10\/2025/);
    expect(html).toContain("Validità della promozione");
  });

  it("l'elenco va dalla più vecchia alla più recente, con periodo, volantino, pagina, prezzi, sconto, meccanica e sottocosto", () => {
    const corpo = tbody(paginaStoriaReferenza(risposta(TRE)));
    const posizioni = ["Promozione 1", "Promozione 2", "Promozione 3"].map(nome => corpo.indexOf(nome));

    expect(posizioni.every(p => p >= 0)).toBe(true);
    expect([...posizioni].sort((a, b) => a - b)).toEqual(posizioni);
    expect(corpo.match(/<tr>/g)).toHaveLength(3);
    expect(corpo).toContain("09/10/2025 - 22/10/2025");
    expect(corpo).toContain('<span class="etichetta accento">In corso</span>');
    expect(corpo).toContain("VOL1, Superstore, Emilia");
    expect(corpo).toContain('<span class="etichetta accento">Sottocosto</span>');
    expect(corpo).toMatch(/7,99\s€/);
    expect(corpo).toContain("37,6 %");
    expect(corpo).toContain("<td>fidelity</td>");
  });

  it("una referenza che non è la pilota lo dice, e il prezzo della referenza diverso da quello del box si vede", () => {
    const corpo = tbody(paginaStoriaReferenza(risposta([riga(1, "2026-01-01", "2026-01-10", { pilota: false, prezzo: 2.05, prezzo_referenza: 1.99 })])));

    expect(corpo).toContain("Nel box di un altro prodotto");
    expect(corpo).toMatch(/referenza 1,99\s€/);
  });

  it("ogni foto diversa entra una volta sola, come stile, anche se è in tante righe", () => {
    const righe = Array.from({ length: 12 }, (_, i) => riga(i + 1, `2026-0${(i % 9) + 1}-01`, `2026-0${(i % 9) + 1}-10`));
    const html = paginaStoriaReferenza(risposta(righe));

    // Una volta nella testata e una nello stile
    expect(html.split(FOTO).length - 1).toBe(2);
    expect(tbody(html).match(/<span class="foto f0"/g)).toHaveLength(12);
  });

  it("una foto che non è un'immagine in base64 non entra nella pagina", () => {
    const html = paginaStoriaReferenza(risposta([riga(1, "2026-01-01", "2026-01-10", { immagine_base64: "https://altrove.test/foto.jpg\");}body{display:none" })]));

    expect(html).not.toContain("altrove.test");
    expect(html).toContain('class="foto-grande vuota"');
  });

  it("i testi che vengono dai dati non diventano HTML", () => {
    const html = paginaStoriaReferenza(risposta([riga(1, "2026-01-01", "2026-01-10", { nome: "<b>Olio \"buono\"</b>", meccanica: "<img src=x>" })]));

    expect(html).toContain("&lt;b&gt;Olio &quot;buono&quot;&lt;/b&gt;");
    expect(html).toContain("&lt;img src=x&gt;");
    expect(html).not.toContain("<b>Olio");
  });

  it("le apparizioni senza prezzo o senza date restano nell'elenco ma non nel grafico, e la pagina lo dice", () => {
    const html = paginaStoriaReferenza(risposta([
      riga(1, "2026-01-01", "2026-01-10"),
      riga(2, "2026-02-01", "2026-02-10", { prezzo: null }),
    ]));

    expect(html.match(/<g class="punto">/g)).toHaveLength(1);
    expect(html).toContain("Un'apparizione senza prezzo o senza date non è nel grafico");
    expect(tbody(html).match(/<tr>/g)).toHaveLength(2);
  });

  it("con pochi campi chiesti la pagina mostra quello che c'è", () => {
    const html = paginaStoriaReferenza(risposta([{ nome: "Olio extravergine" }, { nome: "Olio extravergine" }]));

    expect(html).toContain("<h1>Olio extravergine</h1>");
    expect(html).toContain("Nessuna apparizione ha un prezzo e le date della promozione.");
    expect(html).toContain(`EAN ${EAN}`);
  });

  it("senza righe dice che l'EAN non compare, anche nell'intervallo chiesto", () => {
    expect(paginaStoriaReferenza(risposta([]))).toContain(`Questo EAN non compare in nessun volantino pubblicato.`);
    const conDate = paginaStoriaReferenza(risposta([], { parametri: { ean: EAN, dal: "2026-01-01" } }));
    expect(conDate).toContain(`<h1>EAN ${EAN}</h1>`);
    expect(conDate).toContain("nell&#39;intervallo chiesto (dal 2026-01-01)");
    expect(conDate).not.toContain('<g class="punto">');
  });

  it("il piede dice quali righe si vedono, quando sono state lette e come vedere le altre", () => {
    const html = paginaStoriaReferenza(risposta(TRE, { pagina: 2, righe_per_pagina: 3, totale: 8, totale_pagine: 3 }));

    expect(html).toContain("Righe 4-6 di 8, lette il 09/12/2026, 12:30.");
    expect(html).toContain("Questa è la pagina 2 di 3");
    expect(html).toContain("senza <code>interfaccia=true</code> risponde con le righe in JSON");
  });

  it("con una chiave di prova la pagina dice che i dati sono d'esempio", () => {
    expect(paginaStoriaReferenza(risposta(TRE, { prova: true }))).toContain("Dati d'esempio: la chiamata usa una chiave di prova.");
    expect(paginaStoriaReferenza(risposta(TRE))).not.toContain("chiave di prova");
  });

  it("i testi della pagina non hanno caratteri tipografici", () => {
    const html = paginaStoriaReferenza(risposta(TRE));
    expect(html).not.toMatch(/[·…—–«»“”‘’•→←↔↑↓×−÷≥≤≠]/u);
  });
});
