/*
 * I20-981 (Lotto 3): i conteggi che finiscono sulle linguette del Report Integrita'.
 *
 * Il numero deve dire quanti record stai guardando adesso, non quanti ne esistono: quando il
 * report e' in vista whitelist le liste mostrate sono altre, e un conteggio che ignorasse la
 * vista mentirebbe. Per questo i conteggi si fanno sulle stesse liste che vengono disegnate.
 *
 * I pannelli del report (pannelli.js, fino a I20-1014 confronti.js) non si caricano sotto Node,
 * quindi la regola sta qui. Prima si chiamava reportConteggi.js e stava in plugin/.
 *
 * IST-680: qui anche le pagine che i pannelli sfogliano, una alla volta.
 *
 * Esecuzione dei test: node --test tests/plugin/reportConteggi.test.js
 */

/// Quanti elementi ha una lista, senza inciampare su null.
function conteggio(elenco) {
    return Array.isArray(elenco) ? elenco.length : 0;
}

/// I conteggi delle linguette, dalle liste che i pannelli stanno mostrando. IST-640: anche i
/// Risolti, le righe sistemate dopo la nascita del report.
function conteggiVisibili(cambiati, usciti, nuovi, risolti) {
    return {
        cambiati: conteggio(cambiati),
        eliminati: conteggio(usciti),
        nuovi: conteggio(nuovi),
        risolti: conteggio(risolti)
    };
}

/// L'etichetta di una linguetta: "Cambiati (12)". Lo zero si scrive, perche' "nessuno" e'
/// un'informazione utile quanto le altre.
function etichettaLinguetta(nome, numero) {
    const testo = String(nome == null ? "" : nome);

    if (numero == null || isNaN(Number(numero))) {
        return testo;
    }

    return testo + " (" + Number(numero) + ")";
}

/// IST-666: l'ordine delle linguette, da sinistra. I Risolti subito dopo i Nuovi, perche' sono il
/// seguito del lavoro sui Cambiati; i Confronti per ultimi, perche' confrontano la lista con quella
/// di un'altra lavorazione e non riguardano le segnalazioni dei box. La linguetta Correggo c'e' solo
/// per il cliente che la dichiara (I20-1221), e sta prima dei Confronti.
function ordineLinguette(conCorreggo) {
    const ordine = ["Cambiati", "Eliminati", "Nuovi", "Risolti"];
    if (conCorreggo) {
        ordine.push("Correggo");
    }
    ordine.push("Confronti");
    return ordine;
}

/* ---------- IST-680: il report sfogliato per pagina ---------- */

/// Due pagine nell'ordine del documento: i numeri per valore, i nomi che non sono numeri (come
/// "?", la pagina che il record non dice) dopo, in ordine alfabetico.
function confrontaPagine(a, b) {
    const na = parseInt(a, 10);
    const nb = parseInt(b, 10);
    const numeroA = !isNaN(na) && String(na) === String(a).trim();
    const numeroB = !isNaN(nb) && String(nb) === String(b).trim();
    if (numeroA && numeroB) {
        return na - nb;
    }
    if (numeroA !== numeroB) {
        return numeroA ? -1 : 1;
    }
    return String(a).localeCompare(String(b));
}

/// Le pagine che il pannello sfoglia: quelle con righe adesso, piu' quelle che in questa
/// sessione ne hanno avute (viste), che restano con zero righe e l'avviso. gruppi e' quello di
/// _groupByPage, [{ page, items }]. Torna [{ pagina, righe }] nell'ordine del documento.
function pagineDelPannello(gruppi, viste) {
    const righe = new Map();
    (Array.isArray(gruppi) ? gruppi : []).forEach(gruppo => {
        if (gruppo == null || gruppo.page == null) {
            return;
        }
        const quante = Array.isArray(gruppo.items) ? gruppo.items.length : 0;
        if (quante > 0) {
            const pagina = String(gruppo.page);
            righe.set(pagina, (righe.get(pagina) || 0) + quante);
        }
    });
    (Array.isArray(viste) ? viste : []).forEach(pagina => {
        if (pagina != null && !righe.has(String(pagina))) {
            righe.set(String(pagina), 0);
        }
    });
    return [...righe.keys()].sort(confrontaPagine).map(pagina => ({ pagina, righe: righe.get(pagina) }));
}

/// La pagina da mostrare: quella chiesta se il pannello la sfoglia, altrimenti la prima con
/// delle righe, altrimenti la prima. null se non ci sono pagine.
function paginaDaMostrare(pagine, richiesta) {
    const elenco = Array.isArray(pagine) ? pagine : [];
    if (elenco.length === 0) {
        return null;
    }
    if (richiesta != null && elenco.some(voce => voce.pagina === String(richiesta))) {
        return String(richiesta);
    }
    const conRighe = elenco.find(voce => voce.righe > 0);
    return (conRighe || elenco[0]).pagina;
}

/// Dove si e' fra le pagine: posizione da 1, totale, precedente e successiva (null agli estremi).
function posizioneFraLePagine(pagine, attuale) {
    const elenco = Array.isArray(pagine) ? pagine : [];
    const indice = elenco.findIndex(voce => voce.pagina === String(attuale));
    if (indice < 0) {
        return { posizione: 0, totale: elenco.length, precedente: null, successiva: null };
    }
    return {
        posizione: indice + 1,
        totale: elenco.length,
        precedente: indice > 0 ? elenco[indice - 1].pagina : null,
        successiva: indice < elenco.length - 1 ? elenco[indice + 1].pagina : null
    };
}

/// Quanti box, con zero che si dice: "3 box", "nessun box rimasto".
function quantiBox(righe) {
    const n = Number(righe) || 0;
    return n === 0 ? "nessun box rimasto" : n + " box";
}

/// La voce della tendina: "Pagina 12 \u00b7 3 box", "Pagina 7 \u00b7 nessun box rimasto".
function testoVocePagina(voce) {
    const pagina = voce != null ? voce.pagina : "?";
    return "Pagina " + pagina + " \u00b7 " + quantiBox(voce != null ? voce.righe : 0);
}

/// Il sottotitolo sotto "Pagina N": quanti box restano, detto per il pannello.
function testoSottotitoloPagina(tipo, righe) {
    const n = Number(righe) || 0;
    if (n === 0) {
        return "nessun box rimasto";
    }
    const cosa = { cambiato: "da sistemare", uscito: n === 1 ? "eliminato" : "eliminati", risolto: n === 1 ? "risolto" : "risolti" };
    return n + " box " + (cosa[tipo] || cosa.cambiato);
}

module.exports = {
    conteggio,
    conteggiVisibili,
    etichettaLinguetta,
    ordineLinguette,
    confrontaPagine,
    pagineDelPannello,
    paginaDaMostrare,
    posizioneFraLePagine,
    testoVocePagina,
    testoSottotitoloPagina
};
