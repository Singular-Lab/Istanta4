/*
 * TASK-665b78e3: caratteri a larghezza fissa in un testo del box.
 *
 * Nel BOX101 di Edro21 il prezzo e' allineato a destra e i centesimi sono in Poppins, che non ha
 * cifre tabellari: "11" e' largo quasi la meta' di "99", e con i centesimi stretti la virgola
 * scivola verso destra fino a sovrapporsi a sy_etto o ai banner. Stili di carattere per cifra no
 * (sarebbero tanti): una voce del box dichiara invece quali caratteri di quali testi devono
 * occupare la larghezza di un carattere di riferimento.
 *
 *   "spaziatureTesto": [{ "campi": ["prezzo_offerta"], "caratteri": ",(\\d+)", "comeCarattere": "9" }]
 *
 * "caratteri" e' un'espressione regolare: si regolano i caratteri di ogni corrispondenza o, se ha
 * un gruppo, solo quelli del primo gruppo (qui le cifre dopo la virgola, non gli euro). Il Plugin
 * mette subito prima di ognuno la crenatura che gli fa occupare lo spazio del riferimento con la
 * stessa formattazione: davanti alle cifre strette si apre spazio, davanti alle larghe si stringe,
 * il testo e gli stili restano quelli.
 *
 * Crenatura e non spaziatura (tracking), provato in InDesign sul BOX101: la spaziatura dell'ultimo
 * carattere di una riga non conta, la crenatura fra due caratteri si'. La crenatura prima di un
 * carattere sposta tutto quello che lo precede, quindi anche la virgola. Il carattere resta a filo
 * a destra nel suo spazio; il primo carattere del testo non ha un punto prima e non si regola.
 *
 * Qui soltanto il piano, puro: le regole del box, i caratteri da regolare, la crenatura.
 * CssFramework lo esegue sul documento (applicaSpaziatureTesto), prima del ridimensionamento.
 *
 * Esecuzione dei test: node --test tests/plugin/*.test.js
 */

const cssSpaziatureTesto = {

    /// Sotto questa differenza, nell'unita' delle misure, il carattere e' gia' largo giusto.
    TOLLERANZA: 0.001,

    /// Di quanto si alza la crenatura per misurare quanto sposta un'unita'.
    PASSO_DI_MISURA: 100,

    /// Una regola letta dalla configurazione: { campi, caratteri, comeCarattere, espressione }, con
    /// i campi non vuoti, un'espressione regolare valida e un solo carattere di riferimento. Null se
    /// non serve a niente o non si puo' usare.
    normalizzaRegola(regola) {
        if (regola == null || typeof regola !== "object") {
            return null;
        }
        const campi = (Array.isArray(regola.campi) ? regola.campi : [])
            .filter(e => typeof e === "string" && e.trim() !== "")
            .map(e => e.trim());
        const caratteri = typeof regola.caratteri === "string" ? regola.caratteri : "";
        const comeCarattere = typeof regola.comeCarattere === "string" ? regola.comeCarattere : "";
        if (campi.length === 0 || caratteri === "" || Array.from(comeCarattere).length !== 1) {
            return null;
        }
        try {
            new RegExp(caratteri, "g");
        }
        catch (e) {
            return null;
        }
        return { campi: campi, caratteri: caratteri, comeCarattere: comeCarattere };
    },

    /// Le regole di un box dalle sue voci, in ordine di precedenza: la voce del box, quella di
    /// default del kit, quella del kit di default (null dove manca). Le regole si sommano, come
    /// evitaElementiTesto; una regola uguale a una gia' presa si prende una volta sola.
    regoleDelBox(voci) {
        const regole = [];
        const viste = {};
        (Array.isArray(voci) ? voci : []).forEach(voce => {
            if (voce == null || !Array.isArray(voce.spaziatureTesto)) {
                return;
            }
            voce.spaziatureTesto.forEach(grezza => {
                const regola = cssSpaziatureTesto.normalizzaRegola(grezza);
                if (regola == null) {
                    return;
                }
                const chiave = JSON.stringify(regola);
                if (!viste[chiave]) {
                    viste[chiave] = true;
                    regole.push(regola);
                }
            });
        });
        return regole;
    },

    /// Le posizioni, nel testo, dei caratteri da regolare: quelli di ogni corrispondenza o, se
    /// l'espressione ha un gruppo, quelli del primo gruppo. In ordine, senza doppioni.
    indiciDaRegolare(testo, regola) {
        const indici = [];
        if (typeof testo !== "string" || testo === "" || regola == null) {
            return indici;
        }
        const espressione = new RegExp(regola.caratteri, "g");
        let corrispondenza;
        while ((corrispondenza = espressione.exec(testo)) !== null) {
            const intera = corrispondenza[0];
            if (intera === "") {
                espressione.lastIndex++;
                continue;
            }
            let inizio = corrispondenza.index;
            let parte = intera;
            if (corrispondenza.length > 1) {
                parte = corrispondenza[1];
                if (parte == null || parte === "") {
                    continue;
                }
                //Il gruppo sta dentro la corrispondenza: la sua prima occorrenza da' la posizione.
                inizio += intera.indexOf(parte);
            }
            for (let i = 0; i < parte.length; i++) {
                if (indici.indexOf(inizio + i) < 0) {
                    indici.push(inizio + i);
                }
            }
        }
        return indici.sort((a, b) => a - b);
    },

    /// La riga di ogni carattere, dalle lunghezze delle righe del testo in ordine (quanti caratteri
    /// ha ciascuna). Non si guarda la linea di base: nel prezzo del BOX101 virgola e centesimi hanno
    /// linee di base diverse sulla stessa riga (108,04, 103,17 e 102,93 mm, per lo spostamento della
    /// linea di base degli stili e il corsivo).
    righeDeiCaratteri(lunghezzeRighe) {
        const righe = [];
        (Array.isArray(lunghezzeRighe) ? lunghezzeRighe : []).forEach((lunghezza, riga) => {
            const quanti = Math.max(0, Math.floor(Number(lunghezza) || 0));
            for (let i = 0; i < quanti; i++) {
                righe.push(riga);
            }
        });
        return righe;
    },

    /// Vero se i caratteri dal punto "da" al punto "a" (cioe' dal carattere da al carattere a-1)
    /// stanno tutti sulla stessa riga: solo allora la distanza fra i due punti e' una larghezza.
    stessaRiga(righe, da, a) {
        if (!Array.isArray(righe) || !(a > da) || da < 0 || a - 1 >= righe.length) {
            return false;
        }
        return righe[da] === righe[a - 1];
    },

    /// Quanto sposta un'unita' di crenatura in un punto del testo: la distanza fra il carattere prima
    /// del punto e quello dopo, misurata con la crenatura di adesso e con PASSO_DI_MISURA in piu'.
    /// Dipende dal corpo del carattere che precede il punto (dopo la virgola a 22 pt vale meno che
    /// fra due cifre a 24 pt), per questo si misura invece di calcolarla. Null se non sposta niente.
    spostamentoPerUnita(distanza, distanzaPiuPasso) {
        if (distanza == null || distanzaPiuPasso == null) {
            return null;
        }
        const prima = Number(distanza);
        const dopo = Number(distanzaPiuPasso);
        if (!isFinite(prima) || !isFinite(dopo)) {
            return null;
        }
        const perUnita = (dopo - prima) / cssSpaziatureTesto.PASSO_DI_MISURA;
        return perUnita > 0 ? perUnita : null;
    },

    /// La crenatura da mettere subito prima del carattere perche' occupi lo spazio del riferimento:
    /// la differenza di larghezza diviso quanto sposta un'unita'. E' un valore assoluto, non si
    /// somma a quello che c'e': applicare di nuovo la regola da' lo stesso risultato. 0 se il
    /// carattere e' gia' largo giusto, null se le misure non servono.
    crenaturaPerLaLarghezza(larghezza, larghezzaRiferimento, perUnita) {
        if (larghezza == null || larghezzaRiferimento == null || perUnita == null) {
            return null;
        }
        const misura = Number(larghezza);
        const riferimento = Number(larghezzaRiferimento);
        const unita = Number(perUnita);
        if (!isFinite(misura) || !isFinite(riferimento) || !(unita > 0)) {
            return null;
        }
        if (Math.abs(riferimento - misura) < cssSpaziatureTesto.TOLLERANZA) {
            return 0;
        }
        return Math.round((riferimento - misura) / unita);
    }
};

module.exports = cssSpaziatureTesto;
