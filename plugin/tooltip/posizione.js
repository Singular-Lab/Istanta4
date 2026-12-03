/*
 * I20-981: dove ancorare il riquadro di un tooltip.
 *
 * In UXP l'attributo title non basta a mostrare un suggerimento su un elemento creato da
 * codice, quindi il riquadro lo disegna il plugin (Tooltip.abilitaTooltipGlobali, che usa la
 * classe .jq-tooltip di index.html). Qui sta il calcolo di dove metterlo.
 *
 * La regola non guarda mai quanto e' grande il riquadro: in UXP quella misura non e'
 * attendibile, e passando da un elemento all'altro restituiva le dimensioni del testo
 * precedente, spostando il riquadro di quella differenza. Si usano solo il rettangolo
 * dell'elemento, che e' impaginato da tempo, e i limiti massimi che imponiamo noi al riquadro:
 * il riquadro puo' essere piu' piccolo del limite, mai piu' grande, e questo basta a tenerlo
 * dentro il pannello.
 *
 * Esecuzione dei test: node --test tests/plugin/tooltipPosizione.test.js
 */

//Distanza fra l'elemento e il suo riquadro, e margine minimo dai bordi del pannello.
const DISTANZA = 6;
const BORDO = 4;
//Sotto questa altezza un riquadro non si legge: meglio metterlo dall'altra parte.
const ALTEZZA_MINIMA = 40;
//I20-1297: quanto il sottomenu si sovrappone alla tendina, e lo spazio sopra la sua prima voce.
const SOVRAPPOSIZIONE_SOTTOMENU = 2;
const MARGINE_SOTTOMENU = 4;

/// Il testo di un title, o null se non c'e' niente da mostrare.
function testoTooltip(valore) {
    if (valore == null) {
        return null;
    }

    const testo = String(valore).trim();
    return testo === "" ? null : testo;
}

/// La larghezza massima che il riquadro puo' prendere senza uscire dal pannello.
function larghezzaMassima(finestra) {
    const larghezza = numero((finestra || {}).width, 800) - (BORDO * 2);
    return larghezza > 80 ? Math.round(larghezza) : 80;
}

/// E l'altezza massima. Il pannello del plugin puo' essere basso, e un testo lungo che va a
/// capo diventa alto in fretta.
function altezzaMassima(finestra) {
    const altezza = numero((finestra || {}).height, 600) - (BORDO * 2);
    return altezza > ALTEZZA_MINIMA ? Math.round(altezza) : ALTEZZA_MINIMA;
}

/// Dove attaccare il riquadro, e quanto spazio concedergli.
///  - left oppure right: di norma left, il bordo sinistro dell'elemento. Se cosi' il riquadro
///    potrebbe uscire a destra, right: il bordo destro del riquadro si attacca a quello
///    dell'elemento e il riquadro cresce verso sinistra, e quanto sia largo non serve saperlo.
///    TASK-19c18841: prima si arretrava left di tutta la larghezza concessa (260 px), e un
///    testo corto come "Trova" compariva lontano dalla sua icona;
///  - top oppure bottom: si sceglie il lato dove c'e' piu' spazio. Ancorando il bordo
///    inferiore del riquadro (bottom) il riquadro cresce verso l'alto, e quanto sia alto non
///    serve saperlo;
///  - maxWidth e maxHeight: i limiti da mettere in stile, che rendono vera la premessa del
///    calcolo. Senza quelli il riquadro potrebbe essere piu' grande dello spazio previsto.
function ancoraggioTooltip(elemento, finestra, larghezzaDesiderata) {
    const el = elemento || {};
    const larghezzaFinestra = numero((finestra || {}).width, 800);
    const altezzaFinestra = numero((finestra || {}).height, 600);

    const banda = larghezzaMassima({ width: larghezzaFinestra });
    const desiderata = numero(larghezzaDesiderata, banda);
    const maxWidth = Math.max(80, Math.min(banda, desiderata));

    const sinistraElemento = numero(el.left, 0);
    const sopraElemento = numero(el.top, 0);
    const sottoElemento = numero(el.bottom, sopraElemento + numero(el.height, 0));
    const destraElemento = numero(el.right, sinistraElemento + numero(el.width, 0));

    //Il lato orizzontale: { left } o { right }, uno solo, e lo spazio che ne viene.
    let orizzontale = { left: Math.round(Math.max(BORDO, sinistraElemento)) };
    let larghezzaConcessa = maxWidth;

    if (sinistraElemento + maxWidth > larghezzaFinestra - BORDO) {
        const destra = Math.min(destraElemento, larghezzaFinestra - BORDO);
        const spazioVersoSinistra = destra - BORDO;
        if (spazioVersoSinistra >= 80) {
            orizzontale = { right: Math.round(larghezzaFinestra - destra) };
            larghezzaConcessa = Math.min(maxWidth, spazioVersoSinistra);
        }
        else {
            //Elemento quasi sul bordo sinistro di un pannello stretto: si arretra come prima.
            orizzontale = { left: Math.round(Math.max(BORDO, larghezzaFinestra - BORDO - maxWidth)) };
        }
    }

    const spazioSotto = (altezzaFinestra - BORDO) - (sottoElemento + DISTANZA);
    const spazioSopra = (sopraElemento - DISTANZA) - BORDO;

    if (spazioSotto >= ALTEZZA_MINIMA || spazioSotto >= spazioSopra) {
        return Object.assign({}, orizzontale, {
            top: Math.round(sottoElemento + DISTANZA),
            maxWidth: Math.round(larghezzaConcessa),
            maxHeight: Math.max(ALTEZZA_MINIMA, Math.round(spazioSotto))
        });
    }

    return Object.assign({}, orizzontale, {
        bottom: Math.round(altezzaFinestra - (sopraElemento - DISTANZA)),
        maxWidth: Math.round(larghezzaConcessa),
        maxHeight: Math.max(ALTEZZA_MINIMA, Math.round(spazioSopra))
    });
}

/// I20-1297: dove aprire il sottomenu di una voce della tendina delle azioni sul box, accanto alla voce.
/// Come per i tooltip non si misura il riquadro: larghezza e altezza del sottomenu le decide la
/// tendina (larghezza fissa, altezza dal numero delle voci), e qui si usa solo il rettangolo della voce.
///  - a destra della voce se ci sta, altrimenti a sinistra; i due riquadri si sovrappongono di
///    SOVRAPPOSIZIONE_SOTTOMENU px, come nei menu del Mac;
///  - in alto allineato alla voce, spostato in su quanto basta per non uscire dal fondo del pannello;
///  - maxHeight: oltre, il sottomenu scorre.
/// finestra.top e finestra.height sono il bordo alto e il bordo basso dello spazio concesso (per la
/// scheda ref, l'area della scheda sopra la barra in fondo al pannello); senza top, 0.
/// Restituisce { left, top, maxHeight }, oppure null se il sottomenu non sta ne' a destra ne' a
/// sinistra: in un pannello stretto la tendina lo apre al posto dell'elenco.
function ancoraggioSottomenu(voce, finestra, larghezza, altezza) {
    const v = voce || {};
    const larghezzaFinestra = numero((finestra || {}).width, 800);
    const altezzaFinestra = numero((finestra || {}).height, 600);
    const cima = numero((finestra || {}).top, 0);
    const largo = numero(larghezza, 200);
    const alto = numero(altezza, 0);

    const sinistraVoce = numero(v.left, 0);
    const destraVoce = numero(v.right, sinistraVoce + numero(v.width, 0));
    const sopraVoce = numero(v.top, 0);

    let left = null;
    if (destraVoce - SOVRAPPOSIZIONE_SOTTOMENU + largo <= larghezzaFinestra - BORDO) {
        left = destraVoce - SOVRAPPOSIZIONE_SOTTOMENU;
    }
    else if (sinistraVoce + SOVRAPPOSIZIONE_SOTTOMENU - largo >= BORDO) {
        left = sinistraVoce + SOVRAPPOSIZIONE_SOTTOMENU - largo;
    }
    else {
        return null;
    }

    const maxHeight = Math.max(ALTEZZA_MINIMA, altezzaFinestra - cima - (BORDO * 2));
    const altezzaVera = Math.min(alto, maxHeight);
    let top = sopraVoce - MARGINE_SOTTOMENU;
    if (top + altezzaVera > altezzaFinestra - BORDO) {
        top = altezzaFinestra - BORDO - altezzaVera;
    }
    top = Math.max(cima + BORDO, top);

    return { left: Math.round(left), top: Math.round(top), maxHeight: Math.round(maxHeight) };
}

/// I20-1297: dove aprire l'elenco di una tendina sotto (o sopra) il suo pulsante. A differenza dei
/// tooltip l'altezza la conosciamo, perche' la decide la tendina dal numero delle voci: sotto se ci
/// sta, altrimenti dalla parte con piu' spazio, e oltre lo spazio l'elenco scorre. In orizzontale
/// come i tooltip: dal bordo sinistro del pulsante, o dal destro se a sinistra uscirebbe.
/// finestra come per ancoraggioSottomenu. Restituisce { left oppure right, top, maxHeight, maxWidth }.
function ancoraggioElenco(pulsante, finestra, larghezza, altezza) {
    const p = pulsante || {};
    const larghezzaFinestra = numero((finestra || {}).width, 800);
    const altezzaFinestra = numero((finestra || {}).height, 600);
    const cima = numero((finestra || {}).top, 0);
    const alto = numero(altezza, 0);

    const orizzontale = ancoraggioTooltip(p, { width: larghezzaFinestra, height: altezzaFinestra }, larghezza);
    const sopraPulsante = numero(p.top, 0);
    const sottoPulsante = numero(p.bottom, sopraPulsante + numero(p.height, 0));
    const spazioSotto = (altezzaFinestra - BORDO) - (sottoPulsante + DISTANZA);
    const spazioSopra = (sopraPulsante - DISTANZA) - (cima + BORDO);

    const risultato = { maxWidth: orizzontale.maxWidth };
    if (orizzontale.right != null) { risultato.right = orizzontale.right; } else { risultato.left = orizzontale.left; }

    if (alto <= spazioSotto || spazioSotto >= spazioSopra) {
        risultato.top = Math.round(sottoPulsante + DISTANZA);
        risultato.maxHeight = Math.max(ALTEZZA_MINIMA, Math.round(spazioSotto));
    }
    else {
        const usato = Math.min(alto, spazioSopra);
        risultato.top = Math.round(sopraPulsante - DISTANZA - usato);
        risultato.maxHeight = Math.max(ALTEZZA_MINIMA, Math.round(spazioSopra));
    }
    return risultato;
}

function numero(valore, predefinito) {
    const n = Number(valore);
    return isNaN(n) ? predefinito : n;
}

module.exports = {
    DISTANZA,
    BORDO,
    ALTEZZA_MINIMA,
    SOVRAPPOSIZIONE_SOTTOMENU,
    MARGINE_SOTTOMENU,
    testoTooltip,
    larghezzaMassima,
    altezzaMassima,
    ancoraggioTooltip,
    ancoraggioSottomenu,
    ancoraggioElenco
};
