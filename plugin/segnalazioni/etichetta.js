/*
 * I20-1029: le segnalazioni di impaginazione di un box, scritte nell'etichetta del suo bollino.
 *
 * Prima il bollino portava come testo una sola segnalazione, quella scelta per prima, e le altre si
 * perdevano: restavano solo nel file .txt del report, e nessuno le rileggeva. Ora il bollino e'
 * vuoto, colorato con la gravita' peggiore, e la sua etichetta le contiene tutte:
 *
 *     segnalazioni$[{"g":"error","c":"CSF-009","t":"Code CSF-009: L'elemento ..."}, ...]
 *
 * g e' la gravita' (error, warning, notifica), c il codice quando il testo ne ha uno, t il testo.
 * Il JSON e non dei separatori a mano: i testi contengono gia' $, apici e due punti.
 *
 * Qui vive solo la parte pura - il formato, la gravita', il colore -, senza InDesign: si carica
 * sotto Node e si prova. Le operazioni sul documento stanno in segnalazioni.js, qui accanto.
 *
 * Sono le segnalazioni dell'impaginazione (CSS, sistemazione foto, errori di impaginazione), non
 * le differenze della scheda ref ne' quelle del Report Integrita', che restano separate.
 */

const PREFISSO = "segnalazioni$";

//Piu' piccolo, piu' grave.
const ORDINE_GRAVITA = { error: 1, warning: 2, notifica: 3 };

//I colori che Utility.addBollinoCustom sa disegnare. Uniformati in I20-1029: prima ogni
//segnalazione portava il suo, e CSF-013 era giallo.
const COLORE_GRAVITA = { error: "red", warning: "orange", notifica: "blue" };

//Lotto 4, i bollini di prima del I20-1029: un ovale senza etichetta con il testo di una sola
//segnalazione, a cui finalizzaSegnalazioni aggiungeva questo pezzo per mandarlo in overflow.
const SUFFISSO_OVERFLOW_VECCHIO = " (Testo per mandare in overflow)";

//Testi di bollini vecchi che non sono segnalazioni: "Dif" lo disegnava il vecchio confronto
//dei box (confronti.js, oggi commentato).
const TESTI_VECCHI_NON_SEGNALAZIONI = ["Dif"];

const etichettaSegnalazioni = {

    PREFISSO: PREFISSO,
    ORDINE_GRAVITA: ORDINE_GRAVITA,
    COLORE_GRAVITA: COLORE_GRAVITA,

    /// La gravita' di una segnalazione dal typeMessage di addSegnalazione: "error", "warning" o
    /// "notifica". Quello che non e' ne' errore ne' warning e' una notifica.
    gravita(typeMessage) {
        const tipo = String(typeMessage == null ? "" : typeMessage).trim().toLowerCase();
        if (tipo === "error" || tipo === "errore") {
            return "error";
        }
        if (tipo === "warning") {
            return "warning";
        }
        return "notifica";
    },

    /// Il codice della segnalazione, se il testo ne ha uno ("Code CSF-009: ..." o "IDX-57.5 ...").
    codice(testo) {
        const trovato = /\b([A-Z]{2,4}-\d+(?:\.\d+)?)\b/.exec(String(testo == null ? "" : testo));
        return trovato != null ? trovato[1] : null;
    },

    /// La voce da scrivere nell'etichetta, da una segnalazione di addSegnalazione.
    /// I20-1178: v, se la segnalazione lo porta, sono i dati per rimisurarla piu' tardi (la CSF-013).
    daSegnalazione(segnalazione) {
        const testo = segnalazione != null && segnalazione.msg != null ? String(segnalazione.msg) : "";
        const voce = {
            g: etichettaSegnalazioni.gravita(segnalazione != null ? segnalazione.typeMessage : null),
            c: etichettaSegnalazioni.codice(testo),
            t: testo
        };
        if (segnalazione != null && segnalazione.verifica != null) {
            voce.v = segnalazione.verifica;
        }
        return voce;
    },

    /// Se una segnalazione e' gia' fra quelle raccolte per il box: stessa chiave, se ce l'ha, o
    /// stesso testo. Il motore CSS ripassa piu' volte sugli stessi controlli, e la stessa
    /// segnalazione non deve entrare due volte.
    giaPresente(raccolte, segnalazione) {
        if (!Array.isArray(raccolte) || segnalazione == null) {
            return false;
        }
        return raccolte.some(r => r != null && (
            (segnalazione.key != null && r.key === segnalazione.key) ||
            (r.msg === segnalazione.msg)));
    },

    /// Le voci dalla piu' grave alla meno grave; a parita', nell'ordine in cui sono arrivate.
    ordina(voci) {
        return (Array.isArray(voci) ? voci : [])
            .map((voce, indice) => ({ voce: voce, indice: indice }))
            .sort((a, b) => (ORDINE_GRAVITA[a.voce.g] || 9) - (ORDINE_GRAVITA[b.voce.g] || 9) || a.indice - b.indice)
            .map(x => x.voce);
    },

    /// L'etichetta del bollino per queste voci.
    scrivi(voci) {
        return PREFISSO + JSON.stringify(etichettaSegnalazioni.ordina(voci));
    },

    /// Se un'etichetta e' quella di un bollino di segnalazioni.
    eDiSegnalazioni(etichetta) {
        return typeof etichetta === "string" && etichetta.indexOf(PREFISSO) === 0;
    },

    /// Le voci scritte in un'etichetta. Null se l'etichetta non e' di un bollino di segnalazioni;
    /// una lista vuota se lo e' ma non si legge, per non perdere il bollino come se non ci fosse.
    leggi(etichetta) {
        if (!etichettaSegnalazioni.eDiSegnalazioni(etichetta)) {
            return null;
        }
        try {
            const voci = JSON.parse(etichetta.substring(PREFISSO.length));
            return Array.isArray(voci) ? voci.filter(v => v != null && typeof v === "object") : [];
        }
        catch (e) {
            return [];
        }
    },

    /// Le voci senza quella in posizione indice: "Risolvi" di una segnalazione (lotto 2). Un
    /// indice fuori dall'elenco non toglie niente.
    senzaVoce(voci, indice) {
        if (!Array.isArray(voci)) {
            return [];
        }
        return voci.filter((voce, i) => i !== indice);
    },

    /// La gravita' peggiore fra le voci, o null se non ce ne sono.
    gravitaPeggiore(voci) {
        const ordinate = etichettaSegnalazioni.ordina(voci);
        return ordinate.length > 0 ? ordinate[0].g : null;
    },

    /// Lotto 4: la gravita' di un bollino vecchio dal nome del suo colore. Rosso gli errori,
    /// arancione e giallo i warning (CSF-013 era giallo), il resto notifica.
    gravitaDaColore(nomeColore) {
        const colore = String(nomeColore == null ? "" : nomeColore).trim().toLowerCase();
        if (colore === "red") {
            return "error";
        }
        if (colore === "orange" || colore === "yellow") {
            return "warning";
        }
        return "notifica";
    },

    /// Lotto 4: la voce di un bollino vecchio, dal suo testo e dal nome del suo colore, segnata
    /// come vecchia. Il testo e' quello che il bollino mostrava (spesso il solo codice), senza il
    /// pezzo per l'overflow: il messaggio intero non e' mai stato scritto nel documento. Null se
    /// il testo e' vuoto o non e' una segnalazione ("Dif").
    daBollinoVecchio(testo, nomeColore) {
        let t = String(testo == null ? "" : testo);
        const fine = t.indexOf(SUFFISSO_OVERFLOW_VECCHIO);
        if (fine >= 0) {
            t = t.substring(0, fine);
        }
        t = t.trim();
        if (t === "" || TESTI_VECCHI_NON_SEGNALAZIONI.indexOf(t) >= 0) {
            return null;
        }
        return {
            g: etichettaSegnalazioni.gravitaDaColore(nomeColore),
            c: etichettaSegnalazioni.codice(t),
            t: t,
            vecchio: true
        };
    },

    /// Le voci senza doppioni: la stessa gravita', lo stesso codice e lo stesso testo una volta
    /// sola. I bollini vecchi si sommavano a ogni rifacimento del box.
    senzaDoppioni(voci) {
        const viste = {};
        return (Array.isArray(voci) ? voci : []).filter(voce => {
            if (voce == null) {
                return false;
            }
            const chiave = JSON.stringify([voce.g, voce.c || null, voce.t || ""]);
            if (viste[chiave]) {
                return false;
            }
            viste[chiave] = true;
            return true;
        });
    },

    /// TASK-7e7c539f: le voci con uno dei codici, nel loro ordine. Il Fix referenza tiene cosi' le
    /// segnalazioni che nascono solo piazzando le foto (FNF-01, quelle personalizzate sul nome della
    /// foto), perche' non ripiazza le foto e le perderebbe col bollino.
    conCodice(voci, codici) {
        const cercati = Array.isArray(codici) ? codici.filter(c => typeof c === "string" && c !== "") : [];
        return (Array.isArray(voci) ? voci : []).filter(voce => voce != null && cercati.indexOf(voce.c) >= 0);
    },

    /// Il colore del bollino per una gravita'.
    colore(gravita) {
        return COLORE_GRAVITA[gravita] || COLORE_GRAVITA.notifica;
    }
};

module.exports = etichettaSegnalazioni;
