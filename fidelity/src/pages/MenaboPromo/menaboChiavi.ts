/**
 * Chiavi del menabò (spec fidelity/menabo-promo, "Menabò salvato ricollegato alle referenze della
 * promo"). Ogni gruppo e ogni referenza collocati sulle pagine sono identificati da una chiave che
 * dice da quale gruppo della sidebar vengono e in quale posizione: l'elenco dei gruppi la usa per
 * non riproporre le referenze già collocate.
 *
 * Le chiavi sono posizionali, quindi un menabò salvato va ricollegato alle referenze attuali quando
 * l'ordine delle referenze o dei gruppi cambia (per esempio con l'ordinamento merceologico): lo fa
 * ricollegaElementiSalvati, riconoscendo le referenze per i campi che la libreria agenzia del
 * cliente dichiara (campi_identita) o, se non ne dichiara, per la referenza intera.
 *
 * Una lista aggiornata può cambiare i codici di un gruppo ("100,200" diventa "100,200,300"): con i
 * campi dichiarati la referenza si riconosce allora dai codici in comune.
 */

type Referenza = Record<string, string>;

interface GruppoSidebar {
    nome_campo: string;
    valore_campo: string;
    records: Referenza[];
}

interface DivisioneSidebar {
    id: string;
    raggruppamento: GruppoSidebar[];
}

/** Gruppo, sottogruppo o porzione collocata sulle pagine, come la salva il menabò. */
export interface ElementoCollocato {
    sourceKey: string;
    recordKeys: string[];
    records: Referenza[];
}

export function getGroupSourceKey(
    divisionId: string,
    item: { nome_campo: string; valore_campo: string },
    index: number,
) {
    return JSON.stringify([divisionId, item.nome_campo, item.valore_campo, index]);
}

export function getSubgroupSourceKey(groupSourceKey: string, nomeCampo: string, valoreCampo: string) {
    return JSON.stringify([groupSourceKey, "sub", nomeCampo, valoreCampo]);
}

export function getRecordKey(sourceKey: string, index: number) {
    return JSON.stringify([sourceKey, index]);
}

const normalizza = (valore: unknown) => String(valore ?? "").trim().toLowerCase();

/**
 * Identità di una referenza: il primo dei campi dichiarati che ha un valore, cercato senza
 * distinguere maiuscole e minuscole nel nome; se nessuno ha un valore, la referenza intera.
 */
export function identitaReferenza(record: Referenza, campiIdentita: readonly string[]): string {
    for (const campo of campiIdentita) {
        const nomeCampo = normalizza(campo);
        if (!nomeCampo) continue;
        const chiave = Object.keys(record).find(key => normalizza(key) === nomeCampo);
        const valore = chiave === undefined ? "" : normalizza(record[chiave]);
        if (valore) return JSON.stringify([nomeCampo, valore]);
    }
    const campi = Object.entries(record)
        .map(([key, value]) => [key.trim(), String(value ?? "")] as const)
        .filter(([key]) => key.length > 0)
        .sort(([a], [b]) => a.localeCompare(b));
    return JSON.stringify(campi);
}

/** I codici dei campi dichiarati: il primo campo con un valore, che per un gruppo elenca più codici. */
function codiciReferenza(record: Referenza, campiIdentita: readonly string[]): string[] {
    for (const campo of campiIdentita) {
        const nomeCampo = normalizza(campo);
        if (!nomeCampo) continue;
        const chiave = Object.keys(record).find(key => normalizza(key) === nomeCampo);
        const codici = chiave === undefined ? [] : normalizza(record[chiave]).split(",").map(c => c.trim()).filter(Boolean);
        if (codici.length > 0) return [...new Set(codici)];
    }
    return [];
}

/** Gli elementi ricollegati mostrano referenze diverse da prima (dati, composizione o numero)? */
export function referenzeCambiate(prima: readonly ElementoCollocato[], dopo: readonly ElementoCollocato[]): boolean {
    return prima.length !== dopo.length || prima.some((elemento, i) =>
        elemento.records.length !== dopo[i].records.length
        || elemento.records.some((record, r) =>
            record !== dopo[i].records[r] && identitaReferenza(record, []) !== identitaReferenza(dopo[i].records[r], [])));
}

const chiaveGruppo = (nomeCampo: unknown, valoreCampo: unknown) =>
    JSON.stringify([normalizza(nomeCampo), normalizza(valoreCampo)]);

/** Gruppo e, per un sottogruppo, campo e valore che la sourceKey salvata indicano. */
function leggiSourceKey(sourceKey: string): { gruppo: string; sottogruppo?: [string, string] } | null {
    try {
        const parti: unknown = JSON.parse(sourceKey);
        if (!Array.isArray(parti)) return null;
        if (parti.length === 4 && parti[1] === "sub" && typeof parti[0] === "string") {
            const gruppo = leggiSourceKey(parti[0]);
            return gruppo && !gruppo.sottogruppo
                ? { gruppo: gruppo.gruppo, sottogruppo: [String(parti[2] ?? ""), String(parti[3] ?? "")] }
                : null;
        }
        if (parti.length === 4) return { gruppo: chiaveGruppo(parti[1], parti[2]) };
        return null;
    } catch {
        return null;
    }
}

/**
 * Ricollega gli elementi di un menabò salvato alla divisione come arriva oggi: ricalcola sourceKey
 * e recordKeys così che indichino le stesse referenze anche se ordine, posizione o composizione dei
 * gruppi sono cambiati. Le referenze ritrovate prendono i dati di oggi. Una referenza che non si
 * ritrova più resta collocata com'era, con una chiave che non indica nessuna referenza attuale; se
 * invece i suoi codici sono già in pagina dentro un altro gruppo (la lista li ha riuniti) si toglie,
 * e con lei l'elemento rimasto vuoto.
 */
export function ricollegaElementiSalvati<T extends ElementoCollocato>(
    elementi: readonly T[],
    divisione: DivisioneSidebar,
    campiIdentita: readonly string[] = [],
): T[] {
    const gruppiAttuali = new Map<string, string>();
    const identitaPerRecordKey = new Map<string, string>();
    const posizioniPerGruppo = new Map<string, Map<string, string[]>>();
    const posizioniNellaDivisione = new Map<string, string[]>();
    const attuali = new Map<string, { record: Referenza; gruppo: string; codici: string[] }>();
    const posizioniPerCodice = new Map<string, string[]>();

    divisione.raggruppamento.forEach((item, idx) => {
        const sourceKeyGruppo = getGroupSourceKey(divisione.id, item, idx);
        const gruppo = chiaveGruppo(item.nome_campo, item.valore_campo);
        if (!gruppiAttuali.has(gruppo)) gruppiAttuali.set(gruppo, sourceKeyGruppo);
        const delGruppo = posizioniPerGruppo.get(gruppo) ?? new Map<string, string[]>();
        posizioniPerGruppo.set(gruppo, delGruppo);
        item.records.forEach((record, recordIdx) => {
            const identita = identitaReferenza(record, campiIdentita);
            const posizione = getRecordKey(sourceKeyGruppo, recordIdx);
            const codici = codiciReferenza(record, campiIdentita);
            attuali.set(posizione, { record, gruppo, codici });
            codici.forEach(codice => {
                const conCodice = posizioniPerCodice.get(codice);
                if (conCodice) conCodice.push(posizione);
                else posizioniPerCodice.set(codice, [posizione]);
            });
            identitaPerRecordKey.set(posizione, identita);
            delGruppo.set(identita, [...(delGruppo.get(identita) ?? []), posizione]);
            posizioniNellaDivisione.set(identita, [...(posizioniNellaDivisione.get(identita) ?? []), posizione]);
        });
    });

    const lette = elementi.map(elemento => {
        const letta = leggiSourceKey(elemento.sourceKey);
        return {
            elemento,
            gruppo: letta?.gruppo,
            sottogruppo: letta?.sottogruppo,
            identita: elemento.records.map(record => identitaReferenza(record, campiIdentita)),
        };
    });

    const usate = new Set<string>();
    const nuoveChiavi: (string | undefined)[][] = lette.map(({ elemento }) => elemento.records.map(() => undefined));

    // Prima le chiavi salvate che indicano ancora la stessa referenza: un menabò già allineato non cambia
    lette.forEach(({ elemento, identita }, i) => {
        identita.forEach((id, r) => {
            const salvata = elemento.recordKeys[r];
            if (salvata && !usate.has(salvata) && identitaPerRecordKey.get(salvata) === id) {
                usate.add(salvata);
                nuoveChiavi[i][r] = salvata;
            }
        });
    });

    const prendiLibera = (posizioni: string[] | undefined) =>
        posizioni?.find(posizione => !usate.has(posizione));

    const assegna = (i: number, r: number, posizione: string | undefined) => {
        if (posizione === undefined) return;
        usate.add(posizione);
        nuoveChiavi[i][r] = posizione;
    };

    // Poi le altre, per identità: prima nel gruppo da cui venivano, poi nel resto della divisione
    lette.forEach(({ gruppo, identita }, i) => {
        identita.forEach((id, r) => {
            if (nuoveChiavi[i][r] !== undefined) return;
            assegna(i, r, prendiLibera(gruppo ? posizioniPerGruppo.get(gruppo)?.get(id) : undefined)
                ?? prendiLibera(posizioniNellaDivisione.get(id)));
        });
    });

    // Poi per codici in comune, quando la lista ha cambiato la composizione dei gruppi: prima nel
    // gruppo da cui venivano, poi dove i codici in comune sono di più
    lette.forEach(({ elemento, gruppo }, i) => {
        elemento.records.forEach((record, r) => {
            if (nuoveChiavi[i][r] !== undefined) return;
            const inComune = new Map<string, number>();
            for (const codice of codiciReferenza(record, campiIdentita)) {
                for (const posizione of posizioniPerCodice.get(codice) ?? []) {
                    if (!usate.has(posizione)) inComune.set(posizione, (inComune.get(posizione) ?? 0) + 1);
                }
            }
            const stessoGruppo = (posizione: string) => Number(attuali.get(posizione)?.gruppo === gruppo);
            const [migliore] = [...inComune].sort(([a, comuniA], [b, comuniB]) =>
                stessoGruppo(b) - stessoGruppo(a) || comuniB - comuniA);
            assegna(i, r, migliore?.[0]);
        });
    });

    // I codici sono tutti già in pagina, in un gruppo più grande o nello stesso gruppo del menabò?
    const giaInPagina = (record: Referenza, gruppo: string | undefined) => {
        const codici = codiciReferenza(record, campiIdentita);
        return codici.length > 0 && codici.every(codice => (posizioniPerCodice.get(codice) ?? []).some(posizione => {
            const attuale = attuali.get(posizione);
            return usate.has(posizione) && attuale !== undefined
                && (attuale.gruppo === gruppo || attuale.codici.length > codici.length);
        }));
    };

    const nonCollegate = new Set<string>();
    return lette.flatMap(({ elemento, gruppo, sottogruppo }, i) => {
        const sourceKeyGruppo = gruppo ? gruppiAttuali.get(gruppo) : undefined;
        const sourceKey = sourceKeyGruppo === undefined
            ? elemento.sourceKey
            : sottogruppo
                ? getSubgroupSourceKey(sourceKeyGruppo, sottogruppo[0], sottogruppo[1])
                : sourceKeyGruppo;
        const records: Referenza[] = [];
        const recordKeys: string[] = [];
        elemento.records.forEach((record, r) => {
            const trovata = nuoveChiavi[i][r];
            if (trovata !== undefined) {
                records.push(attuali.get(trovata)?.record ?? record);
                recordKeys.push(trovata);
                return;
            }
            if (giaInPagina(record, gruppo)) return;
            // Non è più nella promo: resta in pagina, senza nascondere nessuna referenza attuale.
            // Una chiave salvata che non indica nessuna referenza di oggi si tiene com'è.
            const salvata = elemento.recordKeys[r];
            const chiave = salvata && !attuali.has(salvata) && !nonCollegate.has(salvata)
                ? salvata
                : JSON.stringify(["non-collegata", divisione.id, salvata ?? `${i}:${r}`]);
            nonCollegate.add(chiave);
            records.push(record);
            recordKeys.push(chiave);
        });
        if (records.length === 0 && elemento.records.length > 0) return [];
        return [{ ...elemento, sourceKey, records, recordKeys }];
    });
}
