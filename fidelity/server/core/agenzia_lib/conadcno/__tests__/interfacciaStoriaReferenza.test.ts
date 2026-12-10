import { describe, expect, it } from "vitest";
import type { RispostaInterfaccia } from "../../../utils/paginaInterfacciaApi";
import { paginaStoriaReferenza } from "../interfacciaStoriaReferenza";

// Spec api-per-gdo, "Interfaccia dimostrativa a richiesta": la pagina di storia_referenza, scritta dalle righe
// come escono nel JSON. In testa il ritaglio del box più recente, l'elenco diviso per promozione con il ritaglio,
// i campi del catalogo e quelli dell'installazione di ogni apparizione.

type Riga = Record<string, unknown>;
const EAN = "8003170050884";
const RITAGLIO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAEB";
const ALTRO_RITAGLIO = "data:image/jpeg;base64,/9j/QUxUUk9SSVRBR0xJTw==";
/** La foto della referenza, che resta in foto_referenza_base64. */
const FOTO = "data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoEAAQAAsBMJaQAA3AA/vAnAAA=";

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
  immagine: `https://fidelity.test/olimpo/materiali/getThumbnailMaterialePdfs?id=pdf-${n}&page=${n + 1}&ritaglio=0.1%2C0.1%2C0.3%2C0.2&lato=1200`,
  immagine_base64: RITAGLIO,
  foto_referenza: `https://fidelity.test/olimpo/foto/${n}`, foto_referenza_base64: FOTO,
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
  riga(3, "2026-12-01", "2026-12-14", { prezzo: 5.29, prezzo_barrato: null, sconto_percentuale: null, periodo: "attivi", immagine_base64: ALTRO_RITAGLIO }),
];

/** L'elenco delle apparizioni, dal suo titolo in giù. */
const elenco = (html: string) => html.slice(html.indexOf("<h2>Apparizioni</h2>"));
/** I blocchi delle promozioni dell'elenco, nell'ordine della pagina. */
const promozioni = (html: string) => elenco(html).split('<section class="promozione">').slice(1);
/** Le schede delle apparizioni, nell'ordine della pagina. */
const schede = (html: string) => elenco(html).split('<article class="apparizione">').slice(1).map(s => s.slice(0, s.indexOf("</article>")));
/** La classe dello stile che porta un'immagine; null se l'immagine non è nello stile. */
const classeDi = (html: string, immagine: string): string | null =>
  new RegExp(String.raw`\.(f\d+)\{background-image:url\("${immagine.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}"\)\}`).exec(html)?.[1] ?? null;
/** Un dato di una scheda come etichetta e valore. */
const dato = (etichetta: string, valore: string) => `<dt>${etichetta}</dt><dd>${valore}</dd>`;

describe("pagina dimostrativa di storia_referenza", () => {
  it("è un documento HTML autonomo, in italiano, che non esegue script", () => {
    const html = paginaStoriaReferenza(risposta(TRE));

    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(html).toContain('<html lang="it">');
    expect(html).toContain("<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src data:");
    expect(html).not.toMatch(/<script|javascript:|\son[a-z]+=/i);
    expect(html).not.toMatch(/<link|@import|https?:\/\/[^"]*\.(css|js)/i);
  });

  it("chiamata direttamente segue il sistema operativo; con data-tema su <html> segue chi la mostra", () => {
    const html = paginaStoriaReferenza(risposta(TRE));

    // L'API non sceglie il tema: lo sceglie la prova di Fidelity
    expect(html).toContain('<html lang="it">');
    expect(html).not.toContain('data-tema="');
    expect(html).toContain("@media (prefers-color-scheme:dark){:root:not([data-tema=chiaro]){color-scheme:dark;--sfondo:#121417;");
    expect(html).toContain(":root[data-tema=scuro]{color-scheme:dark;--sfondo:#121417;");
  });

  it("in testa la referenza: il ritaglio del box più recente, nome, marca, formato, EAN e codice, dalla riga più recente", () => {
    const html = paginaStoriaReferenza(risposta(TRE));

    expect(html).toContain("<title>Olio extravergine, storia nei volantini</title>");
    expect(html).toContain("<h1>Olio extravergine</h1>");
    expect(html).toContain("Sapori, 1 l");
    expect(html).toContain(`EAN ${EAN}, codice R100`);
    // Il ritaglio della riga più recente (la 3), arrivata per ultima ma non in ordine
    const classe = classeDi(html, ALTRO_RITAGLIO);
    expect(classe).not.toBeNull();
    expect(html).toContain(`<span class="foto-grande ${classe}" role="img" aria-label="Il box nel volantino più recente"></span>`);
    // Con i ritagli la foto della referenza non serve
    expect(html).not.toContain(FOTO);
  });

  it("se l'apparizione più recente non ha un ritaglio, in testa c'è quello della più vecchia e la sua scheda non ne ha", () => {
    const html = paginaStoriaReferenza(risposta([
      riga(1, "2026-01-01", "2026-01-10"),
      riga(2, "2026-06-01", "2026-06-10", { immagine: null, immagine_base64: null }),
    ]));

    expect(html).toContain(`<span class="foto-grande ${classeDi(html, RITAGLIO)}" role="img"`);
    const [vecchia, recente] = schede(html);
    expect(vecchia).toContain(`<span class="ritaglio ${classeDi(html, RITAGLIO)}" role="img" aria-label="Il box nel volantino">`);
    expect(recente).toContain("Nessun ritaglio");
    expect(recente).not.toContain('class="ritaglio f');
  });

  it("senza nessun ritaglio in testa c'è la foto della referenza, e le schede non hanno ritaglio", () => {
    const html = paginaStoriaReferenza(risposta([
      riga(1, "2026-01-01", "2026-01-10", { immagine_base64: null }),
      riga(2, "2026-06-01", "2026-06-10", { immagine_base64: null }),
    ]));

    expect(html).toContain(`<span class="foto-grande ${classeDi(html, FOTO)}" role="img" aria-label="Foto della referenza"></span>`);
    expect(schede(html).every(s => s.includes("Nessun ritaglio"))).toBe(true);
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

  it("l'elenco è diviso per promozione, dalla più vecchia, con periodo, date, volantino, pagina, prezzi, sconto, meccanica e sottocosto", () => {
    const html = paginaStoriaReferenza(risposta(TRE));
    const blocchi = promozioni(html);

    expect(blocchi).toHaveLength(3);
    expect(blocchi.map(b => /<h3>([^<]*)<\/h3>/.exec(b)?.[1])).toEqual(["Promozione 1", "Promozione 2", "Promozione 3"]);
    expect(blocchi[0]).toContain("09/10/2025 - 22/10/2025");
    expect(blocchi[0]).toContain('<span class="etichetta">Storico</span>');
    expect(blocchi[0]).toContain("1 apparizione");
    expect(blocchi[2]).toContain('<span class="etichetta accento">In corso</span>');
    const [prima, seconda] = schede(html);
    expect(prima).toContain('<li class="etichetta volantino" title="VOL1">Superstore Emilia, pagina 2</li>');
    expect(prima).toMatch(/<s class="secondario">7,99\s€<\/s>/);
    expect(seconda).toContain('<span class="etichetta accento">Sottocosto</span>');
    expect(seconda).toMatch(/<span class="prezzo-box">4,99\s€<\/span>/);
    expect(seconda).toContain("sconto 37,6 %");
    expect(seconda).toContain(dato("Meccanica", "fidelity"));
  });

  it("nella promozione lo stesso box stampato in più volantini è una scheda sola, con i volantini in piccolo e le aree e i canali", () => {
    const promo1 = { id: "p1", nome: "Promozione 1", codice_iniziativa: "P1", valida_dal: "2026-03-05", valida_al: "2026-03-18" };
    const html = paginaStoriaReferenza(risposta([
      riga(3, "2026-05-01", "2026-05-14"),
      riga(1, "2026-03-05", "2026-03-18", { promozione: promo1, volantino: { id: "v1", codice: "VOL1", nome: "Superstore Emilia" } }),
      riga(2, "2026-03-05", "2026-03-18", { promozione: promo1, volantino: { id: "v2", codice: "VOL2", nome: "Conad Liguria" }, area: { id: "a2", nome: "Liguria" }, canale: { id: "c2", nome: "Conad" } }),
    ]));
    const blocchi = promozioni(html);

    expect(blocchi).toHaveLength(2);
    expect(blocchi[0]).toContain("<h3>Promozione 1</h3>");
    expect(blocchi[0]).toContain("2 apparizioni");
    expect(blocchi[0]).toContain('<p class="terziario aree-canali">Aree: Emilia, Liguria. Canali: Superstore, Conad.</p>');
    expect(blocchi[0].split('<article class="apparizione">')).toHaveLength(2);
    expect(blocchi[0]).toContain('<ul class="volantini" aria-label="I 2 volantini"><li class="etichetta volantino" title="VOL1">Superstore Emilia, pagina 2</li><li class="etichetta volantino" title="VOL2">Conad Liguria, pagina 3</li></ul>');
    expect(blocchi[1]).toContain("<h3>Promozione 3</h3>");
    expect(blocchi[1]).toContain('<p class="terziario aree-canali">Area: Emilia. Canale: Superstore.</p>');
    for (const scheda of schede(html)) {
      expect(scheda).toMatch(/<span class="ritaglio f\d+" role="img" aria-label="Il box nel volantino">/);
      expect(scheda).toContain(dato("Nome", "Olio extravergine"));
      expect(scheda).toContain(dato("Marca", "Sapori"));
      expect(scheda).toContain(dato("Formato", "1 l"));
      expect(scheda).toContain(dato("Codice", "R100"));
      expect(scheda).toContain(dato("Meccanica", "sconto"));
      expect(scheda).toContain(dato("Reparto", "Dispensa"));
      expect(scheda).toMatch(/pagina \d/);
      expect(scheda).toMatch(/<span class="prezzo-box">5,49\s€<\/span>/);
    }
  });

  it("due promozioni con la stessa data restano divise anche se i loro volantini si alternano", () => {
    const a = { id: "pa", nome: "Promozione A", valida_dal: "2026-01-01", valida_al: "2026-01-10" };
    const b = { id: "pb", nome: "Promozione B", valida_dal: "2026-01-01", valida_al: "2026-01-10" };
    const blocchi = promozioni(paginaStoriaReferenza(risposta([
      riga(1, "", "", { promozione: a, volantino: { id: "v1", codice: "VOL1", nome: "Uno" } }),
      riga(2, "", "", { promozione: b, volantino: { id: "v2", codice: "VOL2", nome: "Due" } }),
      riga(3, "", "", { promozione: a, volantino: { id: "v3", codice: "VOL3", nome: "Tre" } }),
    ])));

    expect(blocchi).toHaveLength(2);
    expect(blocchi[0]).toContain("<h3>Promozione A</h3>");
    expect(blocchi[0]).toContain("2 apparizioni");
    expect(blocchi[1]).toContain("1 apparizione");
  });

  it("una referenza che non è la pilota lo dice, e il prezzo della referenza diverso da quello del box si vede", () => {
    const [scheda] = schede(paginaStoriaReferenza(risposta([riga(1, "2026-01-01", "2026-01-10", { pilota: false, prezzo: 2.05, prezzo_referenza: 1.99 })])));

    expect(scheda).toContain('<span class="etichetta">Nel box di un altro prodotto</span>');
    expect(scheda).toMatch(/<dt>Prezzo della referenza<\/dt><dd>1,99\s€<\/dd>/);
    // Uguale a quello del box non si ripete
    expect(schede(paginaStoriaReferenza(risposta([riga(1, "2026-01-01", "2026-01-10")])))[0]).not.toContain("Prezzo della referenza");
  });

  it("i campi dell'installazione che descrivono il box si vedono quando hanno un valore; vuoti o a zero no", () => {
    const [scheda] = schede(paginaStoriaReferenza(risposta([riga(1, "2026-09-24", "2026-10-07", {
      gusto: "classico",
      combinazione_assegnata: "PERCENTO_FID_ALL", mastro: "", sezione: "TANTE ALTRE OFFERTE", sez_data: "Dal 24 settembre al 7 ottobre 2026",
      tema: "CONVWOW", tipo_tema: "meccanica base", ruolo: "BASE", boll_ruolo: "boll_STAR", boll_distintivita: "",
      distintivita: "territorio_EM", territorialita: "territorio_EM", descrizione_tre: "Classico",
      descrizione_peso: "0.5", descrizione_unita_misura: "Kg",
      prezzo_offerta_kgl: "1,43", prezzo_anziche_kgl: "0,00", prezzo_offerta_etto: 0.14, sconto_effettivo: "25.21",
      sconto_fid: "30", tipo_sconto_fid: "%", sconto_mm: "0", tipo_sconto_mm: "%", paghi_secondo: 0,
      codice_referenza_gruppo: "2603051,6625114", nome_foto: "2603051_1_T1", note: "gemelli<br>Artwork",
    })])));

    expect(scheda).toContain("<h4>Installazione</h4>");
    expect(scheda).toContain(dato("Combinazione", "PERCENTO_FID_ALL"));
    expect(scheda).toContain(dato("Sezione", "TANTE ALTRE OFFERTE, Dal 24 settembre al 7 ottobre 2026"));
    expect(scheda).toContain(dato("Tema", "CONVWOW (meccanica base)"));
    expect(scheda).toContain(dato("Ruolo", "BASE"));
    expect(scheda).toContain(dato("Bollini", "STAR"));
    expect(scheda).toContain(dato("Distintività", "territorio_EM"));
    expect(scheda).toContain(dato("Peso", "0,5 Kg"));
    expect(scheda).toMatch(/<dt>Prezzo offerta al kg o al litro<\/dt><dd>1,43\s€<\/dd>/);
    expect(scheda).toMatch(/<dt>Prezzo offerta all&#39;etto<\/dt><dd>0,14\s€<\/dd>/);
    expect(scheda).toContain(dato("Sconto effettivo", "25,2 %"));
    expect(scheda).toContain(dato("Sconto fedeltà", "30 %"));
    expect(scheda).toContain(dato("Referenze del gruppo", "2603051, 6625114"));
    expect(scheda).toContain(dato("Nome della foto", "2603051_1_T1"));
    expect(scheda).toContain(dato("Note", "gemelli, Artwork"));
    // Vuoti, a zero o uguali a un altro campo
    for (const assente of ["Mastro", "Sconto MM", "Prezzo anziché", "Prezzo del secondo pezzo", "Territorialità", "Descrizione aggiuntiva"]) {
      expect(scheda).not.toContain(`<dt>${assente}`);
    }
  });

  it("nella stessa promozione un box stampato diverso ha la sua scheda", () => {
    const promo = { id: "p1", nome: "Tante altre offerte", valida_dal: "2026-09-24", valida_al: "2026-10-07" };
    const conad = (n: number, area: string, parziale: Riga = {}) =>
      riga(n, "", "", { promozione: promo, volantino: { id: `v${n}`, codice: `VOL${n}`, nome: `Conad ${area}` }, area: { id: area, nome: area }, canale: { id: "c", nome: "Conad" }, prezzo: 2.39, prezzo_barrato: null, sconto_percentuale: null, ...parziale });
    const [blocco] = promozioni(paginaStoriaReferenza(risposta([conad(1, "Emilia"), conad(2, "Toscana", { prezzo: 1.99 }), conad(3, "Liguria")])));
    const [primaScheda, secondaScheda] = blocco.split('<article class="apparizione">').slice(1);

    expect(blocco).toContain("3 apparizioni");
    expect(blocco.split('<article class="apparizione">')).toHaveLength(3);
    expect(primaScheda).toMatch(/<span class="prezzo-box">2,39\s€<\/span>/);
    expect(primaScheda).toContain(">Conad Emilia, pagina 2</li>");
    expect(primaScheda).toContain(">Conad Liguria, pagina 4</li>");
    expect(primaScheda).not.toContain("Toscana");
    expect(secondaScheda).toMatch(/<span class="prezzo-box">1,99\s€<\/span>/);
    expect(secondaScheda).toContain('<ul class="volantini" aria-label="Il volantino"><li class="etichetta volantino" title="VOL2">Conad Toscana, pagina 3</li></ul>');
  });

  it("il codice tecnico del volantino si legge passando sul volantino; il nome diverso da canale e area anche", () => {
    const [conNome] = schede(paginaStoriaReferenza(risposta([riga(1, "2026-01-01", "2026-01-10", {
      volantino: { id: "v1", codice: "VOLANTINO_SSCNCY_CNEM_VOL_SSCNCY", nome: "Conad Emilia" },
    })])));
    expect(conNome).toContain('<li class="etichetta volantino" title="Conad Emilia, VOLANTINO_SSCNCY_CNEM_VOL_SSCNCY">Superstore Emilia, pagina 2</li>');
    expect(conNome).not.toContain("Codice del volantino");

    // Senza canale e area il volantino si chiama col suo nome, o col codice
    const [senzaLuogo] = schede(paginaStoriaReferenza(risposta([riga(1, "2026-01-01", "2026-01-10", { volantino: { id: "v1", codice: "VOL1" }, canale: null, area: null })])));
    expect(senzaLuogo).toContain('<li class="etichetta volantino" title="VOL1">VOL1, pagina 2</li>');
  });

  it("i dati della scheda stanno in una griglia: un valore lungo prende due celle, uno corto una, e le parole non si spezzano", () => {
    const html = paginaStoriaReferenza(risposta([riga(1, "2026-09-24", "2026-10-07", {
      nome: "Formaggio a fette Freschi & Convenienti", sezione: "TANTE ALTRE OFFERTE", sez_data: "Dal 24 settembre al 7 ottobre 2026",
      distintivita: "FIDELIZZAZIONE", codice_referenza_gruppo: "2926462,3701858,3701862,3701896",
    })]));
    const [scheda] = schede(html);

    expect(scheda).toContain(`<div class="largo">${dato("Nome", "Formaggio a fette Freschi &amp; Convenienti")}</div>`);
    expect(scheda).toContain(`<div class="largo">${dato("Sezione", "TANTE ALTRE OFFERTE, Dal 24 settembre al 7 ottobre 2026")}</div>`);
    expect(scheda).toContain(`<div class="largo">${dato("Referenze del gruppo", "2926462, 3701858, 3701862, 3701896")}</div>`);
    expect(scheda).toContain(`<div>${dato("Marca", "Sapori")}</div>`);
    expect(scheda).toContain(`<div>${dato("Distintività", "FIDELIZZAZIONE")}</div>`);
    // I gruppi uno sotto l'altro, ognuno con le sue colonne da 130 px; il valore lungo in due, solo se ce ne sono due
    expect(html).toContain(".gruppo-dati dl{margin:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr))");
    expect(html).toContain(".gruppo-dati dl .largo{grid-column:span 2}");
    expect(html).toContain("@container (max-width:279px){.gruppo-dati dl .largo{grid-column:auto}}");
    expect(html).not.toContain("overflow-wrap:anywhere");
  });

  it("un'apparizione senza campi dell'installazione non ha il loro gruppo", () => {
    expect(schede(paginaStoriaReferenza(risposta([riga(1, "2026-01-01", "2026-01-10")])))[0]).not.toContain("<h4>Installazione</h4>");
  });

  it("ogni immagine diversa entra una volta sola, come stile, anche se è in tante righe e in testa", () => {
    const righe = Array.from({ length: 12 }, (_, i) => riga(i + 1, `2026-0${(i % 9) + 1}-01`, `2026-0${(i % 9) + 1}-10`));
    const html = paginaStoriaReferenza(risposta(righe));

    // Solo nello stile: testata e schede usano la sua classe
    expect(html.split(RITAGLIO).length - 1).toBe(1);
    expect(html).toContain('<span class="foto-grande f0"');
    expect(elenco(html).match(/<span class="ritaglio f0"/g)).toHaveLength(12);
  });

  it("un'immagine che non è in base64 non entra nella pagina", () => {
    const html = paginaStoriaReferenza(risposta([riga(1, "2026-01-01", "2026-01-10", {
      immagine_base64: "https://altrove.test/foto.jpg\");}body{display:none",
      foto_referenza_base64: "url(https://altrove.test/foto.webp)",
    })]));

    expect(html).not.toContain("altrove.test");
    expect(html).toContain('class="foto-grande vuota"');
    expect(schede(html)[0]).toContain("Nessun ritaglio");
  });

  it("i testi che vengono dai dati non diventano HTML", () => {
    const html = paginaStoriaReferenza(risposta([riga(1, "2026-01-01", "2026-01-10", { nome: "<b>Olio \"buono\"</b>", meccanica: "<img src=x>", note: "gemelli<br><i>Artwork</i>" })]));

    expect(html).toContain("&lt;b&gt;Olio &quot;buono&quot;&lt;/b&gt;");
    expect(html).toContain("&lt;img src=x&gt;");
    expect(html).toContain("gemelli, &lt;i&gt;Artwork&lt;/i&gt;");
    expect(html).not.toContain("<b>Olio");
    expect(html).not.toContain("<i>Artwork");
  });

  it("le apparizioni senza prezzo o senza date restano nell'elenco ma non nel grafico, e la pagina lo dice", () => {
    const html = paginaStoriaReferenza(risposta([
      riga(1, "2026-01-01", "2026-01-10"),
      riga(2, "2026-02-01", "2026-02-10", { prezzo: null }),
    ]));

    expect(html.match(/<g class="punto">/g)).toHaveLength(1);
    expect(html).toContain("Un'apparizione senza prezzo o senza date non è nel grafico");
    expect(schede(html)).toHaveLength(2);
  });

  it("con pochi campi chiesti la pagina mostra quello che c'è", () => {
    const html = paginaStoriaReferenza(risposta([{ nome: "Olio extravergine" }, { nome: "Olio extravergine" }]));

    expect(html).toContain("<h1>Olio extravergine</h1>");
    expect(html).toContain("Nessuna apparizione ha un prezzo e le date della promozione.");
    expect(html).toContain(`EAN ${EAN}`);
    // Le due righe mostrano lo stesso box: una scheda sola, con le sue due apparizioni
    expect(promozioni(html)).toHaveLength(1);
    expect(promozioni(html)[0]).toContain("2 apparizioni");
    expect(schede(html)).toHaveLength(1);
  });

  it("senza righe dice che l'EAN non compare, anche nell'intervallo chiesto", () => {
    expect(paginaStoriaReferenza(risposta([]))).toContain(`Questo EAN non compare in nessun volantino pubblicato.`);
    const conDate = paginaStoriaReferenza(risposta([], { parametri: { ean: EAN, dal: "2026-01-01" } }));
    expect(conDate).toContain(`<h1>EAN ${EAN}</h1>`);
    expect(conDate).toContain("nell&#39;intervallo chiesto (dal 2026-01-01)");
    expect(conDate).not.toContain('<g class="punto">');
  });

  it("i testi della pagina chiamano il prodotto Istanta Web Platform e mai Fidelity; i valori del dato restano come sono", () => {
    const html = paginaStoriaReferenza(risposta([riga(1, "2026-01-01", "2026-01-10", { meccanica: "fidelity", sconto_fid: "30", tipo_sconto_fid: "%" })]));

    expect(html).toContain("Pagina dimostrativa di Istanta Web Platform per il dato <code>storia_referenza</code>.");
    expect(html).toContain(dato("Sconto fedeltà", "30 %"));
    // Il valore del dato si mostra com'è; nessun testo della pagina dice Fidelity
    expect(html).toContain(dato("Meccanica", "fidelity"));
    expect(html).not.toMatch(/Fidelity/);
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
    const html = paginaStoriaReferenza(risposta([...TRE, riga(4, "2026-12-01", "2026-12-14", {
      combinazione_assegnata: "NM_MM", sezione: "RILANCIO", sez_data: "Dal 1 al 7 dicembre 2026", tema: "CONVWOW", tipo_tema: "focus",
      boll_ruolo: "boll_STAR", descrizione_peso: "0.5", descrizione_unita_misura: "Kg", prezzo_offerta_kgl: "1.78", sconto_mm: "20", tipo_sconto_mm: "%",
      paghi_secondo: "0.99", codice_referenza_gruppo: "1,2", note: "gemelli<br>esempio",
    })]));
    expect(html).not.toMatch(/[·…—–«»“”‘’•→←↔↑↓×−÷≥≤≠]/u);
  });
});
