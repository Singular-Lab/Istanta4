/**
 * Spostamento di un gruppo già collocato su un'altra pagina del menabò (spec fidelity/menabo-promo,
 * "Spostamento di un gruppo su un'altra pagina"). Si sposta sempre il gruppo intero: le porzioni sulle
 * altre pagine le ricalcola la paginazione, a partire dalla pagina nuova.
 */

/** La prima pagina (indice da 0) su cui il gruppo compare davvero, o null se non è collocato. */
export function primaPaginaDelGruppo(
    pagine: ReadonlyArray<ReadonlyArray<{ groupId: string }>>,
    groupId: string,
): number | null {
    const indice = pagine.findIndex(porzioni => porzioni.some(porzione => porzione.groupId === groupId));
    return indice === -1 ? null : indice;
}

/**
 * Gli elementi con il gruppo spostato sulla pagina indicata. Il gruppo va in fondo all'elenco perché
 * la paginazione lo metta dopo i gruppi già presenti sulla pagina, come un gruppo appena trascinato
 * dalla colonna. Con `oltreMassimo` il gruppo resta su quella pagina anche se supera il massimo; uno
 * spostamento successivo senza `oltreMassimo` toglie l'indicazione. Null se il gruppo non esiste.
 */
export function spostaGruppo<T extends { groupId: string; pageIndex: number; oltreMassimo?: boolean }>(
    elementi: readonly T[],
    groupId: string,
    pagina: number,
    oltreMassimo = false,
): T[] | null {
    const spostati = elementi.filter(e => e.groupId === groupId);
    if (spostati.length === 0) return null;
    return [
        ...elementi.filter(e => e.groupId !== groupId),
        ...spostati.map(e => ({ ...e, pageIndex: pagina, oltreMassimo: oltreMassimo || undefined })),
    ];
}

// ── Pagina senza spazio sufficiente (proposta SGP-74B289D6061F) ──────────

/** Come diventa la pagina scelta se il gruppo ci si sposta. */
export interface PrevisioneSpostamento {
    massimo: number;
    /** Referenze del gruppo che stanno sulla pagina scelta. */
    sullaPagina: number;
    /** Referenze della pagina dopo lo spostamento. */
    totale: number;
    /** Referenze oltre il massimo della pagina. */
    diTroppo: number;
    /** Referenze del gruppo che proseguono sulle pagine successive. */
    altrove: number;
}

/**
 * Quanto del gruppo sta sulla pagina scelta. `usate` sono le referenze degli altri gruppi della pagina.
 * Se il cliente lo dichiara (`restaSullaPagina`, oggi Coop) il gruppo ci sta anche oltre il massimo:
 * proseguono altrove solo le referenze che non starebbero nemmeno su una pagina vuota.
 */
export function prevediSpostamento(
    { usate, massimo, referenze, restaSullaPagina }:
        { usate: number; massimo: number; referenze: number; restaSullaPagina: boolean },
): PrevisioneSpostamento {
    const posto = restaSullaPagina ? massimo : Math.max(0, massimo - usate);
    const sullaPagina = Math.min(referenze, posto);
    const totale = usate + sullaPagina;
    return {
        massimo,
        sullaPagina,
        totale,
        diTroppo: sullaPagina > 0 ? Math.max(0, totale - massimo) : 0,
        altrove: referenze - sullaPagina,
    };
}

/** Le pagine (indice da 0) con più referenze del loro massimo, e quante sono di troppo. */
export function pagineOltreIlMassimo(
    pagine: ReadonlyArray<ReadonlyArray<{ records: readonly unknown[] }>>,
    massimoDellaPagina: (pageIndex: number) => number,
): Array<{ pageIndex: number; diTroppo: number }> {
    return pagine.flatMap((porzioni, pageIndex) => {
        const diTroppo = porzioni.reduce((somma, p) => somma + p.records.length, 0) - massimoDellaPagina(pageIndex);
        return diTroppo > 0 ? [{ pageIndex, diTroppo }] : [];
    });
}

// ── Messaggi per l'operatore (proposta SGP-32FA06D4CA57) ─────────────────

export type TonoRiscontro = "info" | "attenzione" | "errore";

/** Il messaggio mostrato nell'area di lavoro durante e dopo lo spostamento. */
export interface Riscontro {
    tono: TonoRiscontro;
    titolo: string;
    dettaglio?: string;
}

const contaReferenze = (n: number) => `${n} ${n === 1 ? "referenza" : "referenze"}`;

/** Le pagine (numerate da 1) in parole: «pagina 7», «pagine 7 e 8», «pagine 7, 8 e 9». */
export function elencoPagine(pagine: readonly number[]): string {
    if (pagine.length === 1) return `pagina ${pagine[0]}`;
    return `pagine ${pagine.slice(0, -1).join(", ")} e ${pagine[pagine.length - 1]}`;
}

/** Dove si trova il puntatore mentre si trascina: `pagina` è il numero da 1. */
export type DestinazioneTrascinamento =
    | { pagina: number; etichetta: string }
    | { pagina: number; giaQui: true }
    | { pagina: number; previsione: PrevisioneSpostamento };

/** Cosa succede a rilasciare il gruppo dove si trova il puntatore (null = fuori dalle pagine). */
export function messaggioTrascinamento(
    gruppo: { nome: string; referenze: number },
    destinazione: DestinazioneTrascinamento | null,
): Riscontro {
    const { nome, referenze } = gruppo;
    if (!destinazione) {
        return { tono: "info", titolo: `${nome}, ${contaReferenze(referenze)}`, dettaglio: "Rilascia il gruppo su una pagina" };
    }
    const { pagina } = destinazione;
    if ("etichetta" in destinazione) {
        return {
            tono: "errore",
            titolo: `Pagina ${pagina} bloccata da ${destinazione.etichetta}`,
            dettaglio: "Togli l'etichetta per spostarci un gruppo",
        };
    }
    if ("giaQui" in destinazione) return { tono: "info", titolo: `${nome} è già a pagina ${pagina}` };

    const { previsione } = destinazione;
    if (previsione.sullaPagina === 0 && previsione.altrove > 0) {
        return {
            tono: "attenzione",
            titolo: `Pagina ${pagina} piena`,
            dettaglio: `${nome} andrà sulla prima pagina successiva con posto`,
        };
    }
    const dettagli = [
        previsione.diTroppo > 0 ? `${previsione.diTroppo} di troppo: dovrai togliere o spostare qualcosa` : "",
        previsione.altrove > 0
            ? `${contaReferenze(previsione.altrove)} ${previsione.altrove === 1 ? "prosegue" : "proseguono"} sulle pagine successive`
            : "",
    ].filter(Boolean);
    return {
        tono: dettagli.length > 0 ? "attenzione" : "info",
        titolo: `${nome} a pagina ${pagina}: ${contaReferenze(previsione.totale)} su ${previsione.massimo}`,
        ...(dettagli.length > 0 ? { dettaglio: dettagli.join(". ") } : {}),
    };
}

/** Cosa è successo dopo lo spostamento. Le pagine sono numerate da 1, `diTroppo` è della pagina scelta. */
export function messaggioSpostato(
    { nome, da, scelta, a, diTroppo }:
        { nome: string; da: readonly number[]; scelta: number; a: readonly number[]; diTroppo: number },
): Riscontro {
    const partenza = `${da.length === 1 ? "da" : "dalle"} ${elencoPagine(da)}`;
    const arrivo = `${a.length === 1 ? "a" : "alle"} ${elencoPagine(a)}`;
    const fermo = da.length === a.length && da.every((pagina, i) => pagina === a[i]);
    const titolo = fermo ? `${nome} resta ${arrivo}` : `${nome} spostato ${partenza} ${arrivo}`;

    if (diTroppo > 0) {
        return {
            tono: "attenzione",
            titolo,
            dettaglio: `Pagina ${scelta} ha ${contaReferenze(diTroppo)} di troppo: togli o sposta un gruppo, oppure alza il massimo`,
        };
    }
    if (!a.includes(scelta)) return { tono: "attenzione", titolo, dettaglio: `Pagina ${scelta} è piena` };
    if (a.length > 1) {
        return { tono: "attenzione", titolo, dettaglio: `A pagina ${scelta} non c'è posto per tutte le referenze` };
    }
    return { tono: "info", titolo };
}
