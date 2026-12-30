/* ============================================================================
   TIMONE - il piano di rimpaginazione del Marketing (j252, primo pezzo: si guarda)

   Sta in un file suo, servito da wwwroot/js, e non dentro Dettaglio.cshtml: di quel file si
   tocca solo il bottone della barra e la riga che carica questo script. Il motivo sta nella
   specifica (claude/timone-specifica.md 2.1): dentro Dettaglio.cshtml passano correzioni,
   timbri, OK visto, Edit avanzato, propagazioni, policy e semaforo, ed e' il file piu'
   delicato del progetto. Qui non si tocca nessuna riga di quella roba.

   Cosa sa fare (al 28/09): la pagina si smorza e le referenze del piano si disegnano sopra le
   loro posizioni vere, dentro la griglia scelta; si spostano trascinandole, dal numerino o dal
   bottone «sposta a pagina»; si tolgono dal volantino mandandole in uno dei tre pannelli a
   sinistra - in sospeso, fuori volantino, eliminate - e da li' si rimettono in pagina. Tutto
   resta nella bozza finche' non si preme SALVA. Restano da fare i gruppi e l'esportazione.

   Come si incastra nel telaio dell'editor (misure lette da Dettaglio.cshtml): .barra_alta e'
   alta 80px, .barra e' larga 100px a sinistra, .area sta a left:100px/top:80px,
   .pannello_pagine sta a destra (300px, z-index 98).
   Quindi: la barra del timone si mette SOTTO la barra alta per tutta la larghezza; i due
   pannelli del timone stanno a SINISTRA, sopra la barra degli strumenti, che a timone aperto
   non serve; il PANNELLO DELLE PAGINE resta dov'e' a destra, perche' cambiare pagina serve -
   si abbassa solo quel tanto che basta a non finire sotto la barra del timone. Per cambiare
   pagina ci sono sia le miniature sia le frecce nella barra, che fanno finta di cliccare la
   miniatura giusta: il codice dell'editor resta quello che e'.
   ============================================================================ */
(function () {
    'use strict';

    // la cartella sotto cui e' pubblicato Correggo4, con la barra finale (la scrive Dettaglio.cshtml)
    var C4_BASE = window.C4_BASE || '/';

    // l'id del volantino sta nell'indirizzo: /Volantini/Dettaglio/6
    var pezzi = location.pathname.split('/').filter(function (p) { return p.length > 0; });
    var ID_VOL = parseInt(pezzi[pezzi.length - 1], 10);
    if (!ID_VOL) return;

    var bottone = document.getElementById('tTimone');
    if (!bottone) return;

    /* piano   = la BOZZA su cui si lavora: e' solo nel browser, il server non ne sa niente
       salvato = una copia esatta di quello che ha risposto il server l'ultima volta
       modifiche = quante cose si sono cambiate dall'ultimo salvataggio
       La regola (specifica 10bis): quello che vedi e' tuo finche' non premi SALVA. */
    var piano = null;
    var salvato = null;
    var modifiche = 0;
    var aperto = false;

    /* ---------- lo stile: tutto qui dentro, niente nel foglio di stile dell'editor ---------- */
    var STILE = `
/* Il bottone sta in alto, nella barra verde acqua, accanto all'info (Michele, 28/09): blu con
   il bordino bianco, cosi' si stacca da tutto il resto e non si confonde con gli strumenti di
   correzione, che sono un'altra cosa. */
/* I20-1191: REPORT COMPLETO, accanto, con la stessa forma */
#tTimone, #tReportCompleto { height: 36px; padding: 0 18px; border: 2px solid #fff; border-radius: 9px;
           background: #1f5fd0; color: #fff; font: inherit; font-size: 13px; font-weight: 800;
           letter-spacing: .7px; cursor: pointer; vertical-align: middle; margin-right: 6px;
           box-shadow: 0 1px 3px rgba(0,0,0,.18); white-space: nowrap; }
#tTimone:hover { background: #2a72ee; }
/* I20-1194: ma senza il blu pieno, che lo metteva troppo in vista: solo il contorno bianco sul verde
   acqua della barra. Il pulsante pieno resta MENABÒ AVANZATO. */
#tReportCompleto { background: transparent; box-shadow: none; }
#tReportCompleto:hover { background: rgba(255,255,255,.18); }
#tReportCompleto[disabled] { opacity: .7; cursor: progress; }
#tTimone.acceso { background: #fff; color: #1f5fd0; }

/* la barra del timone: sotto la barra alta, a destra della barra degli strumenti */
/* I20-1190: a finestra stretta la barra VA A CAPO invece di uscire dallo schermo (si perdevano
   REPORT e CHIUDI). E' alta almeno 42px, come sempre; quando va su due righe e' piu' alta, e
   tutto quello che sta sotto scende con lei: la sua altezza vera sta in --tim-h (vedi
   altezzaBarra), e i 122 px che erano scritti a mano ovunque sono diventati 80px + --tim-h.
   Allo stesso modo i pannelli a sinistra sono larghi --tim-pan: 240px come sempre, ma non piu'
   del 22% della finestra (minimo 170px). Sopra i 1100px circa non cambia niente. */
:root { --tim-h: 42px; --tim-pan: clamp(170px, 22vw, 240px); }
#tim_barra { position: fixed; left: 0; right: 0; top: 80px; min-height: 42px; z-index: 105;
             background: #1d5b55; color: #fff; display: none; align-items: center; gap: 4px 12px;
             flex-wrap: wrap; padding: 5px 12px; font-size: 13px; font-weight: 600; box-sizing: border-box;
             border-top: 2px solid #0f3d39; }
#tim_barra.visibile { display: flex; }
#tim_barra .tit { font-size: 15px; letter-spacing: .6px; }
#tim_barra .stato { font-weight: 400; opacity: .93; }
/* I20-1189: su una riga sola. A finestra stretta andava a capo parola per parola e usciva dalla barra,
   che e' alta 42px: ora si accorcia coi puntini e il testo intero sta nel suggerimento (title). */
#tim_barra .sola_lettura { background: #ffffff26; padding: 3px 9px; border-radius: 6px; font-weight: 400;
                           white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
                           min-width: 0; max-width: 360px; flex: 0 1 auto; }
#tim_barra .destra { margin-left: auto; display: flex; gap: 8px; align-items: center; min-width: 0; }
#tim_barra .destra > :not(.sola_lettura) { flex-shrink: 0; }
/* j309: l'icona della guida, bordeaux perche' e' del timone (il blu e' l'info dell'editor) */
#tim_guida { display: inline-flex; align-items: center; justify-content: center;
             width: 25px; height: 25px; border-radius: 50%; background: #7a1e2d; color: #fff;
             font: 700 15px/1 Georgia, serif; text-decoration: none; flex: 0 0 25px;
             border: 1px solid #ffffff55; }
#tim_guida:hover { background: #fff; color: #7a1e2d; border-color: #fff; }
#tim_barra button { border: 0; border-radius: 6px; padding: 6px 13px; cursor: pointer;
                    font: inherit; font-weight: 700; background: #ffffff2e; color: #fff; }
#tim_barra button.chiaro { background: #fff; color: #1d5b55; }
#tim_barra button[disabled] { opacity: .45; cursor: default; }
#tim_barra .freccia { padding: 4px 11px; font-size: 16px; line-height: 1; }
/* il salto di pagina scrivendo il numero (Michele, 28/09: «su altri clienti arriviamo a 40 pagine») */
#tim_barra .vaipag { display: inline-flex; gap: 3px; align-items: center; font-size: 11.5px;
                     font-weight: 400; opacity: .93; }
#tim_barra .vaipag .freccia { padding: 3px 9px; }
/* nowrap: senza questo «di 4» si spezzava su due righe dentro la barra alta 42px */
#tim_barra .vaipag .su { margin-left: 3px; white-space: nowrap; }
#tim_barra .vaipag input { width: 42px; border: 1px solid #ffffff5c; border-radius: 5px;
                           background: #ffffff1f; color: #fff; font: inherit; font-size: 12px;
                           font-weight: 800; text-align: center; padding: 3px 2px; }
#tim_barra .vaipag input:focus { outline: 0; border-color: #fff; background: #ffffff33; }
#tim_barra .vaipag .su b { font-weight: 800; }
/* IST-627: la ricerca per codice, dopo lo zoom. L'esito sta accanto al campo e non in un avviso,
   perche' cambiando pagina il timone si ridisegna e gli avvisi (tim_messaggio) se ne vanno. */
#tim_barra .cerca { display: inline-flex; gap: 6px; align-items: center; min-width: 0; }
#tim_barra .cerca .campo { position: relative; display: inline-flex; }
#tim_barra .cerca svg { position: absolute; left: 6px; top: 50%; transform: translateY(-50%);
                        width: 13px; height: 13px; fill: #ffffffb3; pointer-events: none; }
#tim_barra .cerca input { width: 112px; border: 1px solid #ffffff5c; border-radius: 5px;
                          background: #ffffff1f; color: #fff; font: inherit; font-size: 12px;
                          font-weight: 700; padding: 3px 6px 3px 23px; }
#tim_barra .cerca input::placeholder { color: #ffffffa6; font-weight: 400; }
#tim_barra .cerca input:focus { outline: 0; border-color: #fff; background: #ffffff33; }
#tim_barra .cerca .esito { font-size: 11.5px; font-weight: 700; white-space: nowrap; }
#tim_barra .cerca .esito.no { color: #ffd166; }
.tim_casella.cercata { outline: 4px solid #ffb703; outline-offset: 2px; z-index: 6; }
.tim_casella.cercata.lampo { animation: tim_lampo .45s ease-in-out 4 alternate; }
@keyframes tim_lampo { from { outline-color: #ffb703; } to { outline-color: #ffb70300; } }
.tim_pan .voce.cercata { border-color: #ffb703; box-shadow: 0 0 0 2px #ffb703; background: #fff8e1; }

/* Lo zoom, uguale a quello dell'editor. Serve perche' i pannelli del timone stanno sopra la
   barra degli strumenti e coprono proprio la barretta dello zoom: senza questo non si potrebbe
   piu' ingrandire (Michele, 28/09: "a tratti sembra tutto troppo piccolo e difficile da
   leggere"). Non e' uno zoom nuovo: gira la manopola di quello che c'e' gia'. */
#tim_zoom { display: inline-flex; align-items: center; gap: 5px; }
#tim_zoom button { border: 0; border-radius: 6px; background: #ffffff2e; color: #fff; font: inherit;
                   font-size: 15px; font-weight: 800; line-height: 1; width: 24px; height: 24px;
                   padding: 0; cursor: pointer; }
#tim_zoom button.testo { width: auto; padding: 0 8px; font-size: 11px; font-weight: 700; height: 24px; }
#tim_zoom button:hover { background: #fff; color: #1d5b55; }
/* IST-626: acceso quando le pagine sono affiancate; e la pagina di cui parla la barra ha il bordo */
#tim_zoom button#tim_affianca.acceso { background: #ffd166; color: #1d5b55; }
body.tim_on .foglio.tim_barra { box-shadow: 0 0 0 3px #ffd166, 0 1px 6px rgba(0,0,0,.22); }
#tim_zoom input[type=range] { width: 92px; accent-color: #ffd166; cursor: pointer; }
#tim_zoom .q { font-size: 11.5px; font-weight: 700; min-width: 34px; text-align: right; }

/* la riga di stato cede lo spazio agli altri quando la barra e' stretta */
#tim_barra .stato { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#tim_occhio { padding: 5px 9px; line-height: 0; }
#tim_occhio svg { width: 19px; height: 19px; display: block; fill: #fff; }
#tim_occhio.acceso { background: #fff; }
#tim_occhio.acceso svg { fill: #1d5b55; }
#tim_barra .sbirciando { background: #ffffff26; padding: 3px 9px; border-radius: 6px; font-weight: 400; }

/* A TIMONE APERTO: il volantino impaginato che sta sotto si spegne quasi del tutto, e i segni
   delle correzioni si fanno da parte. Michele (28/09): se la griglia ha piu' caselle dei
   prodotti veri, vedersi sotto i doppioni confonde e basta, quindi qui si va giu' pesante.
   (Questo blocco era sparito per un mio errore in j255, quando ho tolto il bottone della
   finestra dalla barra: avevo tagliato un pezzo di stile piu' largo del dovuto.) */
/* I tre pannelli del timone stanno a SINISTRA, sopra la barra degli strumenti: a timone aperto
   note, timbri e OK visto non si usano, mentre il PANNELLO DELLE PAGINE a destra serve eccome -
   Michele (28/09) se n'e' accorto subito: coprendolo non riusciva piu' a cambiare pagina. Quindi
   quello resta dov'e', si abbassa soltanto di quel tanto che serve a non finire sotto la barra
   verde del timone. */
/* j310 - LA «i» BLU DI CORREGGO SPARISCE A TIMONE APERTO. Michele (29/09): col timone aperto
   la guida che serve e' quella del timone (la «i» bordeaux nella striscia), non il manuale di
   Correggo, e due «i» vicine di due colori diversi confondono.
   Si usa visibility e NON display:none di proposito: .barra_alta .destra e' una fila float:right,
   quindi togliendo l'elemento dal flusso tutta la fila (TIMONE, il nome utente, ESCI) scivolerebbe
   di ~48px ogni volta che si apre e si chiude il timone. Con visibility il posto resta occupato e
   niente si muove - e' la regola che Michele ha dettato in j302: le icone devono stare ferme.
   L'elemento sta FUORI dal foglio, percio' il velo di sotto non lo tocca: serve questa riga. */
body.tim_on .barra_alta .legenda_btn { visibility: hidden; }
body.tim_on .area { top: calc(80px + var(--tim-h)); left: calc(var(--tim-pan) + 10px); }
body.tim_on .pannello_pagine { top: calc(90px + var(--tim-h)); height: calc(100% - 108px - var(--tim-h)); }
body.tim_on .foglio { background: #10171c; }
body.tim_on .foglio img.pagina { filter: brightness(.14) saturate(.18) contrast(.9); }
/* Questa riga spegne tutto quello che sta sul foglio e non e' del timone: e' lei che fa il velo
   sull'impaginato di prima. Le eccezioni vanno elencate una per una.
   DIFETTO DI j280, sistemato in j281: mi ero dimenticato .tim_bloccata, che nasce anche lei
   figlia del foglio. Risultato: la casella bloccata veniva disegnata giusta ma poi spenta a
   opacity .05 - si vedeva un'ombra del divieto invece del divieto - e con pointer-events none
   non si riusciva nemmeno a premere la ✕ per liberarla. Chi aggiunge un pezzo nuovo del timone
   dentro il foglio deve ricordarsi di aggiungerlo qui, sennò succede di nuovo. */
body.tim_on .foglio > *:not(img):not(.tim_casella):not(.tim_cella):not(.tim_bloccata) {
    opacity: .05; pointer-events: none; }

/* L'OCCHIETTO: si sbircia com'era impaginato prima. Il timone si toglie di mezzo per un attimo
   - caselle e griglia spariscono - e la pagina torna come si vede normalmente. Si ripreme e si
   torna al timone: non si perde niente, la bozza resta dov'e'. */
body.tim_sbircia .foglio { background: #fff; }
body.tim_sbircia .foglio img.pagina { filter: none; }
body.tim_sbircia .foglio > *:not(img):not(.tim_casella):not(.tim_cella):not(.tim_bloccata) { opacity: 1; }
body.tim_sbircia .tim_cella, body.tim_sbircia .tim_casella,
body.tim_sbircia .tim_bloccata { display: none; }
/* la bozza: quante modifiche non salvate, e i due bottoni */
#tim_barra .sporco { background: #ffd166; color: #4a3200; font-weight: 700; font-size: 12px;
                     padding: 4px 10px; border-radius: 10px; }
#tim_barra button.salva { background: #ffd166; color: #4a3200; }
/* j317: FATTO. Verde pieno e non giallo: SALVA e' una cosa che si fa dieci volte al giorno,
   questo si preme una volta sola alla fine, e si deve distinguere al volo da SALVA che gli sta
   accanto - premere l'uno per l'altro farebbe danno. */
#tim_barra button.fatto { background: #1d7a4f; color: #fff; }
#tim_barra button.fatto:hover { background: #22915d; }
#tim_barra .rimetti { font-size: 11px; font-weight: 400; opacity: .8; color: #fff;
                      text-decoration: underline; cursor: pointer; background: none; border: 0;
                      padding: 0; font-family: inherit; }
#tim_barra .rimetti:hover { opacity: 1; }

/* la scelta della griglia, nella barra */
/* Le griglie sono rettangolini in fila, non un menu a tendina (Michele, 28/09): quella in
   vigore adesso e' evidenziata, le altre sono li' da scegliere. Sparisce anche la voce "come
   impaginata": se la pagina non ha ancora una griglia scelta, si indovina dall'impaginato e si
   evidenzia quella - cosi' il rettangolo evidenziato rispecchia sempre come la pagina e' fatta
   davvero. */
/* nowrap anche qui: «griglia 2x3 \u25BE» andava a capo e si leggeva male (Michele, 29/09:
   «si vedono malissimo le cose») */
#tim_bgriglia { white-space: nowrap; height: 28px; padding: 0 12px; border: 2px solid #ffffff5c; border-radius: 7px;
                background: #ffffff1f; color: #fff; font: inherit; font-size: 12px; font-weight: 700;
                cursor: pointer; }
#tim_bgriglia:hover { background: #ffffff38; }
#tim_bgriglia.aperto { background: #fff; color: #1d5b55; border-color: #fff; }

/* La finestrella per scegliere la griglia (Michele, 28/09: non tutte in fila orizzontale, ma una
   finestra che si apre). Ogni griglia si vede disegnata in piccolo, cosi' si capisce la forma
   prima di sceglierla, e quella in vigore ha il rettangolo intorno. */
#tim_scelta { position: fixed; top: calc(86px + var(--tim-h)); left: calc(var(--tim-pan) + 18px); z-index: 106; width: 336px;
              background: #fff; border: 2px solid #1d5b55; border-radius: 10px; padding: 14px 16px;
              box-shadow: 0 12px 30px rgba(0,0,0,.4); font-size: 13px; color: #1f2a30; }
#tim_scelta h4 { margin: 0 0 3px; font-size: 14px; color: #1d5b55; }
#tim_scelta .quante { color: #7c8a91; font-size: 12px; margin-bottom: 11px; }
#tim_scelta .opzioni { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 9px; }
#tim_scelta .opzioni button { border: 2px solid #dfe5e8; border-radius: 8px; background: #fff;
                              padding: 8px 5px 6px; cursor: pointer; font: inherit; color: inherit;
                              display: flex; flex-direction: column; align-items: center; gap: 5px; }
#tim_scelta .opzioni button:hover { border-color: #46a9a2; }
#tim_scelta .opzioni button.scelta { border-color: #1d5b55; background: #e8f7f4;
                                     box-shadow: 0 0 0 2px #1d5b5540; }
#tim_scelta .opzioni button[disabled] { opacity: .3; cursor: default; }
#tim_scelta .opzioni button[disabled]:hover { border-color: #dfe5e8; }
#tim_scelta .mini { display: grid; gap: 2px; width: 46px; height: 46px; }
#tim_scelta .mini i { background: #9cdcd8; border-radius: 1px; display: block; }
#tim_scelta .opzioni button.scelta .mini i { background: #1d5b55; }
#tim_scelta .nome { font-size: 12px; font-weight: 800; line-height: 1; }
#tim_scelta .posti { font-size: 10.5px; color: #7c8a91; line-height: 1; }
#tim_scelta .fondo { margin-top: 13px; text-align: right; }
#tim_scelta .fondo button { border: 0; border-radius: 7px; padding: 7px 16px; cursor: pointer;
                            font: inherit; font-weight: 700; background: #e9edef; color: #4a5860; }
#tim_barra .etg { font-weight: 400; opacity: .9; }

/* le caselle vuote della griglia, disegnate sotto le referenze */
.tim_cella { position: absolute; z-index: 50; box-sizing: border-box;
             border: 1px dashed #ffffffb0; background: #1d5b5526; }
.tim_cella span { position: absolute; right: 2px; bottom: 1px; color: #fff; opacity: .55;
                  font-size: 11px; font-weight: 700; }

/* ---------- LE CASELLE BLOCCATE (j280) ----------
   Michele, 28/09: «l'utente puo' decidere se bloccare una posizione perche' magari non ci vuole
   niente in quel punto, perche' ci vorra' un qualcosa di grafico. Metterei tipo un divieto
   d'accesso». Si blocca da tre parti: il divieto che compare passando sopra una casella vuota,
   il divieto da trascinare che sta nella barra, e il pulsante sul box di una referenza. */
.tim_cella .blocca { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
                     display: none; border: 0; border-radius: 50%; background: #ffffffe0;
                     padding: 3px; cursor: pointer; line-height: 0; }
.tim_cella:hover .blocca { display: block; }
.tim_cella .blocca svg { width: 22px; height: 22px; display: block; fill: #e0483c; }
.tim_cella .blocca:hover svg { fill: #9b2a22; }

/* La casella bloccata (j280, rifatta in j281 su indicazione di Michele): fondo SCURO con le
   righine rosse, il divieto rosso con la striscia bianca e la scritta BLOCCATA in bianco. Il
   fondo scuro non e' un vezzo: una casella bianca sembrerebbe un box vuoto da riempire, mentre
   qui il senso e' «qui non si mette niente». */
.tim_bloccata { position: absolute; z-index: 62; box-sizing: border-box;
                border: 2px solid #e0483c; border-radius: 4px; cursor: default;
                background: #1b2226;
                background-image: repeating-linear-gradient(45deg,
                    #e0483c2e 0 10px, #ffffff00 10px 20px);
                display: flex; flex-direction: column; align-items: center; justify-content: center;
                gap: 5px; overflow: hidden; }
.tim_bloccata svg { width: 40%; max-width: 52px; height: auto; fill: #e0483c;
                    pointer-events: none; }
.tim_bloccata .dice { font-size: 11px; font-weight: 800; color: #fff; letter-spacing: 1.2px;
                      text-transform: uppercase; pointer-events: none;
                      text-shadow: 0 1px 3px rgba(0,0,0,.6); }
.tim_bloccata .libera { position: absolute; right: 2px; top: 2px; display: none; border: 0;
                        border-radius: 4px; background: #9b2a22; color: #fff; font: inherit;
                        font-size: 12px; font-weight: 800; line-height: 1; padding: 3px 6px;
                        cursor: pointer; }
.tim_bloccata:hover .libera { display: block; }

/* il divieto da trascinare, nella barra */
#tim_divieto { display: inline-flex; align-items: center; gap: 5px; cursor: grab;
               border: 1px solid #ffffff5c; border-radius: 6px; padding: 2px 7px;
               font-size: 11px; font-weight: 700; }
#tim_divieto:hover { background: #ffffff26; }
#tim_divieto svg { width: 16px; height: 16px; fill: #e0483c; pointer-events: none; }
#tim_divieto.sipiglia { opacity: .5; }

/* le caselle disegnate sopra la pagina, alla geometria vera del box */
.tim_casella { position: absolute; z-index: 60; box-sizing: border-box;
               border: 2px solid #35c4b5; background: #fff;
               border-radius: 4px; overflow: hidden; cursor: default;
               box-shadow: 0 2px 8px rgba(0,0,0,.45); }
.tim_casella .num { position: absolute; left: 0; top: 0; z-index: 2; background: #1d5b55; color: #fff;
                    font-size: 11px; line-height: 16px; padding: 0 5px; border-radius: 0 0 4px 0;
                    font-weight: 700; }
.tim_casella.in_griglia { border-color: #ffd166; }
/* LA STRISCIA DEI COMANDI SI VEDE COL MOUSE SOPRA, E PUO' USCIRE DALLA CASELLA.
   Prima stava sempre in vista, dentro una casella che la taglia (overflow: hidden): con la griglia
   2x3 ci stava per un pelo, ma basta bloccare una casella e la pagina passa a 3x4 - le caselle si
   stringono e gli ultimi due pulsanti, graffetta e divieto, finiscono fuori. Michele, 29/09, dopo
   avere bloccato una casella: «non so cosa tu abbia fatto ma lo vedo sempre così».
   E non era una questione di misure: la striscia sta in 210 pixel e nella griglia 5x4 le caselle
   ne hanno 146. Non c'e' larghezza che basti sempre, quindi non si taglia piu': col mouse sopra la
   casella diventa overflow: visible e la striscia esce dai bordi, intera. Senza mouse resta solo
   il numero della casella, e la scheda si legge pulita.
   E' la stessa regola delle maniglie per allargare, che da j275 compaiono solo col mouse sopra. */
/* IL COLORE E' BORDEAUX e non il verde del timone: Michele, 29/09, «la barra degli strumenti
   facciamola di un altro colore.. facciamola tipo bordeaux così risalta di più». Il verde e' il
   colore di tutto il resto - le strisce dei codici, i pannelli, la griglia - e la barra ci si
   perdeva dentro. Il numero della casella resta verde: non e' la barra, e' la casella. */
.tim_casella .cmd { position: absolute; left: 0; top: 0; z-index: 3; display: none; gap: 3px;
                    align-items: center; background: #7a1e2d; border-radius: 0 0 5px 0;
                    padding: 2px 3px 3px 2px; }
.tim_casella.mobile:hover .cmd { display: flex; }
/* col mouse sopra la casella lascia uscire la striscia e passa davanti alle vicine */
.tim_casella.mobile:hover { overflow: visible; z-index: 80; }
/* il numero c'e' sempre, e si fa da parte quando arriva la striscia */
.tim_casella.mobile:hover .num { display: none; }
/* Sulle caselle dell'ultima colonna la striscia esce a SINISTRA invece che a destra, sennò
   andrebbe a finire oltre il bordo del foglio - e se il foglio taglia, si ritorna al problema di
   prima con i pulsanti mozzati. Quale delle due lo decide chi disegna, misurando il foglio. */
.tim_casella .cmd.a_sinistra { left: auto; right: 0; border-radius: 0 0 0 5px; }
/* IL MENU DEL NUMERO DI CASELLA HA UNA LARGHEZZA FISSA, e non e' un vezzo.
   Un <select> chiuso si fa largo quanto la sua opzione piu' lunga. Le caselle bloccate nell'elenco
   si chiamano «5 (bloccata)», quindi BASTAVA BLOCCARE UNA CASELLA perche' il menu di TUTTE le
   referenze della pagina diventasse cinque volte piu' largo, la striscia dei comandi si allargasse
   con lui e gli ultimi pulsanti finissero tagliati fuori dalla casella. Michele, 29/09, con la
   foto davanti: «errore di visualizzazione se si blocca un box: le icone sul box si allargano
   tutte, non va bene, devono rimanere il piu' statiche possibile».
   La larghezza fissa non taglia niente di utile: chiuso il menu mostra solo la casella scelta, che
   e' un numero, e una bloccata non si puo' scegliere. L'elenco aperto resta largo quanto serve e
   la parola «bloccata» si legge tutta. */
.tim_casella .cmd select { flex: 0 0 auto; width: 46px; height: 19px; border: 0; border-radius: 3px;
                           background: #fff; color: #7a1e2d; font: inherit; font-size: 11px;
                           font-weight: 800; padding: 0 1px; cursor: pointer; }
/* flex: 0 0 auto anche sui pulsanti: dentro un flex che non ci sta, per difendersi, i figli si
   stringono - e le icone si deformavano invece di restare quadrate. Meglio che la striscia sfori e
   venga tagliata dal bordo della casella, come faceva prima, che avere pulsanti di misura variabile:
   Michele li vuole «il piu' statici possibile». */
.tim_casella .cmd button { flex: 0 0 auto; height: 19px; border: 0; border-radius: 3px;
                           background: #ffffff33; color: #fff; font: inherit; font-size: 10px;
                           font-weight: 700; padding: 0 7px; cursor: pointer; white-space: nowrap; }
.tim_casella .cmd button:hover { background: #fff; color: #7a1e2d; }
.tim_casella .cmd button.icona { padding: 0 5px; line-height: 0; }
.tim_casella .cmd button.icona svg { width: 13px; height: 13px; display: block; fill: #fff; }
.tim_casella .cmd button.icona:hover svg { fill: #7a1e2d; }
.tim_casella .cmd button.cestino:hover { background: #fff; }
.tim_casella .cmd button.cestino:hover svg { fill: #9b2a22; }
/* il divieto sul box e' rosso anche da fermo: se prendesse il bianco degli altri, la striscia
   bianca in mezzo lo farebbe sparire */
/* Il divieto ha il pulsante BIANCO: il suo disco e' rosso, e su un fondo bordeaux un rosso su
   rosso non si vedrebbe. Bianco fa anche la cosa giusta - e' l'unico pulsante diverso, ed e'
   quello che blocca la casella. */
.tim_casella .cmd button.divieto { background: #fff; }
.tim_casella .cmd button.divieto svg { fill: #d4322a; }
.tim_casella .cmd button.matita:hover { background: #fff; }
.tim_casella .cmd button.matita:hover svg { fill: #1d5b55; }
/* la matita da sola (timone in sola lettura) sta in alto a destra, per non coprire il numero */
.tim_casella .cmd.sola_matita { left: auto; right: 0; border-radius: 0 0 0 4px; }

/* ---------- LA SCHEDA DELL'EDIT AVANZATO SOPRA IL TIMONE (j286) ----------
   La scheda e' quella che c'e' gia' nell'editor: il suo velo sta a z-index 100 e la finestra a
   101, mentre la barra e i pannelli del timone stanno a 105 e le finestrelle fino a 108. Senza
   queste due righe la scheda si aprirebbe SOTTO il timone, col titolo e il CHIUDI coperti dalla
   barra e la colonna di sinistra coperta dai pannelli: si vedrebbe ma non si potrebbe usare.
   Il «top» la fa partire sotto la barra del timone, cosi' la barra resta in vista. */
body.tim_on .velo { z-index: 109; }
/* IL RIMPICCIOLIMENTO AL 75% E' STATO TOLTO (j306), e la storia va raccontata per intero perche'
   e' un giro completo.
   In j287 Michele aveva chiesto «ok ma fai tutto più piccolo.. sennò non si vedono i loghi da
   aggiungere»: nella prima colonna il ritaglio del prodotto prendeva quasi tutta l'altezza e
   l'elenco dei loghi finiva sotto il bordo. Avevo rimpicciolito TUTTA la scheda al 75% (misure
   divise per 0.75 e poi riscalate: per questo c'erano width e height invece di right e bottom).
   Poi in j288 il ritaglio e' stato ristretto alla sola referenza, quindi la prima colonna si e'
   svuotata e i loghi si vedono senza bisogno di rimpicciolire niente: del 75% e' rimasto solo il
   difetto, cioe' che ogni scritta si vedeva a tre quarti della sua misura. Michele, 29/09: «ora la
   schermata di edit avanzato ha le scritte troppo piccole».
   Quindi adesso dal timone la scheda e' grande esattamente come nell'editor normale: una
   differenza in meno da mantenere. Restano il top (per non finire sotto la barra del timone) e i
   due z-index, che servono ancora.
   SE SI RIMETTESSE: le scritte tornerebbero a 9 pixel invece di 12, e non si guadagnerebbe niente,
   perche' il problema che il 75% risolveva l'ha risolto j288 in un altro modo. */
/* i pannelli che coprono i vicini nel ritaglio della scheda (j288). Si vedono solo col timone
   aperto: appena si chiude, la scheda dell'editor torna quella di prima anche se i pannelli
   restassero appesi. Il colore e' quello del fondo della scheda, cosi' sembra spazio vuoto e non
   una toppa; niente clic, perche' sotto ci sono le ombre delle correzioni. */
.tim_copri { display: none; }
body.tim_on .modale .ritaglio .tim_copri {
    display: block; position: absolute; z-index: 5; background: #bbbbbb; pointer-events: none; }

body.tim_on .modale {
    z-index: 110;
    top: calc(84px + var(--tim-h)); left: 8px; right: 8px; bottom: 8px;
}
.tim_casella .cmd button.divieto:hover { background: #fff; }
.tim_casella .cmd button.divieto:hover svg { fill: #9b2a22; }

/* la finestrella del cestino: fuori volantino o eliminata, decide l'utente */
#tim_cestino { position: fixed; z-index: 107; background: #fff; border: 2px solid #1d5b55;
               border-radius: 10px; padding: 11px 13px; font-size: 13px; color: #1f2a30;
               box-shadow: 0 10px 28px rgba(0,0,0,.4); width: 250px; }
#tim_cestino h5 { margin: 0 0 8px; font-size: 13px; color: #1d5b55; }
#tim_cestino button { display: flex; gap: 8px; align-items: flex-start; width: 100%;
                      text-align: left; border: 2px solid #dfe5e8;
                      border-radius: 8px; background: #fff; padding: 7px 10px; cursor: pointer;
                      font: inherit; font-size: 12.5px; font-weight: 700; color: #1f2a30;
                      margin-bottom: 7px; }
#tim_cestino button:hover { border-color: #46a9a2; }
#tim_cestino button.rossa:hover { border-color: #9b2a22; color: #9b2a22; }
#tim_cestino button small { display: block; font-weight: 400; font-size: 11px; color: #7c8a91;
                            margin-top: 2px; }
/* la stessa icona che poi si ritrova sulla testa del pannello dove la referenza va a finire
   (Michele, 28/09): qui si scegle, la' si ritrova. */
#tim_cestino button svg { flex: 0 0 17px; width: 17px; height: 17px; margin-top: 1px;
                          fill: #1d5b55; pointer-events: none; }
#tim_cestino button.rossa svg { fill: #9b2a22; }

/* la finestrella per scegliere la pagina di destinazione */
#tim_pagine { position: fixed; z-index: 107; background: #fff; border: 2px solid #1d5b55;
              border-radius: 10px; padding: 11px 13px; font-size: 13px; color: #1f2a30;
              box-shadow: 0 10px 28px rgba(0,0,0,.4); }
#tim_pagine h5 { margin: 0 0 3px; font-size: 13px; color: #1d5b55; }
#tim_pagine .sotto { color: #7c8a91; font-size: 11.5px; margin-bottom: 9px; }
/* Michele, 28/09: «nel test ci sono 4 pagine, ma su altri clienti arriviamo a 40». Con 40 pagine
   un quadratino per pagina su 4 colonne faceva 10 file e la finestrella usciva dallo schermo.
   Adesso: si scrive il numero e si va, e i quadratini restano - piu' piccoli, su 5 colonne, in un
   riquadro di altezza fissa che scorre e si apre gia' sulla pagina di adesso. Cosi' con 4 pagine
   si vede tutto come prima, e con 40 la finestra ha la stessa forma. */
#tim_pagine { width: 266px; }
#tim_pagine .vai { display: flex; gap: 6px; align-items: center; margin-bottom: 8px;
                   font-size: 11.5px; color: #4a5860; }
#tim_pagine .vai input { width: 52px; border: 2px solid #dfe5e8; border-radius: 6px;
                         padding: 4px 6px; font: inherit; font-size: 12.5px; font-weight: 800;
                         text-align: center; color: #1f2a30; }
#tim_pagine .vai input:focus { outline: 0; border-color: #46a9a2; }
#tim_pagine .vai button { border: 0; border-radius: 6px; background: #1d5b55; color: #fff;
                          font: inherit; font-size: 11.5px; font-weight: 700; padding: 5px 11px;
                          cursor: pointer; }
#tim_pagine .righe { display: grid; grid-template-columns: repeat(5, 1fr); gap: 5px;
                     max-height: 186px; overflow-y: auto; padding: 1px; }
#tim_pagine .righe button { border: 2px solid #dfe5e8; border-radius: 7px; background: #fff;
                            padding: 5px 2px; cursor: pointer; font: inherit; font-weight: 800;
                            font-size: 12px; color: #1f2a30; }
#tim_pagine .righe button:hover { border-color: #46a9a2; }
#tim_pagine .righe button[disabled] { opacity: .3; cursor: default; }
/* la pagina piena non e' vietata - la griglia si allarga da sola - ma si vede a colpo d'occhio */
#tim_pagine .righe button.piena { border-color: #f0c98a; background: #fff8ec; }
#tim_pagine .righe button.piena small { color: #a8481f; }
#tim_pagine .righe button.qui { border-color: #1d5b55; }
#tim_pagine .righe button small { display: block; font-weight: 400; font-size: 9.5px; color: #7c8a91; }

/* l'avviso che compare e se ne va da solo */
#tim_avviso { position: fixed; left: 50%; transform: translateX(-50%); bottom: 24px; z-index: 108;
              background: #1d5b55; color: #fff; padding: 10px 18px; border-radius: 9px;
              font-size: 13px; font-weight: 600; box-shadow: 0 8px 24px rgba(0,0,0,.4);
              max-width: 60%; text-align: center; }

/* le maniglie per allargare: si vedono solo col mouse sopra la casella */
.tim_casella .maniglia { position: absolute; z-index: 4; display: none; gap: 2px; }
.tim_casella.mobile:hover .maniglia { display: flex; }
.tim_casella .maniglia.largo { right: 2px; top: 50%; transform: translateY(-50%); flex-direction: column; }
.tim_casella .maniglia.alto { bottom: 2px; left: 50%; transform: translateX(-50%); flex-direction: row; }
.tim_casella .maniglia button { width: 19px; height: 19px; padding: 0; border: 0; border-radius: 4px;
                                background: #1d5b55; color: #fff; font: inherit; font-size: 13px;
                                font-weight: 800; line-height: 1; cursor: pointer;
                                box-shadow: 0 1px 3px rgba(0,0,0,.4); }
.tim_casella .maniglia button:hover { background: #fff; color: #1d5b55; }
.tim_casella .maniglia button[disabled] { opacity: .35; cursor: default; }
.tim_casella .maniglia button[disabled]:hover { background: #1d5b55; color: #fff; }
/* IST-623: il bordo di una referenza allargata verso la vicina, da trascinare (solo Coop). Sta sotto i
   pulsanti delle maniglie, che restano cliccabili nel mezzo del bordo. */
.tim_casella .bordo_trascina { position: absolute; z-index: 3; display: none; border-radius: 3px; background: #1d5b5555; }
.tim_casella .bordo_trascina.sinistro, .tim_casella .bordo_trascina.destro { top: 0; bottom: 0; width: 9px; cursor: col-resize; }
.tim_casella .bordo_trascina.sopra, .tim_casella .bordo_trascina.sotto { left: 0; right: 0; height: 9px; cursor: row-resize; }
.tim_casella .bordo_trascina.sinistro { left: -5px; }
.tim_casella .bordo_trascina.destro { right: -5px; }
.tim_casella .bordo_trascina.sopra { top: -5px; }
.tim_casella .bordo_trascina.sotto { bottom: -5px; }
.tim_casella.mobile:hover .bordo_trascina, .tim_casella .bordo_trascina.attivo { display: block; }
.tim_casella .bordo_trascina:hover, .tim_casella .bordo_trascina.attivo { background: #1d5b55; }
/* IST-623: annulla e rifai un passo (solo Coop) */
#tim_barra button.passo { padding-left: 8px; padding-right: 8px; }

.tim_casella.mobile { cursor: grab; user-select: none; }
.tim_casella.mobile:active { cursor: grabbing; }
.tim_casella.sipiglia { opacity: .3; }
.tim_cella.bersaglio { background: #ffd16666; border: 2px solid #ffd166; }
.tim_casella.bersaglio { box-shadow: 0 0 0 3px #ffd166, 0 2px 10px rgba(0,0,0,.5); }
/* ---------- LA SCHEDA DENTRO LA CASELLA (j300) ----------
   Michele, 29/09: «invece di fare dei ritagli sulla referenza forse gestirei l'interfaccia del box
   diversamente. Metterei uno sfondo bianco nelle ref, il dato della foto e prezzi li ricevi gia'..
   forse la creerei piu' tecnica». Ha guardato la preview e ha scelto questa: «ESATTAMENTE. Cosi' la
   voglio».
   Fondo bianco, la foto della referenza a sinistra, a destra il codice, la descrizione che va in
   stampa, il peso in basso e il prezzo in grande. */
/* LO SPAZIO PER LA BARRA DEI COMANDI. La striscia coi pulsanti (numero di casella, sposta a
   pagina, pausa, cestino, matita, graffetta, divieto) sta SEMPRE in alto a sinistra e larga quanto
   tutta la casella, non solo col mouse sopra. Nella prima versione della scheda le avevo lasciato
   17px su una colonna sola e si e' messa sopra foto, codice e descrizione (Michele, 29/09: «stai
   accavallando tutte le icone su foto e descrizione.. fai foto piu' piccole e descrizioni piu' in
   basso»). Adesso la riga in alto e' riservata a lei su TUTTA la larghezza, e la scheda comincia
   sotto. Se un domani la barra cresce di un pulsante, questo numero va cresciuto con lei.
   I pixel sono 32 e non 25: la barra e' alta 24, quindi con 25 il codice le restava appiccicato
   sotto e si leggeva come se fosse parte della barra (Michele, 29/09: «puoi staccarle un po' di
   piu' il codice dalla barra degli strumenti? mi sembra tutto appiccicato»). Otto pixel di aria
   bastano a far capire che sono due cose diverse. */
/* I20-1183: oltre lo zoom «adatta» la scheda si ingrandisce con transform: scale(--tim-s) (vedi
   scalaScheda). Gli spazi per la barra in alto e l'etichetta in basso si dividono per la scala,
   cosi' restano dei loro pixel veri: la barra e l'etichetta non crescono con lo zoom. */
.tim_casella .sk { position: absolute; inset: 0; display: flex; background: #fff;
                   padding: calc(32px / var(--tim-s, 1)) 0 calc(18px / var(--tim-s, 1)); }
/* IST-618: la colonna della foto e' una pila, foto sopra e loghi sotto, cosi' i loghi non coprono
   la foto e la foto si accorcia solo quando la referenza ha dei loghi. */
.tim_casella .sk .foto { position: relative; flex: 0 0 34%; display: flex; flex-direction: column;
                         align-items: center; justify-content: center; padding: 3px 4px;
                         border-right: 1px solid #eceff1; overflow: hidden; }
/* la foto non prende tutta la colonna: resta una miniatura, che qui serve a riconoscere il
   prodotto e non a guardarlo. Solo la foto («> img»): i loghi stanno in .bolli e hanno le loro
   misure. min-height 0 la lascia accorciare quando sotto ci sono i loghi. */
.tim_casella .sk .foto > img { max-width: 100%; max-height: 84%; min-height: 0; flex: 0 1 auto;
                               object-fit: contain; display: block; margin: auto 0; }
/* il «no foto» di sistema e' un disegno grosso (una macchina fotografica sbarrata): a tutta
   colonna diventava la cosa piu' grande della casella. Si tiene piccolo come un segnaposto. */
.tim_casella .sk .foto img.nofoto { max-width: 54px; max-height: 54px; }
/* il «no foto» e' quello di sistema, lo stesso che si vede nella scheda dell'Edit avanzato
   (Michele, 29/09: «metti quel no foto che abbiamo a sistema su istanta»): non una scritta mia. */
.tim_casella .sk .foto img.nofoto { opacity: .6; }
.tim_casella .sk .foto .carico { font-size: 9px; color: #a4b0b6; text-align: center; }
/* I LOGHI (IST-618). Il 21/11 erano passati da 17 a 30 pixel, ma in un QUADRATO sopra l'angolo
   della foto: un logo largo come «Origine Italia» (tre volte piu' largo che alto) si riduceva a una
   striscia di 30x10, e la foto lo copriva in parte. Adesso stanno in una fila sotto la foto, alti
   una misura fissa e larghi quanto vogliono le loro proporzioni. Se la fila non sta nella colonna
   (tre loghi larghi) si stringono quanto basta, con object-fit che li tiene senza deformarli.
   Secondo giro (22/12): la fila sta in basso a sinistra della colonna, i loghi sono alti 38 nelle
   caselle piene, 29 nelle strette e 22 nelle minime, e quelli molto piu' larghi che alti (oltre il
   doppio, come la bandiera di «Origine Italia») sono piu' bassi: 26, 20 e 16. Il logo largo lo
   riconosce la forma (classe «largo», messa da disegnaScheda quando l'immagine e' arrivata), non la
   sigla: vale per tutti i clienti e per i loghi caricati domani. */
.tim_casella .sk .bolli { flex: 0 0 auto; width: 100%; height: 38px; margin-top: 3px;
                          display: flex; gap: 3px; align-items: flex-end; justify-content: flex-start; }
.tim_casella .sk .bolli img { height: 100%; width: auto; max-width: 100%; min-width: 0;
                              flex: 0 1 auto; object-fit: contain; object-position: left bottom;
                              display: block; }
.tim_casella .sk .bolli img.largo { height: 26px; }
.tim_casella .sk .info { flex: 1 1 auto; min-width: 0; padding: 1px 6px 2px;
                         display: flex; flex-direction: column; }
.tim_casella .sk .riga1 { display: flex; align-items: center; gap: 4px; flex-wrap: wrap;
                          margin-bottom: 1px; }
.tim_casella .sk .riga1 .c { font: 600 10px/1 ui-monospace, SFMono-Regular, Menlo, monospace;
                             color: #6b7a82; letter-spacing: .2px; }
.tim_casella .sk .d { font-size: 11px; font-weight: 700; line-height: 1.25; color: #1f2a30;
                      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
                      overflow: hidden; }
/* DUE RIGHE, non una. Meccanica, peso e prezzo su una riga sola non ci stanno in una casella
   strettina: il peso andava a capo e la riga si sfasciava (visto sul provino). Quindi i due dati
   tecnici stanno sopra, piccoli, e il prezzo sotto da solo, grande e a destra. */
.tim_casella .sk .tec { margin-top: auto; display: flex; align-items: center; gap: 4px;
                        overflow: hidden; }
.tim_casella .sk .giu { display: flex; justify-content: flex-end; align-items: center; gap: 4px; }
/* IST-624: gli sconti del box, a sinistra del prezzo; due nei box a doppio sconto */
.tim_casella .sk .sc { margin-right: auto; display: flex; flex-wrap: wrap; gap: 2px; min-width: 0; }
.tim_casella .sk .sc span { font-size: 9.5px; font-weight: 800; line-height: 1.5; color: #fff;
                            background: #7a1e2d; border-radius: 3px; padding: 0 4px; white-space: nowrap; }
.tim_casella .sk .pe { font-size: 10px; color: #6b7a82; white-space: nowrap;
                       overflow: hidden; text-overflow: ellipsis; }
/* la meccanica del box (BOX_STD, BOX_FID, ...): un'etichettina, che e' un dato tecnico e non
   deve prendersi la scena del prezzo */
.tim_casella .sk .mec { font: 700 8.5px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace;
                        color: #4a5860; background: #eef2f4; border-radius: 3px; padding: 1px 3px;
                        white-space: nowrap; }
.tim_casella .sk .pz { font-size: 14px; font-weight: 800; color: #1d5b55; white-space: nowrap; }
.tim_casella .sk .ps { font-size: 8.5px; font-weight: 800; border-radius: 3px; padding: 0 3px; }
.tim_casella .sk .ps.p { background: #a5bb9b; color: #1c3315; }
.tim_casella .sk .ps.s { background: #bbb79b; color: #3a3316; }
.tim_casella .sk .chip { font-size: 8.5px; font-weight: 800; color: #1d5b55; background: #d6f0ec;
                         border-radius: 3px; padding: 0 3px; }
/* ---------- LA SCHEDA SI ADATTA ALLA CASELLA (j304) ----------
   Michele, 29/09: «fai anche una prova mettendo la griglia 5x4... non ne entrano mezze.. che
   soluzioni abbiamo?». Le griglie fisse sono sette, e le caselle vanno da 243x180 pixel (2x3) a
   135x137 (5x4): una scheda sola non puo' andare bene per tutte. Quindi la scheda ha TRE misure, e
   chi disegna sceglie misurando la casella - non indovinando dalla griglia, perche' la stessa
   griglia su una pagina piu' piccola fa caselle piu' piccole, e lo zoom cambia tutto di continuo.
     - piena    (larga >= 200): foto, codice, descrizione su due righe, meccanica, peso, prezzo;
     - stretta  (140-199):      foto piu' piccola, descrizione su due righe, prezzo. Meccanica e
                                peso spariscono: sono due dati tecnici, e si leggono passando col
                                mouse o aprendo la graffetta;
     - minima   (< 140):        foto e prezzo, piu' il codice nella striscia in fondo che c'e' gia'.
                                Sotto i 140 pixel qualunque testo in piu' e' una riga tagliata a
                                meta', che si legge peggio di niente.
   Il codice resta SEMPRE, in tutte e tre: e' quello che identifica la referenza. */
.tim_casella.stretta .sk { padding-top: calc(20px / var(--tim-s, 1)); }
.tim_casella.stretta .sk .foto { flex: 0 0 38%; padding: 2px 3px; }
.tim_casella.stretta .sk .bolli { height: 29px; margin-top: 2px; gap: 2px; }
.tim_casella.stretta .sk .bolli img.largo { height: 20px; }
.tim_casella.stretta .sk .info { padding: 1px 4px 2px; }
.tim_casella.stretta .sk .riga1 .c { font-size: 9px; }
.tim_casella.stretta .sk .d { font-size: 10px; }
.tim_casella.stretta .sk .tec { display: none; }
.tim_casella.stretta .sk .pz { font-size: 13px; }
.tim_casella.stretta .sk .chip { display: none; }

.tim_casella.minima .sk { padding-top: calc(19px / var(--tim-s, 1)); flex-direction: column; }
.tim_casella.minima .sk .foto { flex: 1 1 auto; border-right: 0; padding: 1px 2px; min-height: 0; }
.tim_casella.minima .sk .foto > img { max-height: 100%; }
.tim_casella.minima .sk .bolli { height: 22px; margin-top: 1px; gap: 2px; }
.tim_casella.minima .sk .bolli img.largo { height: 16px; }
.tim_casella.minima .sk .info { flex: 0 0 auto; padding: 0 4px 1px; }
.tim_casella.minima .sk .riga1 { display: none; }
.tim_casella.minima .sk .d { display: none; }
.tim_casella.minima .sk .tec { display: none; }
.tim_casella.minima .sk .giu { justify-content: flex-end; }
.tim_casella.minima .sk .pz { font-size: 12px; }

/* nei pannelli laterali ogni riga ha la sua foto, non il ritaglio del box (j300) */
.tim_pan .voce .conFoto { display: flex; gap: 6px; align-items: flex-start; }
.tim_pan .voce .conFoto .mini { flex: 0 0 40px; width: 40px; height: 40px; object-fit: contain;
                                background: #fff; border: 1px solid #eceff1; border-radius: 3px; }
.tim_pan .voce .conFoto .testo { flex: 1 1 auto; min-width: 0; }

/* Il ritaglio si vede com'e' sul volantino, senza ritocchi. In j266 avevo provato a metterci
   sopra un velo bianco al 26% piu' una spinta al contrasto, per leggere meglio i prodotti che sul
   volantino stanno su fondo nero (i taralli a pagina 3): Michele l'ha guardato e l'ha fatto
   togliere subito. Da non rifare senza chiederglielo. */
.tim_casella .rit { position: absolute; inset: 0; overflow: hidden; }
.tim_casella .rit img { position: absolute; max-width: none; filter: none; }
/* L'ETICHETTA col codice, in fondo alla casella (j294). Prima era un div solo col testo tagliato
   dai puntini; adesso e' una riga con due pezzi: il testo, che si taglia, e il pulsantino che
   copia il codice INTERO negli appunti. Michele, 29/09: coi gruppi lunghi il codice non si vede
   tutto, e lui vuole potersi incollare quello vero nelle note del pc.
   IL PEZZO CHE CONTA e' «min-width: 0» sul testo: dentro un flex un elemento non scende sotto la
   larghezza del suo contenuto, quindi senza quella riga il testo non si taglia piu' e il
   pulsantino viene spinto fuori dalla casella. */
.tim_casella .cod { position: absolute; left: 0; right: 0; bottom: 0; z-index: 2; background: #1d5b55e6;
                    color: #fff; font-size: 10px; line-height: 1.3; padding: 2px 4px;
                    display: flex; align-items: center; gap: 4px; }
.tim_casella .cod .txt { flex: 1 1 auto; min-width: 0;
                         white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tim_casella .cod button.copia { flex: 0 0 auto; width: 15px; height: 13px; padding: 0; border: 0;
                                 border-radius: 3px; background: #ffffff2e; cursor: pointer;
                                 line-height: 0; }
.tim_casella .cod button.copia svg { width: 10px; height: 10px; display: block; margin: 0 auto;
                                     fill: #fff; pointer-events: none; }
.tim_casella .cod button.copia:hover { background: #fff; }
.tim_casella .cod button.copia:hover svg { fill: #1d5b55; }
.tim_casella .cod button.copia.fatto { background: #7ad3a0; }
.tim_casella .cod button.copia.fatto svg { fill: #12482f; }

/* ---------- LA FINESTRA DEL GRUPPO (j295, j296; rifatta con I20-1197) ----------
   Si apre dalla graffetta della casella, sta sopra al foglio come la finestrella del cestino e si
   chiude con un clic fuori. Piu' alta di #tim_cestino di un filo perche' la si apre anche da sopra
   di lui.
   I20-1197: la grafica e' quella del mockup del cliente - la fascia verde con quante referenze e
   in che casella, l'istruzione con la mano, le referenze affiancate con «SGRUPPA E SOSPENDI», e
   sotto «Unisci» con la ricerca. L'intestazione «GESTIONE GRUPPO (ID)» del mockup, l'inglese e le
   forbici sul bottone l'operatore li ha fatti togliere. Restano le regole di
   j295/j296: il PESO si vede (Michele, 29/09: «aggiungici anche l'info del peso che e'
   importante»), il «no foto» e' quello di sistema, e unire o staccare si spengono in sola lettura. */
#tim_gruppo { position: fixed; z-index: 107; background: #fff; border: 2px solid #1d5b55;
              border-radius: 10px; padding: 0 0 10px; font-size: 13px; color: #1f2a30;
              box-shadow: 0 10px 28px rgba(0,0,0,.4); width: 430px; max-width: calc(100vw - 16px);
              max-height: 80vh; overflow-y: auto; box-sizing: border-box; }
#tim_gruppo .tg_fascia { background: #1d5b55; color: #fff; font-size: 13px; font-weight: 700;
                         padding: 6px 11px; margin-bottom: 9px; }
#tim_gruppo .tg_corpo { padding: 0 11px; }
#tim_gruppo .tg_istr { display: flex; gap: 8px; align-items: center; border: 2px solid #dfe5e8;
                       border-radius: 8px; padding: 6px 8px; margin-bottom: 9px; font-size: 11.5px;
                       color: #4a5860; }
#tim_gruppo .tg_istr svg { flex: 0 0 24px; width: 24px; height: 24px; fill: #1d5b55; }
#tim_gruppo .avvisino { font-size: 11px; color: #a8481f; margin: -2px 0 8px; }
/* le referenze del gruppo, affiancate: due per riga */
#tim_gruppo .tg_refs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; }
#tim_gruppo .tg_ref { display: flex; flex-direction: column; gap: 4px; min-width: 0;
                      border: 2px solid #dfe5e8; border-radius: 8px; padding: 6px 7px; }
#tim_gruppo .tg_ref.capo { border-color: #46a9a2; background: #f2fbfa; }
#tim_gruppo .tg_ref .tg_quale { font-size: 10.5px; color: #7c8a91; }
#tim_gruppo .tg_ref .tg_alto { display: flex; gap: 6px; align-items: flex-start; }
#tim_gruppo .tg_ref img { flex: 0 0 46px; width: 46px; height: 46px; object-fit: contain;
                          background: #fff; border-radius: 4px; }
/* quando la foto non c'e' si mette il «no foto» di sistema, lo stesso che usa la scheda
   dell'Edit avanzato: in j295 avevo disegnato un quadratino con «senza foto» scritto dentro, e
   Michele l'ha fatto cambiare il giorno stesso (29/09). Un segnaposto solo, in tutte le schermate. */
#tim_gruppo .tg_ref img.nofoto { opacity: .75; }
#tim_gruppo .tg_ref .tg_nome { font-size: 11.5px; font-weight: 700; line-height: 1.25;
                               overflow-wrap: anywhere; }
#tim_gruppo .tg_ref .codice { font-size: 11px; font-weight: 800; color: #1d5b55;
                              overflow-wrap: anywhere; }
#tim_gruppo .tg_ref .numeri { font-size: 11px; color: #4a5860; }
#tim_gruppo .tg_ref .ps { display: inline-block; font-size: 9.5px; font-weight: 800;
                          border-radius: 3px; padding: 0 4px; margin-right: 5px; }
#tim_gruppo .tg_ref .ps.p { background: #a5bb9b; color: #1c3315; }
#tim_gruppo .tg_ref .ps.s { background: #bbb79b; color: #3a3316; }
#tim_gruppo .tg_ref .ps.n { background: #dfe5e8; color: #6b7a82; }
#tim_gruppo .tg_ref .qui { display: inline-block; font-size: 9.5px; font-weight: 800; color: #1d5b55;
                           background: #d6f0ec; border-radius: 3px; padding: 0 4px; }
#tim_gruppo .tg_ref .via { margin-top: auto; display: flex; align-items: center; justify-content: center;
                           gap: 5px; border: 2px solid #dfe5e8; border-radius: 7px; background: #fff;
                           cursor: pointer; padding: 4px 6px; font: inherit; font-size: 10.5px;
                           font-weight: 800; letter-spacing: .3px; color: #4a5860; }
#tim_gruppo .tg_ref .via:hover { border-color: #a8481f; color: #a8481f; }
#tim_gruppo .tg_ref .via[disabled] { opacity: .35; cursor: default; }
#tim_gruppo .tg_ref .via[disabled]:hover { border-color: #dfe5e8; color: #4a5860; }
#tim_gruppo .chi { border: 2px solid #a8481f; border-radius: 8px; padding: 7px 8px;
                   margin-bottom: 7px; background: #fdf4f0; }
#tim_gruppo .chi p { margin: 0 0 6px; font-size: 11.5px; color: #7a3a19; }
#tim_gruppo .chi button { display: block; width: 100%; text-align: left; border: 2px solid #dfe5e8;
                          border-radius: 7px; background: #fff; padding: 5px 8px; cursor: pointer;
                          font: inherit; font-size: 11.5px; font-weight: 700; margin-bottom: 5px; }
#tim_gruppo .chi button:hover { border-color: #46a9a2; }
#tim_gruppo .chi .lascia { border: 0; background: none; color: #7c8a91; font-weight: 400;
                           text-decoration: underline; padding: 0; width: auto; }

/* ---------- UNIRE (j296, allargata con I20-1197): la parte di sotto della stessa finestra ----------
   Michele, 29/09: «se volessero mettere un singolo e unirlo con altre referenze per prendere meno
   spazio in volantino?». Si sceglie da un elenco: con I20-1197 ci sono le referenze in casella di
   tutte le pagine - questa per prima - e gli elementi in sospeso, e si cerca per nome, codice,
   reparto o tema. */
#tim_gruppo .unisci { border-top: 2px solid #dfe5e8; margin-top: 10px; padding-top: 9px; }
#tim_gruppo .unisci h6 { margin: 0 0 2px; font-size: 13px; color: #1d5b55; }
#tim_gruppo .unisci .sotto { color: #7c8a91; font-size: 11.5px; margin-bottom: 6px; }
#tim_gruppo .tg_cerca { position: relative; margin-bottom: 8px; }
#tim_gruppo .tg_cerca svg { position: absolute; left: 8px; top: 50%; transform: translateY(-50%);
                            width: 16px; height: 16px; fill: #7c8a91; pointer-events: none; }
#tim_gruppo .tg_cerca input { width: 100%; box-sizing: border-box; border: 2px solid #dfe5e8;
                              border-radius: 7px; padding: 6px 8px 6px 30px; font: inherit;
                              font-size: 12px; color: #1f2a30; }
#tim_gruppo .tg_cerca input:focus { outline: none; border-color: #46a9a2; }
#tim_gruppo .unisci .gruppetto { font-size: 10.5px; font-weight: 800; color: #7c8a91;
                                 text-transform: uppercase; letter-spacing: .3px; margin: 6px 0 4px; }
#tim_gruppo .tg_riga { display: flex; align-items: center; gap: 7px; border: 2px solid #dfe5e8;
                       border-radius: 7px; padding: 5px 7px; margin-bottom: 5px; }
#tim_gruppo .tg_riga img { flex: 0 0 36px; width: 36px; height: 36px; object-fit: contain;
                           background: #fff; border-radius: 4px; }
#tim_gruppo .tg_riga img.nofoto { opacity: .75; }
#tim_gruppo .tg_riga .tg_info { flex: 1 1 auto; min-width: 0; font-size: 11px; color: #4a5860; }
#tim_gruppo .tg_riga .tg_nome2 { font-size: 11.5px; font-weight: 700; color: #1f2a30;
                                 overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#tim_gruppo .tg_riga .cod2 { font-weight: 800; color: #1d5b55; overflow-wrap: anywhere; }
#tim_gruppo .tg_riga .pr { font-weight: 800; color: #1f2a30; }
/* il pallino arancione: il prezzo promo non e' lo stesso. Non impedisce niente - Michele ha detto
   «Si', ma con un avviso» - ma si vede prima di premere. */
#tim_gruppo .tg_riga .pr.diverso { color: #a8481f; }
#tim_gruppo .tg_riga .pr.diverso::after { content: ' ●'; }
#tim_gruppo .tg_riga button.c { flex: 0 0 auto; display: flex; align-items: center; gap: 4px;
                                border: 2px solid #46a9a2; border-radius: 7px; background: #f2fbfa;
                                padding: 4px 6px; cursor: pointer; font: inherit; font-size: 10px;
                                font-weight: 800; letter-spacing: .3px; color: #1d5b55; }
#tim_gruppo .tg_riga button.c svg { width: 14px; height: 14px; fill: currentColor; pointer-events: none; }
#tim_gruppo .tg_riga button.c span { pointer-events: none; }
#tim_gruppo .tg_riga button.c:hover { background: #d6f0ec; }
#tim_gruppo .unisci .niente { font-size: 11px; color: #7c8a91; }

/* i tre pannelli laterali */
.tim_pan { position: fixed; left: 0; width: var(--tim-pan); z-index: 105; background: #fff;
           border-right: 2px solid #1d5b55; display: none; flex-direction: column; box-sizing: border-box; }
.tim_pan.visibile { display: flex; }
/* tre pannelli, uno per stato (Michele, 28/09): in sospeso, fuori volantino, eliminate */
#tim_sospesi   { top: calc(80px + var(--tim-h)); height: calc((100vh - 80px - var(--tim-h)) / 3); }
#tim_fuori     { top: calc(80px + var(--tim-h) + (100vh - 80px - var(--tim-h)) / 3);
                 height: calc((100vh - 80px - var(--tim-h)) / 3);
                 border-top: 2px solid #1d5b55; }
#tim_eliminate { top: calc(80px + var(--tim-h) + 2 * (100vh - 80px - var(--tim-h)) / 3); bottom: 0;
                 border-top: 2px solid #1d5b55; }
#tim_eliminate .testa { background: #9b2a22; }
.tim_pan.bersaglio { box-shadow: inset 0 0 0 3px #ffd166; }
/* IST-620: le righe dei pannelli si trascinano in pagina; una pagina senza griglia si illumina tutta */
.tim_pan .voce.mobile { cursor: grab; }
.tim_pan .voce.sipiglia { opacity: .45; }
.foglio.bersaglio { outline: 3px solid #ffd166; outline-offset: -3px; }
.tim_pan .voce .prezzo { font-weight: 800; color: #1d5b55; }
.tim_pan .voce .rimetti_qui { margin-top: 4px; border: 1px solid #dfe5e8; border-radius: 5px;
                              background: #fff; color: #4a5860; font: inherit; font-size: 10.5px;
                              font-weight: 700; padding: 2px 7px; cursor: pointer; }
.tim_pan .voce .rimetti_qui:hover { border-color: #46a9a2; color: #1d5b55; }
.tim_pan .testa { background: #1d5b55; color: #fff; font-size: 12px; font-weight: 700;
                  padding: 7px 9px; display: flex; gap: 6px; align-items: center; }
#tim_sospesi .testa { background: #a8481f; }
.tim_pan .testa .n { margin-left: auto; background: #ffffff2e; border-radius: 9px;
                     padding: 0 7px; font-size: 11px; }
/* L'ICONA SULLA TESTA DEL PANNELLO (Michele, 28/09): e' la stessa del pulsante che ci manda le
   referenze - la pausa per gli elementi sospesi, la freccia in uscita per il fuori volantino, il
   cestino per le eliminate - cosi' guardando il box si capisce dove finira'. */
/* pointer-events: none perche' i tre pannelli sono anche bersagli del trascinamento e l'icona non
   deve mai diventare lei il bersaglio dell'evento. */
.tim_pan .testa svg { flex: 0 0 15px; width: 15px; height: 15px; fill: #fff; pointer-events: none; }
.tim_pan .corpo { overflow-y: auto; flex: 1 1 auto; padding: 6px; }
.tim_pan .voce { border: 1px solid #ccc; border-radius: 5px; padding: 4px 6px; margin-bottom: 5px;
                 font-size: 11px; line-height: 1.3; }
.tim_pan .voce .da { color: #a8481f; font-weight: 700; font-size: 10px; }
.tim_pan .vuoto { color: #777; font-size: 11px; font-style: italic; padding: 8px 4px; }

/* I20-1185: gli avvisi e le domande stanno SOPRA le finestrelle del timone (gruppo, cestino, pagine:
   107), perche' spesso nascono da li': a 106 l'avviso «I prezzi promo sono diversi», lanciato dalla
   finestra del gruppo, finiva sotto di lei. Restano sotto la scheda dell'Edit avanzato (110) e il
   report (130). */
#tim_messaggio { position: fixed; left: calc(50% - 30px); top: 52%; transform: translate(-50%, -50%);
                 z-index: 108; background: #fff; border-radius: 10px; padding: 22px 26px;
                 max-width: 470px; text-align: center; font-size: 13px; line-height: 1.55;
                 box-shadow: 0 12px 34px rgba(0,0,0,.45); }
#tim_messaggio h3 { margin: 0 0 8px; font-size: 16px; color: #1d5b55; }
#tim_messaggio button { margin-top: 15px; border: 0; border-radius: 6px; padding: 8px 18px;
                        background: #1d5b55; color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
#tim_messaggio button + button { margin-left: 8px; }
#tim_messaggio button.no { background: #e9edef; color: #4a5860; }
/* IST-619: l'avviso dei prodotti in sospeso dopo il SALVA. Ha l'aspetto e il livello di
   #tim_messaggio, ma un elemento suo, perche' i ridisegni tolgono tim_messaggio (pulisci). */
#tim_avviso_sospesi { position: fixed; left: calc(50% - 30px); top: 52%; transform: translate(-50%, -50%);
                      z-index: 108; background: #fff; border-radius: 10px; padding: 22px 26px;
                      max-width: 470px; text-align: center; font-size: 13px; line-height: 1.55;
                      box-shadow: 0 12px 34px rgba(0,0,0,.45); }
#tim_avviso_sospesi h3 { margin: 0 0 8px; font-size: 16px; color: #1d5b55; }
#tim_avviso_sospesi button { margin-top: 15px; border: 0; border-radius: 6px; padding: 8px 18px;
                             background: #1d5b55; color: #fff; font: inherit; font-weight: 700; cursor: pointer; }

/* IST-617: IL PANNELLO DELLE PAGINE DEL MENABO' (solo Coop). A menabo' aperto prende il posto del
   pannello delle pagine dell'editor, con le sue misure e il suo aspetto (Dettaglio.cshtml,
   .pannello_pagine): le pagine nell'ordine del piano, la copertina da sola e poi a coppie come gli
   specchi. Il pannello dell'editor si nasconde soltanto, e torna appena il menabo' si chiude. */
#tim_pp, #tim_pp_riapri { display: none; }
body.tim_on.tim_gp .pannello_pagine, body.tim_on.tim_gp #riapriPagine { display: none !important; }
body.tim_on.tim_gp #tim_pp { display: flex; }
body.tim_on.tim_gp.tim_pp_chiuso #tim_pp { display: none; }
body.tim_on.tim_gp.tim_pp_chiuso #tim_pp_riapri { display: block; }
#tim_pp { position: fixed; right: 10px; top: calc(90px + var(--tim-h)); width: clamp(180px, 30vw, 300px);
          height: calc(100% - 108px - var(--tim-h)); background: aliceblue; border: 2px solid #000;
          z-index: 98; flex-direction: column; }
#tim_pp .testa { background: #000; color: #fff; height: 37px; flex: 0 0 37px; display: flex;
                 align-items: center; gap: 6px; padding: 0 8px; font-size: 12px; font-weight: 800; }
#tim_pp .testa .tit { letter-spacing: .6px; }
#tim_pp .testa .cmd { display: flex; gap: 4px; margin-left: auto; }
#tim_pp .testa button { height: 24px; padding: 0 8px; border: 1px solid #fff; border-radius: 6px;
                        background: #1f5fd0; color: #fff; font: inherit; font-size: 11px; cursor: pointer;
                        white-space: nowrap; }
#tim_pp .testa button.togli { background: #7a1e2d; }
#tim_pp .testa button:disabled { opacity: .4; cursor: default; }
#tim_pp .testa a { color: #fff; cursor: pointer; font-size: 13px; font-weight: normal; margin-left: 4px; }
#tim_pp .aiuto { font-size: 11px; color: #3c4a52; padding: 6px 10px 0; line-height: 1.3; }
#tim_pp .griglia { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: 1fr 1fr;
                   column-gap: 8px; row-gap: 12px; align-content: start; align-items: start;
                   padding: 12px 10px 20px; overflow-y: auto; overflow-x: hidden; }
#tim_pp .cella { text-align: center; font-size: 11px; cursor: pointer; position: relative; padding: 4px; }
#tim_pp .cella.copertina { grid-column: 2; }
#tim_pp .cella img, #tim_pp .cella .bianca { width: 100%; display: block; background: #fff;
                                             box-shadow: 0 1px 3px rgba(0,0,0,.30); }
#tim_pp .cella .bianca { aspect-ratio: .73; display: flex; align-items: center; justify-content: center;
                         color: #1f5fd0; font-size: 10px; font-weight: 800; letter-spacing: .4px; }
#tim_pp .cella:hover img, #tim_pp .cella:hover .bianca { box-shadow: 0 0 0 2px #46a9a2; }
#tim_pp .cella.scelta { box-shadow: 0 0 0 3px #f5b700; }
#tim_pp .cella .did { margin-top: 7px; font-weight: bold; color: #222; }
#tim_pp .cella .era { display: block; font-weight: 600; color: #6b3fa0; font-size: 10px; margin-top: 1px; }
#tim_pp .cella.nuova .era { color: #1f5fd0; }
/* dove andra' la pagina trascinata: una riga blu prima o dopo la miniatura */
#tim_pp .cella.ins_prima::before, #tim_pp .cella.ins_dopo::after {
    content: ''; position: absolute; top: 0; bottom: 0; width: 4px; border-radius: 2px; background: #1f5fd0; }
#tim_pp .cella.ins_prima::before { left: -6px; }
#tim_pp .cella.ins_dopo::after { right: -6px; }
#tim_pp .cella.trascinata { opacity: .35; }
#tim_pp .tolte { grid-column: 1 / -1; border-top: 1px dashed #7a8a93; margin-top: 4px; padding-top: 8px;
                 font-size: 11px; font-weight: 800; color: #7a1e2d; letter-spacing: .4px; }
#tim_pp .cella.tolta { cursor: default; }
#tim_pp .cella.tolta img, #tim_pp .cella.tolta .bianca { opacity: .35; filter: grayscale(1); }
#tim_pp .cella.tolta .did { color: #7a1e2d; }
#tim_pp .cella .rimetti { margin-top: 4px; height: 22px; padding: 0 8px; border: 0; border-radius: 6px;
                          background: #1f5fd0; color: #fff; font: inherit; font-size: 10px; font-weight: 800;
                          cursor: pointer; }
/* il foglio di una pagina aggiunta: non c'e' la pagina vera da smorzare, l'immagine e' gia' scura */
body.tim_on .foglio.tim_aggiunta img.pagina { filter: none; }

`;

/* Il foglio di stile del REPORT sta in una costante SUA e non dentro STILE (j313): serve due
   volte, qui dentro e nella finestra separata dell'ESPORTA PDF, che e' un documento nuovo e vuoto
   e deve portarsi dietro solo questo - non tutto il vestito del timone. */
var STILE_REPORT = `
/* ============================ IL REPORT DELLE MODIFICHE (j312) ============================
   Michele, 29/09: «farei un tasto visibile solo per l'agenzia dove c'e' un report con tutti gli
   spostamenti, le modifiche sulle referenze... Magari un Visual che uno puo' esportare poi anche
   in PDF... Partendo da pagina 1 a finire con l'ultima pagina». Il foglio sta sopra tutto (z-index
   130: sopra la barra del timone, che e' 105, e sopra le finestrelle, che sono 110) e non sta
   dentro .foglio, quindi il velo del timone non lo riguarda. */

#tim_report { position: fixed; inset: 0; z-index: 130; background: #f4f6f7; overflow: auto;
              font: 13px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
              color: #1b2429; }
#tim_report .rp_barra { position: sticky; top: 0; z-index: 3; display: flex; align-items: center;
                        gap: 10px; padding: 10px 18px; background: #7a1e2d; color: #fff; }
#tim_report .rp_barra b { font-size: 15px; letter-spacing: .5px; }
#tim_report .rp_barra .destra { margin-left: auto; display: flex; gap: 8px; }
#tim_report .rp_barra button { border: 0; border-radius: 6px; padding: 7px 14px; cursor: pointer;
                               font: inherit; font-weight: 700; background: #fff; color: #7a1e2d; }
#tim_report .rp_barra button.vuoto { background: #ffffff26; color: #fff; }
#tim_report .rp_foglio { max-width: 880px; margin: 0 auto; padding: 18px 16px 60px; }
#tim_report .rp_testa { background: #fff; border: 1px solid #dfe5e8; border-radius: 10px;
                        padding: 16px 18px; }
#tim_report .rp_testa h1 { margin: 0 0 4px; font-size: 19px; letter-spacing: .3px; }
#tim_report .rp_testa .vol { font-size: 15px; font-weight: 700; color: #1d5b55; }
#tim_report .rp_testa .riga { margin-top: 7px; font-size: 12px; color: #55646c; }
#tim_report .rp_come { background: #fffdf3; border: 1px solid #e8dcae; border-radius: 10px;
                       padding: 14px 18px; margin-top: 12px; }
#tim_report .rp_come h2 { margin: 0 0 8px; font-size: 14px; letter-spacing: .3px; }
#tim_report .rp_come ol { margin: 0; padding-left: 20px; }
#tim_report .rp_come li { margin: 5px 0; }
#tim_report .rp_come .att { display: block; margin-top: 9px; padding: 9px 11px; background: #fff;
                            border-left: 4px solid #d9a13b; border-radius: 4px; }
#tim_report .rp_numeri { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
#tim_report .rp_numeri .n { flex: 1 1 128px; background: #fff; border: 1px solid #dfe5e8;
                            border-radius: 9px; padding: 10px 12px; }
#tim_report .rp_numeri .n b { display: block; font-size: 23px; line-height: 1.1; }
#tim_report .rp_numeri .n span { font-size: 11.5px; color: #55646c; }
#tim_report .rp_numeri .n.zero { opacity: .5; }
#tim_report .rp_legenda { background: #fff; border: 1px solid #dfe5e8; border-radius: 10px;
                          padding: 14px 18px; margin-top: 12px; }
#tim_report .rp_legenda h2 { margin: 0 0 9px; font-size: 14px; }
#tim_report .rp_legenda div { margin: 5px 0; }
#tim_report h2.rp_pag { margin: 22px 0 0; padding: 9px 14px; background: #1d5b55; color: #fff;
                        border-radius: 8px 8px 0 0; font-size: 15px; letter-spacing: .4px;
                        display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
#tim_report h2.rp_pag .gri { font-size: 12px; font-weight: 400; opacity: .95; }
#tim_report h2.rp_pag .flag { font-size: 11px; font-weight: 700; background: #ffffff2e;
                              padding: 2px 8px; border-radius: 10px; }
#tim_report .rp_pagina { background: #fff; border: 1px solid #dfe5e8; border-top: 0;
                         border-radius: 0 0 8px 8px; padding: 12px 14px; }
#tim_report .rp_niente { color: #55646c; padding: 4px 2px; }
#tim_report .rp_riga { display: flex; gap: 12px; padding: 11px 0; border-top: 1px solid #eef2f4; }
#tim_report .rp_riga:first-child { border-top: 0; }
#tim_report .rp_foto { flex: 0 0 86px; height: 86px; display: flex; align-items: center;
                       justify-content: center; background: #fbfcfc; border: 1px solid #eef2f4;
                       border-radius: 7px; overflow: hidden; }
#tim_report .rp_foto img { max-width: 100%; max-height: 100%; object-fit: contain; }
#tim_report .rp_foto img.nofoto { max-width: 42px; max-height: 42px; opacity: .75; }
#tim_report .rp_corpo { flex: 1 1 auto; min-width: 0; }
#tim_report .rp_cod { font-weight: 800; font-size: 14px; letter-spacing: .3px; }
#tim_report .rp_des { color: #2b3940; }
#tim_report .rp_tec { margin-top: 3px; font-size: 11.5px; color: #55646c; }
#tim_report .rp_tec b { color: #1b2429; }
#tim_report .rp_dove { margin-top: 7px; display: flex; align-items: center; gap: 9px;
                       flex-wrap: wrap; font-size: 12.5px; }
#tim_report .rp_dove .q { background: #f1f4f6; border-radius: 6px; padding: 4px 9px; }
#tim_report .rp_dove .q u { text-decoration: none; color: #55646c; font-size: 10.5px;
                            display: block; letter-spacing: .4px; }
#tim_report .rp_dove .fre { color: #7a1e2d; font-weight: 800; }
#tim_report .rp_nota { margin-top: 6px; font-size: 12px; color: #55646c; }
#tim_report .bdg { display: inline-block; font-size: 10.5px; font-weight: 800; letter-spacing: .5px;
                   padding: 3px 8px; border-radius: 10px; margin: 0 5px 3px 0; color: #fff;
                   white-space: nowrap; }
#tim_report .bdg.spo { background: #b8860b; }
#tim_report .bdg.pag { background: #1f5fd0; }
#tim_report .bdg.fuo { background: #dd7800; }
#tim_report .bdg.eli { background: #b3261e; }
#tim_report .bdg.gru { background: #6b3fa0; }
#tim_report .bdg.lar { background: #1d7a4f; }
#tim_report .bdg.blo { background: #55646c; }
#tim_report .bdg.mod { background: #0f6e8c; }
#tim_report .bdg.cor { background: #7a1e2d; }
/* I20-1189: LE CORREZIONI DELL'EDITOR sotto la pagina. L'HTML e' quello del report dell'editor
   (Views/Storico/_VociReport.cshtml): le sue classi si chiamano come alcune del report del timone
   (rp_foto), quindi qui tutto sta sotto .rp_corr e rp_foto si rimette a posto. */
#tim_report .rp_corr { margin-top: 12px; padding: 10px 12px; background: #fbf7f0; border: 1px solid #e8dcae;
                       border-radius: 8px; }
#tim_report .rp_corr_tit { font-size: 12px; font-weight: 800; letter-spacing: .4px; color: #7a1e2d;
                           margin-bottom: 8px; }
#tim_report .rp_corr .rp_voce { display: flex; margin: 0 0 12px; }
/* la miniatura del prodotto, come quella delle referenze (.rp_foto del report del timone) */
#tim_report .rp_corr .rp_corr_foto { flex: 0 0 86px; height: 86px; margin-right: 12px; display: flex;
                                     align-items: center; justify-content: center; background: #fff;
                                     border: 1px solid #eef2f4; border-radius: 7px; overflow: hidden; }
#tim_report .rp_corr .rp_corr_foto img { max-width: 100%; max-height: 100%; object-fit: contain; }
#tim_report .rp_corr .rp_corr_foto img.nofoto { max-width: 42px; max-height: 42px; opacity: .75; }
#tim_report .rp_corr .rp_voce:last-child { margin-bottom: 0; }
#tim_report .rp_corr .rp_lab { width: 150px; flex: 0 0 150px; border-right: 1px solid #c8d2d7; padding-right: 10px;
                               font-weight: 700; overflow-wrap: anywhere; }
#tim_report .rp_corr .rp_cont { flex: 1; padding-left: 10px; min-width: 0; }
#tim_report .rp_corr .rp_det { margin-bottom: 3px; font-size: 11.5px; color: #55646c; }
#tim_report .rp_corr .rp_t { white-space: pre-wrap; }
#tim_report .rp_corr .rp_blocco { margin: 2px 0 5px; }
#tim_report .rp_corr .rp_btit { margin-right: 4px; }
#tim_report .rp_corr .rp_rg { margin-left: 12px; white-space: pre-wrap; }
#tim_report .rp_corr .rp_simbolo { width: 32px; vertical-align: middle; margin-right: 5px; }
#tim_report .rp_corr .rp_foto { flex: none; height: auto; display: block; background: none; border: 0;
                                border-radius: 0; overflow: visible; }
#tim_report .rp_corr .rp_foto div { display: flex; align-items: center; gap: 6px; margin-top: 3px; }
#tim_report .rp_corr .rp_foto img { width: 50px; height: 50px; max-width: none; max-height: none;
                                    object-fit: contain; background: #fff; }
#tim_report .rp_corr .rp_esito { display: inline-block; margin-top: 4px; padding: 2px 6px; border-radius: 4px;
                                 font-weight: 700; font-size: 11.5px; }
#tim_report .rp_corr .rp_esito.accettata { background: #a3eca3; }
#tim_report .rp_corr .rp_esito.irrisolta { background: #dd7800; color: #fff; }
#tim_report .rp_corr .rp_esito.attesa { background: #fff0c2; }
#tim_report .rp_mod { margin-top: 6px; padding: 6px 9px; border-left: 3px solid #0f6e8c;
                      background: #eef6f8; font-size: 12px; color: #26353c; }
#tim_report .rp_fine { margin-top: 26px; }
/* I20-1189: la riga delle pagine senza modifiche, che nel report non hanno piu' una sezione */
#tim_report .rp_ferme { margin-top: 12px; padding: 9px 14px; background: #fff; border: 1px solid #dfe5e8;
                        border-radius: 9px; font-size: 12.5px; color: #55646c; }
/* I20-1189: il FILTRO per etichette. Solo a schermo: in stampa e nel PDF esce tutto, quindi chi e'
   nascosto dal filtro (.rp_via) si nasconde solo su schermo, e la fila delle spunte non si stampa. */
#tim_report .rp_filtro { position: sticky; top: 50px; z-index: 2; margin-top: 12px; padding: 9px 12px;
                         background: #fff; border: 1px solid #dfe5e8; border-radius: 9px;
                         display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
#tim_report .rp_filtro > b { font-size: 12px; letter-spacing: .4px; margin-right: 4px; }
#tim_report .rp_filtro label { display: inline-flex; align-items: center; gap: 4px; cursor: pointer;
                               user-select: none; }
#tim_report .rp_filtro label input { margin: 0; }
#tim_report .rp_filtro label .bdg { margin: 0; }
#tim_report .rp_filtro label.spento .bdg { opacity: .35; }
#tim_report .rp_filtro button { margin-left: auto; border: 1px solid #c8d2d7; background: #f4f6f7;
                                border-radius: 6px; padding: 4px 10px; cursor: pointer; font: inherit;
                                font-size: 12px; font-weight: 700; color: #1d5b55; }
#tim_report .rp_filtro button + button { margin-left: 0; }
@media screen { #tim_report .rp_via { display: none !important; } }
/* I20-1189: VEDI PREVIEW, in fondo a ogni pagina */
#tim_report .rp_vedi { margin-top: 12px; border: 0; border-radius: 6px; padding: 7px 14px; cursor: pointer;
                       font: inherit; font-weight: 700; background: #1d5b55; color: #fff; }
/* la preview: com'era a sinistra, il piano a destra. Le pagine tengono le loro proporzioni. */
#tim_report .rp_ante { display: flex; gap: 18px; align-items: flex-start; }
#tim_report .rp_ante .lato { flex: 1 1 0; min-width: 0; }
#tim_report .rp_ante .tit { font-size: 12px; font-weight: 800; letter-spacing: .4px; color: #1d5b55;
                            margin-bottom: 6px; }
#tim_report .rp_ante .tit small { font-weight: 400; color: #55646c; letter-spacing: 0; }
#tim_report .rp_ante .pg { position: relative; width: 100%; background: #fff; border: 1px solid #c8d2d7;
                           overflow: hidden; }
#tim_report .rp_ante .pg > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: fill; }
#tim_report .rp_ante .pg .vuota { position: absolute; inset: 0; display: flex; align-items: center;
                                  justify-content: center; color: #55646c; font-size: 12px; }
#tim_report .rp_ante .cl { position: absolute; border: 1px dashed #dfe5e8; box-sizing: border-box; }
#tim_report .rp_ante .cs { position: absolute; box-sizing: border-box; border: 2px solid #c8d2d7;
                           background: #fff; border-radius: 3px; overflow: hidden; display: flex;
                           flex-direction: column; align-items: center; justify-content: center;
                           padding: 2px; text-align: center; line-height: 1.15; }
#tim_report .rp_ante .cs img { max-width: 100%; min-height: 0; flex: 1 1 auto; object-fit: contain; }
#tim_report .rp_ante .cs .cod { font-size: 8px; font-weight: 800; word-break: break-all; }
#tim_report .rp_ante .cs .pz { font-size: 8px; color: #7a1e2d; font-weight: 800; }
#tim_report .rp_ante .cs .sc { font-size: 7px; color: #fff; background: #7a1e2d; font-weight: 800;
                               border-radius: 2px; padding: 0 2px; margin-top: 1px; white-space: nowrap; }
#tim_report .rp_ante .cs.blo { border-style: dashed; border-color: #55646c; background: #eef1f3;
                               color: #55646c; font-size: 18px; }
/* IST-669: i secondari di un gruppo in blu, nella casella DOPO e nell'elenco sotto la preview */
#tim_report .rp_ante .cs .cod .sec, #tim_report .rp_prodotti .cod.sec { color: #1f5fd0; }
/* IST-669: sotto la preview, codice e descrizione dei prodotti della pagina, su due colonne,
   nel bianco che restava sotto PRIMA/DOPO */
#tim_report .rp_prodotti { margin-top: 12px; }
#tim_report .rp_prodotti .tit { font-size: 12px; font-weight: 800; letter-spacing: .4px; color: #1d5b55;
                                margin-bottom: 4px; }
#tim_report .rp_prodotti .righe { columns: 2; column-gap: 22px; font-size: 10px; line-height: 1.3; }
#tim_report .rp_prod { break-inside: avoid; page-break-inside: avoid; padding: 1px 0; }
#tim_report .rp_prodotti .cod { font-weight: 800; margin-right: 6px; }
/* IST-674: il numerino della casella, sulla casella DOPO (in alto a sinistra) e accanto al codice
   nell'elenco sotto la preview, cosi' casella e righe si ritrovano */
#tim_report .rp_ante .cs .num, #tim_report .rp_prodotti .num {
    background: #1d5b55; color: #fff; font-weight: 800; border-radius: 6px; text-align: center;
    line-height: 1.25; box-sizing: border-box; }
#tim_report .rp_ante .cs .num { position: absolute; top: 1px; left: 1px; z-index: 1;
                                font-size: 7px; min-width: 11px; padding: 0 2px; }
#tim_report .rp_prodotti .num { display: inline-block; font-size: 8.5px; min-width: 15px;
                                padding: 0 3px; margin-right: 5px; }
/* IST-674 (revisione): la riga di un gruppo, tutti i codici con la virgola e poi la descrizione del
   gruppo; la dimensione dei codici la decide rpProdottiPagina */
#tim_report .rp_prodotti .codici { margin-right: 6px; }
#tim_report .rp_prodotti .codici .cod { margin-right: 0; }
#tim_report .rp_ante_velo { position: fixed; inset: 0; z-index: 5; background: rgba(15,25,30,.55);
                            display: flex; align-items: flex-start; justify-content: center; overflow: auto;
                            padding: 30px 16px; }
#tim_report .rp_ante_velo .fin { background: #fff; border-radius: 10px; padding: 14px 16px 18px;
                                 width: min(1100px, 100%); box-shadow: 0 12px 34px rgba(0,0,0,.45); }
#tim_report .rp_ante_velo .fin .testa { display: flex; align-items: center; margin-bottom: 10px; }
#tim_report .rp_ante_velo .fin .testa b { font-size: 15px; }
#tim_report .rp_ante_velo .fin .testa button { margin-left: auto; border: 0; border-radius: 6px;
                                               padding: 6px 14px; cursor: pointer; font: inherit;
                                               font-weight: 700; background: #7a1e2d; color: #fff; }
/* le preview in coda: si stampano, a schermo no (a schermo c'e' VEDI PREVIEW) */
#tim_report .rp_solo_stampa { display: none; }
/* I20-1189: MOSTRA PREVIEW COMPLETA le apre anche a schermo, in fondo al report */
#tim_report .rp_solo_stampa.aperta { display: block; }
#tim_report .rp_vedi_tutte { display: block; margin: 22px auto 0; }
#tim_report .rp_ante_blocco { margin-top: 14px; }
#tim_report .rp_coda { margin-top: 18px; font-size: 11.5px; color: #55646c; }
/* DEPRECATO (j315): l'avviso della finestra ESPORTA PDF di j313. Diceva all'utente di scegliere
   «Salva come PDF» nella finestra di stampa, perche' senza una riga che lo dicesse chi premeva
   ESPORTA PDF si trovava davanti una stampante.
   Cosa si e' scoperto: quella strada non era un export (Michele: «deve andare direttamente nei
   download.. fine»). Oggi il PDF lo fa il server e non c'e' nessuna finestra, quindi questa regola
   non la usa nessuno - se non la funzione esportaPdfInFinestra(), tenuta come via di scorta.
   Si vede a schermo e NON va nel PDF: era il suo punto. */
#tim_report .rp_avviso { max-width: 880px; margin: 14px auto -6px; padding: 11px 14px;
                         background: #fffdf3; border: 1px solid #e8dcae; border-radius: 9px;
                         font-size: 12.5px; }
#tim_report .rp_avviso b { color: #7a1e2d; }

/* ---- LA STAMPA. Michele (29/09) vuole poterlo esportare in PDF: si usa la stampa del browser,
   che fa il PDF da se' ed e' identico a quello che si vede. Qui si tolgono di mezzo l'editor
   sotto e la barra dei comandi, si aprono i colori (printBackground non e' garantito) e si evita
   che un cartoncino venga tagliato in due da un salto pagina. */
@media print {
    body.tim_stampa_report > *:not(#tim_report) { display: none !important; }
    body.tim_stampa_report { background: #fff; }
    #tim_report { position: static; inset: auto; overflow: visible; background: #fff; }
    #tim_report .rp_barra, #tim_report .rp_avviso, #tim_report .rp_filtro, #tim_report .rp_vedi,
    #tim_report .rp_ante_velo { display: none; }
    /* I20-1189: le preview di tutte le pagine modificate, in coda, una per foglio */
    #tim_report .rp_solo_stampa { display: block; }
    #tim_report .rp_ante_blocco { break-before: page; page-break-before: always;
                                  break-inside: avoid; page-break-inside: avoid; }
    #tim_report .rp_ante .cs, #tim_report .rp_ante .tit, #tim_report .rp_corr, #tim_report .rp_prodotti,
    #tim_report .rp_corr .rp_esito, #tim_report .rp_ante .cs .num, #tim_report .rp_prodotti .num {
        -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    #tim_report .rp_corr .rp_voce { break-inside: avoid; page-break-inside: avoid; }
    #tim_report .rp_foglio { max-width: none; padding: 0; }
    /* si tiene insieme il singolo cartoncino, NON tutta la pagina: tenendo insieme il blocco
       intero il browser lo buttava sul foglio dopo e lasciava mezzo foglio bianco. */
    /* La LEGENDA si puo' spezzare (j313): tenendola insieme finiva sul foglio dopo e lasciava
       mezza pagina bianca in cima al report esportato. Sono righe indipendenti, spezzarle non
       fa danno. */
    #tim_report .rp_riga, #tim_report .rp_numeri .n,
    #tim_report .rp_come { break-inside: avoid; page-break-inside: avoid; }
    #tim_report h2.rp_pag { break-after: avoid; page-break-after: avoid;
                            break-inside: avoid; page-break-inside: avoid;
                            -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    #tim_report .bdg, #tim_report h2.rp_pag, #tim_report .rp_come, #tim_report .rp_dove .q {
        -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    #tim_report .rp_testa, #tim_report .rp_pagina { border-color: #c8d2d7; }
}
`;

    var stile = document.createElement('style');
    stile.textContent = STILE + STILE_REPORT;
    document.head.appendChild(stile);

    /* ---------- pezzi di pagina, creati qui e non nella vista ---------- */
    var barra = document.createElement('div');
    barra.id = 'tim_barra';
    barra.innerHTML =
        '<span class="tit">TIMONE</span>' +
        /* IL GRUPPO DELLA PAGINA (rifatto in j282). Michele, 29/09: «invece che freccette pag. 2/4
           io metterei freccetta a sinistra, numero di pagina, freccetta a destra, dove all'interno
           del numero di pagina si possa editare la pagina, così che se sono tante uno se le
           gestisca come gli pare». Il numero sta in mezzo alle due freccette ed e' scrivibile: si
           batte il numero, Invio, e ci si salta. Si aggiorna da solo cambiando pagina in altro
           modo - ma non mentre ci si sta scrivendo dentro, sennò sparirebbe sotto le dita. */
        '<span class="vaipag" id="tim_vaipag">' +
        '  <button type="button" class="freccia" id="tim_prec" title="Pagina precedente">&#8249;</button>' +
        '  <input type="text" inputmode="numeric" maxlength="4" id="tim_npag" ' +
        'title="Scrivi il numero della pagina e premi Invio" aria-label="numero di pagina">' +
        '  <button type="button" class="freccia" id="tim_succ" title="Pagina successiva">&#8250;</button>' +
        '  <span class="su">di <b id="tim_tot">1</b></span>' +
        '</span>' +
        /* la griglia della pagina, subito dopo il numero: e' della pagina, quindi sta con la
           pagina (Michele, 29/09: «la griglia selezionata con la possibilita' di poterla
           modificare la metterei tra il numero di pagina e lo zoom»). Prima era in fondo a
           destra, lontanissima da quello a cui si riferisce. */
        '<button type="button" id="tim_bgriglia" style="display:none"></button>' +
        '<button type="button" id="tim_occhio" title="Guarda com\'era impaginato prima">' +
        '  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5C6.5 5 2.3 9.1 1 12c1.3 2.9 5.5 7 11 7s9.7-4.1 11-7c-1.3-2.9-5.5-7-11-7zm0 11.5A4.5 4.5 0 1 1 16.5 12 4.5 4.5 0 0 1 12 16.5zm0-7A2.5 2.5 0 1 0 14.5 12 2.5 2.5 0 0 0 12 9.5z"/></svg>' +
        '</button>' +
        '<span class="zoomini" id="tim_zoom">' +
        '  <button type="button" id="tim_zmeno" title="Rimpicciolisci">&#8722;</button>' +
        '  <input type="range" id="tim_zbarra" min="20" max="200" step="2">' +
        '  <button type="button" id="tim_zpiu" title="Ingrandisci">+</button>' +
        '  <span class="q" id="tim_zq">48%</span>' +
        '  <button type="button" class="testo" id="tim_zfit" title="Adatta la pagina allo spazio che resta">adatta</button>' +
        /* IST-626: pagina singola o pagine affiancate. Preme il pulsante dell'editor, che i pannelli
           del menabo' coprono: la scelta e' una sola, per l'editor e per il menabo'. */
        '  <button type="button" class="testo" id="tim_affianca" title="Pagine affiancate: due pagine insieme, come il volantino aperto">affiancate</button>' +
        '</span>' +
        /* IST-627: la ricerca per codice. Si scrive il codice, Invio, e si arriva alla casella;
           Invio di nuovo passa al risultato dopo. La vede anche chi guarda in sola lettura: non
           cambia niente del piano. */
        '<span class="cerca" id="tim_cerca">' +
        '  <span class="campo">' +
        '    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5 14h-.8l-.3-.3A6.5 6.5 0 1 0 14 15.5l.3.3v.8l5 5 1.5-1.5-5-5zm-6 0a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9z"/></svg>' +
        '    <input type="text" id="tim_cerca_cod" maxlength="40" autocomplete="off" placeholder="Cerca codice" ' +
        'title="Scrivi un codice, o almeno le sue prime 3 cifre, e premi Invio. Invio di nuovo: il risultato successivo" ' +
        'aria-label="cerca per codice">' +
        '  </span>' +
        '  <span class="esito" id="tim_cerca_esito"></span>' +
        '</span>' +
        /* il divieto da trascinare: seconda strada per bloccare una casella, si prende da qui e
           si molla dove si vuole (Michele, 28/09: «metterei il divieto d'accesso da trascinare e
           mettere all'interno di una certa posizione»). L'icona gliela si mette appena sotto,
           perche' qui non e' ancora stata scritta. */
        '<span id="tim_divieto" draggable="true" style="display:none" ' +
        'title="Trascinalo su una casella per bloccarla"></span>' +
        '<span class="stato" id="tim_stato"></span>' +
        '<span class="destra">' +
        /* j309: LA GUIDA. Michele, 29/09: «quando si clicca sul timone mi fai apparire un'icona
           info magari di un altro colore rispetto al blu delle info di correggo normale (magari
           bordeaux) e all'interno mi metti un PDF con una guida che mi devi fare te con tutta la
           spiegazione di ogni singolo pulsante».
           E' un collegamento e non un pulsante: si apre in una finestra nuova, il browser il PDF lo
           sa mostrare da se', e chi vuole se lo scarica o se lo stampa senza chiedere niente a noi.
           Sta per primo nel gruppo di destra perche' SALVA e ANNULLA vanno e vengono: se stesse in
           mezzo, si sposterebbe da sola ogni volta che tocchi qualcosa.
           La versione nell'indirizzo va cambiata quando si rifa' la guida, sennò chi l'ha gia'
           aperta continua a vedere quella vecchia dalla cache. */
        /* j312: IL REPORT, solo per l'Agenzia. Parte nascosto e lo scopre carica() quando il
           server dice che chi guarda e' l'Agenzia (puoGestireFinestra, che vale proprio quello).
           Non e' un controllo di sicurezza - dentro ci sono dati che il Marketing vede comunque -
           e' che al Marketing non serve: il report racconta il lavoro suo. */
        /* j317: FATTO. Lo preme l'Agenzia quando ha riportato sull'impaginato quello che il
           Marketing ha chiesto col timone, e spegne la casella «TIMONE» che lampeggia nella home.
           Parte nascosto: lo accende carica() solo se il server dice che c'e' del lavoro che
           aspetta (daSistemare), cioe' la stessa regola che accende la casella nella home. */
        '  <button type="button" id="tim_sistemato" class="fatto" style="display:none" ' +
        'title="Ho riportato sull\'impaginato le modifiche del Marketing: spegni l\'avviso nella home">' +
        'FATTO</button>' +
        '  <button type="button" id="tim_report_apri" style="display:none" ' +
        'title="Report delle modifiche: cosa ha cambiato il Marketing, pagina per pagina">REPORT</button>' +
        /* j324: I FILTRI PER IL PLUG-IN. Solo per l'Agenzia e solo a finestra chiusa - gli stessi
           due paletti che il server controlla da se' (ServizioTimone.Esporta.cs): qui si nasconde
           il bottone, la', se qualcuno chiamasse la rotta a mano, si risponde 403 o 423.
           Sta accanto a REPORT perche' sono le due cose che fa l'Agenzia a fine giro: prima guarda
           cosa e' cambiato, poi porta il pacchetto al plug-in. */
        '  <button type="button" id="tim_filtri" style="display:none" ' +
        'title="Scarica il pacchetto dei filtri da copiare nella cartella di lavorazione del plug-in">' +
        'FILTRI</button>' +
        '  <a id="tim_guida" href="' + C4_BASE + 'guide/guida-timone.pdf?v=i1242" target="_blank" rel="noopener" ' +
        'title="Guida del menabò avanzato: cosa fa ogni pulsante (PDF, 11 pagine)">i</a>' +
        '  <span class="sporco" id="tim_sporco" style="display:none"></span>' +
        // IST-623: annulla e rifai un passo (solo Coop)
        '  <button type="button" id="tim_indietro" class="chiaro passo" style="display:none" ' +
        'title="Annulla l\'ultima modifica (Ctrl+Z, Cmd+Z su Mac)">&#8630; Annulla</button>' +
        '  <button type="button" id="tim_avanti" class="chiaro passo" style="display:none" ' +
        'title="Rifai la modifica annullata (Ctrl+Maiusc+Z, Cmd+Maiusc+Z su Mac)">&#8631; Rifai</button>' +
        '  <button type="button" id="tim_annulla" style="display:none">ANNULLA LE MODIFICHE</button>' +
        '  <button type="button" id="tim_salva" class="salva" style="display:none">SALVA</button>' +
        '  <button type="button" id="tim_chiudi" class="chiaro">CHIUDI</button>' +
        '</span>';
    document.body.appendChild(barra);

    /* I20-1190: l'altezza VERA della barra, per chi sta sotto (--tim-h). A finestra stretta va su
       due righe; da chiusa e' nascosta e misura 0: allora resta 42px, la sua altezza di sempre. */
    function altezzaBarra() {
        var h = barra.offsetHeight;
        document.documentElement.style.setProperty('--tim-h', (h > 0 ? h : 42) + 'px');
    }
    if (window.ResizeObserver) new ResizeObserver(altezzaBarra).observe(barra);
    window.addEventListener('resize', altezzaBarra);

    /* LE TRE ICONE, scritte una volta sola e usate in tre posti: sul pulsante del box, dentro la
       finestrella del cestino e sulla testa del pannello di destinazione. Michele, 28/09: «per far
       capire meglio le icone degli elementi in sospeso e fuori volantino ed eliminati metti accanto
       l'icona, cosi' l'utente capisce dove andranno le referenze». Il punto e' proprio che sia la
       STESSA in tutti e tre i posti: se cambi una, cambiala qui e cambia da sola anche altrove. */
    var ICO_PAUSA = '<svg viewBox="0 0 24 24" aria-hidden="true">' +
                    '<rect x="6.5" y="5" width="4" height="14" rx="1.2"/>' +
                    '<rect x="13.5" y="5" width="4" height="14" rx="1.2"/></svg>';
    /* fuori volantino: il foglio a sinistra e la freccia che ne esce. Non e' un cestino, perche'
       non e' buttata via: e' una scelta, sta fuori dal volantino e basta. */
    var ICO_FUORI = '<svg viewBox="0 0 24 24" aria-hidden="true">' +
                    '<path d="M4.5 3h8.5v2H6.5v14H13v2H4.5a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 4.5 3z"/>' +
                    '<path d="M16.6 7.4 15.2 8.8l2.2 2.2H9.5v2h7.9l-2.2 2.2 1.4 1.4L21.4 12z"/></svg>';
    /* il divieto d'accesso: cerchio pieno con la barra bianca in mezzo. Si legge anche piccolo e
       non si confonde con niente altro. */
    /* il divieto d'accesso vero: disco PIENO rosso e striscia BIANCA in mezzo, come il segnale
       stradale (Michele, 29/09: «il segnale di divieto lo farei rosso con la striscia bianca»).
       Il disco prende il colore dal CSS, cosi' si puo' scurire al passaggio del mouse; la
       striscia e' bianca scritta qui, perche' bianca deve restare sempre. */
    var ICO_DIVIETO = '<svg viewBox="0 0 24 24" aria-hidden="true">' +
                      '<circle cx="12" cy="12" r="10"/>' +
                      '<rect x="5.6" y="10.5" width="12.8" height="3" rx="1.2" fill="#fff"/></svg>';
    /* la MATITA: apre la scheda dell'Edit avanzato su questa referenza (Michele, 29/09: «ci devi
       fare una matita come icona che sta a significare modifica referenza»). */
    var ICO_MATITA = '<svg viewBox="0 0 24 24" aria-hidden="true">' +
                     '<path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 ' +
                     '0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>';
    var ICO_CESTINO = '<svg viewBox="0 0 24 24" aria-hidden="true">' +
                      '<path d="M9 3h6l1 2h4v2H4V5h4l1-2zM6 8h12l-1 12.2A1.8 1.8 0 0 1 15.2 22H8.8a1.8 1.8 0 0 1-1.8-1.8L6 8zm4 2v9h1.5v-9H10zm3.5 0v9H15v-9h-1.5z"/></svg>';
    /* j294 - COPIA IL CODICE. Michele, 29/09: «se sono tanti i codici in un gruppo ci metti "..."
       e poi dai la possibilita' all'utente con un pulsantino di copiare tutto il codice anche se
       non lo vede. nel caso lo incollera' sulle sue note del pc».
       Due fogli sovrapposti: e' l'icona che tutti leggono come «copia». Il segno di spunta la
       sostituisce per un attimo dopo il clic, cosi' si vede che e' andata. */
    var ICO_COPIA = '<svg viewBox="0 0 24 24" aria-hidden="true">' +
                    '<path d="M9 2h9a2 2 0 0 1 2 2v12h-2V4H9V2z"/>' +
                    '<path d="M5 6h9a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zm0 2v12h9V8H5z"/></svg>';
    var ICO_FATTO = '<svg viewBox="0 0 24 24" aria-hidden="true">' +
                    '<path d="M9.6 17.6 4.4 12.4l1.7-1.7 3.5 3.5 8.3-8.3 1.7 1.7z"/></svg>';
    /* DEPRECATO dal j296 - non e' piu' usata da nessuno, e si tiene qui perche' sapere com'e'
       andata serve.
       In j295 era l'icona del pulsante sulla casella che apriva l'elenco del gruppo: tre fogli
       sovrapposti, «qui dentro ce n'e' piu' di una». In j296 e' arrivata la graffetta per unire le
       referenze, e sulla stessa casella sarebbe stato il SETTIMO pulsante (numero di casella,
       sposta a pagina, pausa, cestino, matita, fogli, graffetta) su una striscia larga un dito:
       Michele si era gia' lamentato una volta di un menu' troppo pieno. Quindi le due cose sono
       diventate una finestra sola, e l'icona e' la graffetta - che e' quella che aveva chiesto lui.
       Se si riattivasse: non si romperebbe niente, ma tornerebbero due pulsanti dove ne basta uno,
       e l'utente dovrebbe indovinare quale dei due apre cosa. Prima di rimetterla, chiedere. */
    var ICO_GRUPPO = '<svg viewBox="0 0 24 24" aria-hidden="true">' +
                     '<path d="M4 6h13v2H4V6zm0 4.5h13v2H4v-2zM4 15h13v2H4v-2z"/>' +
                     '<path d="M19.5 6h1.5v11h-1.5z"/></svg>';
    /* j296 - LA GRAFFETTA. Michele, 29/09, su come unire le referenze: «Una graffetta sulla
       casella». Apre la finestra del gruppo: da li' si vedono le referenze che ci sono dentro, si
       staccano, e si uniscono quelle di fuori. */
    /* IL «NO FOTO» DI SISTEMA. Michele, 29/09: «quando non c'e' la foto non mettere senza foto,
       metti quel no foto che abbiamo a sistema su istanta». E' lo stesso file che usa la scheda
       dell'Edit avanzato (in Dettaglio.cshtml la riga e' IMG + 'nofoto.png', con IMG che vale
       C4_BASE + 'immagini-correggo/'): non una scritta inventata da me. */
    var VIA_NOFOTO = C4_BASE + 'immagini-correggo/nofoto.png';

    var ICO_GRAFFETTA = '<svg viewBox="0 0 24 24" aria-hidden="true">' +
                        '<path d="M16.1 6.3 8.4 14a2.1 2.1 0 0 0 3 3l7.2-7.2a4.2 4.2 0 0 0-6-6L4.9 ' +
                        '11.4a6.3 6.3 0 0 0 8.9 8.9l6.3-6.3-1.4-1.4-6.3 6.3a4.3 4.3 0 0 1-6.1-6.1l7.7-7.7a2.2 ' +
                        '2.2 0 0 1 3.1 3.1l-7.2 7.2a.1.1 0 0 1-.2-.2l7.7-7.7-1.3-1.2z"/></svg>';
    /* I20-1197: la forbice dello strappo (ICO_SGRUPPA) se n'e' andata: il bottone «STACCA E
       SOSPENDI» della finestra del gruppo era l'unico a usarla, e ora e' solo testo. */

    function pannello(id, titolo, icona) {
        var p = document.createElement('div');
        p.className = 'tim_pan';
        p.id = id;
        p.innerHTML = '<div class="testa">' + (icona || '') + titolo + '<span class="n">0</span></div>' +
                      '<div class="corpo"></div>';
        document.body.appendChild(p);
        return p;
    }
    var panSospesi = pannello('tim_sospesi', 'Elementi sospesi', ICO_PAUSA);
    var panFuori = pannello('tim_fuori', 'Referenze fuori volantino', ICO_FUORI);
    var panEliminate = pannello('tim_eliminate', 'Referenze eliminate', ICO_CESTINO);
    var pannelli = [panSospesi, panFuori, panEliminate];

    var etDivieto = document.getElementById('tim_divieto');
    etDivieto.innerHTML = ICO_DIVIETO + '<span>blocca</span>';

    /* L'etichetta arriva dal dna del box e porta dentro i tag del tracciato, tipo
       "<DESCRIZIONE_TITOLO>MAGNUM X4 MANDORLE</DESCRIZIONE_TITOLO>". A schermo sono rumore:
       si tolgono e si stringono gli spazi. Il testo vero non si perde, si nasconde solo la
       impalcatura.
       I20-1183: anche l'a capo forzato di InDesign, che arriva come FORCED_LINE_BREAK, diventa
       uno spazio, come nelle altre etichette su una riga di Correggo4 (I20-1170). */
    var ACAPO_FORZATO = /FORCED_LINE_BREAK/g;
    function leggibile(s) {
        return String(s === null || s === undefined ? '' : s)
            .replace(ACAPO_FORZATO, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    }

    function esc(s) {
        return (s === null || s === undefined) ? '' : String(s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function token() {
        var i = document.querySelector('input[name="__RequestVerificationToken"]');
        return i ? i.value : '';
    }

    function chiedi(via) {
        return fetch(via, { credentials: 'same-origin' }).then(function (r) { return r.json(); });
    }

    function manda(via, corpo) {
        return fetch(via, {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', 'RequestVerificationToken': token() },
            body: JSON.stringify(corpo || {})
        }).then(function (r) { return r.json(); });
    }

    function quando(d) {
        if (!d) return '';
        var x = new Date(d);
        return isNaN(x) ? '' : x.toLocaleString('it-IT',
            { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    }

    /* DEPRECATO (j255, 28/09) - per il campo datetime-local ci vuole l'ora locale scritta come
       2026-10-05T18:30. Serviva alla finestrella che apriva la finestra del Marketing dalla barra
       del timone, tolta su richiesta di Michele (vedi la nota piu' sotto): oggi nessuno la chiama.
       Non e' cancellata perche' e' il pezzo che servirebbe a qualsiasi campo data futuro dentro il
       timone - per esempio se un domani si mettera' qui una scadenza del piano. Riattivandola non
       succede niente di suo: e' una funzione pura, restituisce solo una stringa. */
    function perIlCampo(d) {
        var p = function (n) { return (n < 10 ? '0' : '') + n; };
        return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
               'T' + p(d.getHours()) + ':' + p(d.getMinutes());
    }

    /* ---------- quale pagina si sta guardando ---------- */
    /* Le pagine che si stanno guardando. Di solito una, ma l'editor sa fare anche la lettura
       affiancata (due pagine insieme): in quel caso si disegna su tutte e due. */
    function fogliVisibili() {
        var fuori = [];
        document.querySelectorAll('.foglio').forEach(function (f) {
            if (f.offsetParent !== null) fuori.push(f);
        });
        if (!fuori.length) {
            var primo = document.querySelector('.foglio');
            if (primo) fuori.push(primo);
        }
        return fuori;
    }

    function foglioVisibile() {
        return fogliVisibili()[0] || null;
    }

    /* IST-626: con le pagine affiancate i fogli visibili sono due, e «la pagina che si guarda» - quella
       della barra, di + PAGINA e TOGLI, della miniatura scelta - e' l'ultima su cui si e' premuto il
       mouse: la miniatura scelta dell'editor se e' una delle due, sennò quella segnata qui (le
       pagine aggiunte non hanno miniatura), sennò quella di sinistra. */
    var numeroBarra = null;
    function numeroPaginaVisibile() {
        var nums = fogliVisibili().map(function (f) { return parseInt(f.dataset.numero, 10); });
        if (nums.length > 1) {
            var c = document.querySelector('.pannello_pagine .cella.pag_selected');
            var nc = c ? parseInt(c.dataset.pagina, 10) : NaN;
            if (nums.indexOf(nc) >= 0) return nc;
            if (numeroBarra !== null && nums.indexOf(numeroBarra) >= 0) return numeroBarra;
        }
        return nums.length ? nums[0] : 1;
    }

    function affiancate() {
        return document.body.classList.contains('pagine_affiancate');
    }

    /* Le pagine nell'ordine in cui si sfogliano: quello del piano dove c'e' la gestione delle pagine
       (IST-617), sennò per numero. */
    function ordineVista() {
        if (gestionePagine()) return pagineInOrdine();
        return ((piano && piano.pagine) || []).filter(function (p) { return p.attiva !== false; })
            .sort(function (a, b) { return a.numero - b.numero; });
    }

    // la coppia di una pagina: la copertina da sola, poi a due a due, come il volantino aperto
    function coppiaVista(p) {
        if (!p) return [];
        var o = ordineVista(), i = o.indexOf(p);
        if (i < 0) return [p];
        if (i === 0) return [o[0]];
        var s = (i % 2 === 1) ? i : i - 1;
        return o.slice(s, s + 2);
    }

    /* Mostra la coppia della pagina «numero» nell'ordine del piano. L'editor fa le coppie col numero
       delle sue miniature, che con pagine spostate o aggiunte non e' piu' l'ordine del menabo':
       percio' col menabo' aperto i fogli li accende il menabo'. */
    function mostraCoppia(numero) {
        var p = (piano.pagine || []).filter(function (x) { return x.numero === numero; })[0];
        var nums = coppiaVista(p).map(function (x) { return String(x.numero); });
        if (!nums.length) nums = [String(numero)];
        var fogli = nums.map(function (n) {
            return document.querySelector('.foglio[data-numero="' + n + '"]');
        }).filter(function (f) { return !!f; });
        if (!fogli.length) return false;
        document.querySelectorAll('.foglio').forEach(function (x) {
            x.style.display = fogli.indexOf(x) >= 0 ? 'inline-block' : 'none';
        });
        // la sinistra prima della destra, anche se nell'area i fogli stanno in un altro ordine
        if (fogli.length === 2 && (fogli[1].compareDocumentPosition(fogli[0]) & Node.DOCUMENT_POSITION_FOLLOWING)) {
            fogli[0].parentNode.insertBefore(fogli[0], fogli[1]);
        }
        document.querySelectorAll('.pannello_pagine .cella').forEach(function (c) {
            var n = c.dataset.pagina;
            c.classList.toggle('pag_selected', n === String(numero));
            c.classList.toggle('pag_coppia', n !== String(numero) && nums.indexOf(n) >= 0);
        });
        numeroBarra = numero;
        var area = document.getElementById('area');
        if (area) area.scrollTop = 0;
        setTimeout(disegna, 40);
        return true;
    }

    /* Cambiare pagina senza toccare il codice dell'editor: si finge il clic sulla miniatura,
       che ha gia' il suo gestore (Dettaglio.cshtml, vaiAPagina). Funziona anche col pannello
       delle pagine nascosto. */
    function vaiA(numero) {
        // IST-626: con le pagine affiancate si accende la coppia del piano
        if (aperto && piano && affiancate()) return mostraCoppia(Number(numero));
        var cella = document.querySelector('.pannello_pagine .cella[data-pagina="' + numero + '"]');
        if (cella) {
            cella.click();
            setTimeout(disegna, 40);
            return true;
        }
        /* IST-617: una pagina aggiunta nel menabo' non ha la miniatura dell'editor: si accende il suo
           foglio come farebbe l'editor (vaiAPagina in Dettaglio.cshtml), e nel pannello dell'editor
           non resta scelta nessuna pagina. */
        var f = document.querySelector('.foglio.tim_aggiunta[data-numero="' + numero + '"]');
        if (!f) return false;
        document.querySelectorAll('.foglio').forEach(function (x) {
            x.style.display = x === f ? 'inline-block' : 'none';
        });
        document.querySelectorAll('.pannello_pagine .cella').forEach(function (c) {
            c.classList.remove('pag_selected');
        });
        var area = document.getElementById('area');
        if (area) area.scrollTop = 0;
        setTimeout(disegna, 40);
        return true;
    }

    function quantePagine() {
        if (gestionePagine()) return pagineInOrdine().length;
        return document.querySelectorAll('.foglio:not(.tim_aggiunta)').length;
    }

    /* ---------- IST-617: LE PAGINE DEL PIANO, AGGIUNTE, TOLTE E SPOSTATE (solo Coop) ----------
       Il NUMERO di una pagina resta quello dell'impaginato: e' l'identita' che usano le voci
       (paginaOrigine), i fogli dell'editor (data-numero) e il Report Correggo del Plugin. Il POSTO nel
       volantino lo da' l'ordine del piano, e chi lavora vede quello: «Pag. 29», con sotto «era la 26».
       Una pagina tolta ha attiva = false; una pagina aggiunta ha un numero dopo l'ultima del volantino
       e un foglio scuro disegnato da qui, perche' nell'editor non c'e'.
       Dove la gestione delle pagine e' spenta il posto e' il numero, e niente cambia. */
    function gestionePagine() {
        return !!(piano && piano.esiste === true && piano.gestionePagine === true);
    }

    function pagineInOrdine() {
        return rpPagineInOrdine(piano);
    }

    // il posto della pagina nel volantino del piano, quello che si fa vedere
    function postoDi(p) {
        return p ? rpPostoDi(piano, p) : '';
    }

    function paginaVista() {
        var n = numeroPaginaVisibile();
        return (piano && piano.pagine || []).filter(function (p) { return p.numero === n; })[0] || null;
    }

    function postoVisibile() {
        var p = paginaVista();
        return p && p.attiva !== false ? postoDi(p) : numeroPaginaVisibile();
    }

    /* La pagina prima o dopo di quella che si guarda, nell'ordine del piano. Senza la gestione delle
       pagine e' il numero meno o piu' uno, come sempre. */
    function vaiAccanto(passo) {
        // IST-626: con le pagine affiancate si va alla coppia prima o dopo
        if (affiancate()) {
            var o = ordineVista(), cp = coppiaVista(paginaVista());
            if (!cp.length) return;
            var dove = passo > 0 ? o[o.indexOf(cp[cp.length - 1]) + 1] : o[o.indexOf(cp[0]) - 1];
            if (dove) vaiA(coppiaVista(dove)[0].numero);
            return;
        }
        if (!gestionePagine()) { vaiA(numeroPaginaVisibile() + passo); return; }
        var ordine = pagineInOrdine();
        var i = ordine.indexOf(paginaVista());
        var dest = ordine[i + passo];
        if (dest) vaiA(dest.numero);
    }

    /* I fogli delle pagine aggiunte: uno per pagina aggiunta e non tolta, a menabo' aperto. Si
       mettono in fondo all'area, accanto a quelli dell'editor, cosi' zoom e cambio pagina li trattano
       come gli altri; l'immagine e' una pagina scura della misura delle altre, con la scritta. Se
       sparisce il foglio che si stava guardando (pagina tolta, ANNULLA, menabo' chiuso) si torna su
       una pagina del volantino. */
    var ultimaVera = 1;
    function immagineAggiunta(p) {
        var w = Math.round(Number(p.larghezza) || 210), h = Math.round(Number(p.altezza) || 287);
        var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + (w * 3) +
                  '" height="' + (h * 3) + '"><rect width="100%" height="100%" fill="#1e2a31"/>' +
                  '<text x="50%" y="48%" text-anchor="middle" fill="#8fa9b6" font-family="Arial,sans-serif" ' +
                  'font-weight="bold" font-size="' + Math.round(w / 12) + '">PAGINA AGGIUNTA</text>' +
                  '<text x="50%" y="54%" text-anchor="middle" fill="#6f8792" font-family="Arial,sans-serif" ' +
                  'font-size="' + Math.round(w / 26) + '">nell\'impaginato non c\'e\'</text></svg>';
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }

    function sistemaFogliAggiunti() {
        var area = document.getElementById('area');
        if (!area) return;
        var vista = foglioVisibile();
        if (vista && !vista.classList.contains('tim_aggiunta')) ultimaVera = parseInt(vista.dataset.numero, 10) || ultimaVera;
        var servono = {};
        if (aperto && gestionePagine()) (piano.pagine || []).forEach(function (p) {
            if (p.aggiunta && p.attiva !== false) servono[String(p.numero)] = p;
        });
        var persa = false;
        document.querySelectorAll('.foglio.tim_aggiunta').forEach(function (f) {
            if (servono[f.dataset.numero]) { delete servono[f.dataset.numero]; return; }
            if (f.style.display !== 'none') persa = true;
            f.remove();
        });
        Object.keys(servono).forEach(function (k) {
            var p = servono[k];
            var f = document.createElement('div');
            f.className = 'foglio tim_aggiunta';
            f.dataset.numero = String(p.numero);
            var modello = document.querySelector('.foglio:not(.tim_aggiunta)');
            f.style.width = modello && modello.style.width ? modello.style.width : '48%';
            f.style.display = 'none';
            f.innerHTML = '<img class="pagina" alt="pagina aggiunta" src="' + immagineAggiunta(p) + '">';
            area.appendChild(f);
            if (osservatore) osservatore.observe(f, { attributes: true, attributeFilter: ['style', 'class'] });
        });
        if (!persa) return;
        // a menabo' chiuso si torna sulla pagina col clic sulla miniatura dell'editor e basta:
        // vaiA ridisegnerebbe il menabo' sopra l'editor
        if (aperto) { vaiA(ultimaVera); return; }
        var cella = document.querySelector('.pannello_pagine .cella[data-pagina="' + ultimaVera + '"]');
        if (cella) cella.click();
    }

    /* ---------- il disegno ---------- */
    function pulisci() {
        chiudiPagine();
        chiudiCestino();
        document.querySelectorAll('.tim_casella, .tim_cella, .tim_bloccata').forEach(function (c) { c.remove(); });
        var m = document.getElementById('tim_messaggio');
        if (m) m.remove();
    }

    function messaggio(titolo, testo, bottoneTesto, azione) {
        var d = document.getElementById('tim_messaggio');
        if (d) d.remove();
        d = document.createElement('div');
        d.id = 'tim_messaggio';
        d.innerHTML = '<h3>' + esc(titolo) + '</h3><div>' + esc(testo) + '</div>';
        if (bottoneTesto) {
            var b = document.createElement('button');
            b.type = 'button';
            b.textContent = bottoneTesto;
            b.addEventListener('click', function () { b.disabled = true; d.remove(); azione(); });
            d.appendChild(b);
            // quando c'e' qualcosa da confermare ci vuole sempre anche il modo di non farlo
            var n = document.createElement('button');
            n.type = 'button';
            n.className = 'no';
            n.textContent = 'Lascia stare';
            n.addEventListener('click', function () { d.remove(); });
            d.appendChild(n);
        } else {
            // anche un avviso senza scelte deve potersi chiudere: prima se ne andava solo al
            // ridisegno, e chi lo leggeva restava li' senza capire come toglierlo
            var c2 = document.createElement('button');
            c2.type = 'button';
            c2.textContent = 'Ho capito';
            c2.addEventListener('click', function () { d.remove(); });
            d.appendChild(c2);
        }
        document.body.appendChild(d);
    }

    /* Una domanda con piu' di due risposte: serve all'uscita con modifiche non salvate.
       scelte = [{testo, chiaro, fai}] */
    function domanda(titolo, testo, scelte) {
        var d = document.getElementById('tim_messaggio');
        if (d) d.remove();
        d = document.createElement('div');
        d.id = 'tim_messaggio';
        d.innerHTML = '<h3>' + esc(titolo) + '</h3><div>' + esc(testo) + '</div>';
        scelte.forEach(function (s) {
            var b = document.createElement('button');
            b.type = 'button';
            if (!s.chiaro) b.className = 'no';
            b.textContent = s.testo;
            b.addEventListener('click', function () { d.remove(); s.fai(); });
            d.appendChild(b);
        });
        document.body.appendChild(d);
    }

    /* Una casella sta sopra il prodotto vero, alla sua geometria, e dentro ci si mette il
       ritaglio della pagina: la stessa tecnica della finestra delle propagazioni (j232). La
       pagina e' un file statico, il taglio lo fa il browser spostando l'immagine. */
    /* Il riquadro di una casella bloccata (j280): righine diagonali, il divieto grosso in mezzo e
       la parola «bloccata». Ci si passa sopra col mouse e compare la ✕ per liberarla. */
    function disegnaBloccata(foglio, pagina, b, q) {
        if (!q) return;
        var pw = Number(pagina.larghezza), ph = Number(pagina.altezza);
        if (!pw || !ph) return;
        var d = document.createElement('div');
        d.className = 'tim_bloccata';
        d.dataset.pag = pagina.id;
        d.dataset.k = b.posizione;
        d.style.left = (q.x / pw * 100) + '%';
        d.style.top = (q.y / ph * 100) + '%';
        d.style.width = (q.w / pw * 100) + '%';
        d.style.height = (q.h / ph * 100) + '%';
        d.title = 'Casella ' + b.posizione + ' bloccata: qui non va nessuna referenza';
        d.innerHTML = ICO_DIVIETO + '<span class="dice">bloccata</span>' +
            (piano.puoScrivere === true
                ? '<button type="button" class="libera" data-pag="' + pagina.id + '" data-k="' +
                  b.posizione + '" title="Libera questa casella">&#10005;</button>'
                : '');
        foglio.appendChild(d);
    }

    /* Il bottone della matita, uguale nei due posti in cui compare. Michele, 29/09: «un bottone
       che metterai vicino al cestino, con una matita come icona, che sta a significare modifica
       referenza: se ci cliccano devono vedere la stessa cosa che vedono in edit avanzato e poter
       fare le stesse identiche cose - prezzi, foto, loghi, azioni». */
    function bottoneMatita(v) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'icona matita';
        b.dataset.voce = v.id;
        b.title = 'Modifica referenza: prezzi, foto, loghi e azioni (Edit avanzato)';
        b.innerHTML = ICO_MATITA;
        return b;
    }

    function disegnaCasella(foglio, v, pagina, dove) {
        var vw = Number(v.w), vh = Number(v.h);
        if (!vw || !vh) return;

        /* DUE PAGINE IN BALLO, e non e' un dettaglio (Michele, 28/09: spostando gli occhi di bue
           da pagina 1 a pagina 2 si vedeva la foto sbagliata).
           - "pagina" e' dove la referenza va disegnata ADESSO;
           - "orig" e' la pagina da cui viene, ed e' l'unica su cui le sue coordinate x, y, w, h
             vogliono dire qualcosa. Il ritaglio va preso da li': dall'immagine di quel foglio e
             con le misure di quella pagina. Se si ritaglia dalla pagina di arrivo si prende un
             pezzo a caso di un'altra pagina. */
        var orig = (piano.pagine || []).filter(function (p) { return p.numero === v.paginaOrigine; })[0] || pagina;
        var pw = Number(orig.larghezza), ph = Number(orig.altezza);
        var dw = Number(pagina.larghezza) || pw, dh = Number(pagina.altezza) || ph;
        if (!pw || !ph || !dw || !dh) return;

        // "dove" e' la casella della griglia in cui mettere la referenza: se non c'e' griglia,
        // la referenza resta dov'e' davvero sulla pagina - ma solo se e' ancora la sua
        if (!dove && v.paginaOrigine !== pagina.numero) return;
        var q = dove || { x: Number(v.x), y: Number(v.y), w: vw, h: vh };

        var c = document.createElement('div');
        var mobile = piano && piano.puoScrivere === true && dove;   // si sposta solo dentro una griglia
        c.className = 'tim_casella' + (dove ? ' in_griglia' : '') + (mobile ? ' mobile' : '');
        if (mobile) c.draggable = true;
        // la casella si posiziona sulla pagina di ARRIVO
        c.style.left = (q.x / dw * 100) + '%';
        c.style.top = (q.y / dh * 100) + '%';
        c.style.width = (q.w / dw * 100) + '%';
        c.style.height = (q.h / dh * 100) + '%';
        var quanteQui = quanteNelGruppo(v);
        c.title = codiceDi(v) + (v.etichetta ? '\n' + leggibile(v.etichetta) : '') +
                  (quanteQui > 1 ? '\n\nGruppo di ' + quanteQui + ' referenze: occupano una casella sola.' : '') +
                  (mobile ? '\n\nTrascinala su un\'altra casella per spostarla.' : '');
        c.dataset.voce = v.id;
        // IST-627: la casella del codice cercato. Il lampeggio solo appena trovata: i ridisegni
        // (zoom, cambio pagina) rifanno la casella, e lampeggerebbe ogni volta
        if (eCercata(v)) {
            c.classList.add('cercata');
            if (Date.now() < cercata.lampoFino) c.classList.add('lampo');
        }

        /* j304: QUANTO E' GRANDE QUESTA CASELLA, in pixel veri sullo schermo. Serve a scegliere
           quanta roba ci sta nella scheda. Si misura, non si indovina dalla griglia: la stessa
           griglia su una pagina di formato diverso fa caselle diverse, e lo zoom le cambia tutte
           in continuazione (per questo disegna() viene richiamata a ogni cambio di zoom). */
        var largoFoglio0 = foglio.clientWidth || 0, altoFoglio0 = foglio.clientHeight || 0;
        // I20-1183: oltre lo zoom «adatta» la scheda si ingrandisce intera, quindi la sua forma si
        // sceglie sulla misura che la casella avrebbe a zoom «adatta»
        var scala = scalaScheda();
        var largaPx = largoFoglio0 ? q.w / dw * largoFoglio0 / scala : 999;
        var altaPx = altoFoglio0 ? q.h / dh * altoFoglio0 / scala : 999;
        if (largaPx < 140 || altaPx < 92) c.classList.add('minima');
        else if (largaPx < 200 || altaPx < 128) c.classList.add('stretta');

        /* j300: DENTRO LA CASELLA VA LA SCHEDA, non piu' il ritaglio della pagina stampata.
           Michele, 29/09: «invece di fare dei ritagli sulla referenza forse gestirei l'interfaccia
           del box diversamente. Metterei uno sfondo bianco nelle ref, il dato della foto e prezzi
           li ricevi gia'.. forse la creerei piu' tecnica». Ha visto la preview e ha risposto
           «ESATTAMENTE. Cosi' la voglio».
           Il ritaglio resta qui sotto, marcato deprecato, perche' spiega da dove veniamo. */
        disegnaScheda(c, v, scala);

        /* IL NUMERO DELLA CASELLA, sempre. Prima lo disegnavo solo sulle caselle che non si
           possono spostare, perche' sulle altre il numero lo diceva il menu a tendina della
           striscia; ma da quando la striscia si vede solo col mouse sopra (j304), senza questo
           la casella non direbbe piu' il suo numero. */
        if (v.posizione) {
            var nm = document.createElement('div');
            nm.className = 'num';
            nm.textContent = v.posizione;
            c.appendChild(nm);
        }

        if (v.posizione && mobile) {
            // il numerino della casella diventa un menu a tendina, e accanto ci sta il bottone
            // per mandare la referenza su un'altra pagina (Michele, 28/09)
            var cmd = document.createElement('div');
            cmd.className = 'cmd';
            cmd.draggable = false;        // qui sopra non si comincia a trascinare

            var sel = document.createElement('select');
            sel.title = 'Sposta in un\'altra casella di questa pagina';
            var quante = Number(pagina.capienza) || 0;
            for (var k = 1; k <= quante; k++) {
                var o = document.createElement('option');
                o.value = k; o.textContent = k;
                // j280: le caselle bloccate si vedono anche qui, e non si possono scegliere
                // la parola resta (l'elenco aperto la mostra tutta) ma si scrive corta: cosi'
                // anche dove un select a larghezza fissa non arrivasse, il danno e' piccolo
                if (bloccoIn(pagina.id, k)) { o.textContent = k + ' bloccata'; o.disabled = true; }
                if (k === v.posizione) o.selected = true;
                sel.appendChild(o);
            }
            sel.dataset.voce = v.id;
            cmd.appendChild(sel);

            /* DA CHE PARTE ESCE LA STRISCIA. E' larga circa 290 pixel: se la casella sta troppo a
               destra, uscendo a destra finirebbe fuori dal foglio. In quel caso esce a sinistra.
               Si misura il foglio adesso, perche' con lo zoom cambia di continuo. */
            var largoFoglio = foglio.clientWidth || 0;
            if (largoFoglio && (q.x / dw * largoFoglio) + 300 > largoFoglio) {
                cmd.classList.add('a_sinistra');
            }

            var bp = document.createElement('button');
            bp.type = 'button';
            bp.className = 'vaipag';
            bp.textContent = 'sposta a pagina';
            bp.dataset.voce = v.id;
            cmd.appendChild(bp);

            /* La PAUSA: mette la referenza in sospeso. Il gesto e' proprio quello - non e' tolta,
               e' messa in pausa finche' non si decide dove farla andare - e l'icona la conoscono
               tutti, si legge anche piccolissima e non si confonde col cestino (Michele, 28/09). */
            var bs = document.createElement('button');
            bs.type = 'button';
            bs.className = 'icona pausa';
            bs.dataset.voce = v.id;
            bs.title = 'Metti in sospeso: la togli dalla pagina ma resta da sistemare';
            bs.innerHTML = ICO_PAUSA;
            cmd.appendChild(bs);

            /* Il CESTINO: non butta via da solo, chiede se fuori volantino o eliminata. */
            var bc = document.createElement('button');
            bc.type = 'button';
            bc.className = 'icona cestino';
            bc.dataset.voce = v.id;
            bc.title = 'Togli dal volantino: scegli se fuori volantino o eliminata';
            bc.innerHTML = ICO_CESTINO;
            cmd.appendChild(bc);

            // j286: la matita, accanto al cestino come ha chiesto Michele
            if (v.idElemento) cmd.appendChild(bottoneMatita(v));

            /* j296: LA GRAFFETTA, su OGNI casella. Apre la finestra del gruppo, che da j296 fa
               tutte e due le cose: fa vedere le referenze che stanno in questa casella (e le
               stacca), e unisce a questa casella una referenza che sta da un'altra parte.
               In j295 erano due pulsanti; uno solo basta e la striscia resta leggibile. */
            var bg = document.createElement('button');
            bg.type = 'button';
            bg.className = 'icona graffetta';
            bg.draggable = false;
            bg.dataset.voce = v.id;
            bg.title = quanteQui > 1
                ? 'Gruppo di ' + quanteQui + ' referenze: guardale, staccane una, o unisci un\'altra'
                : 'Unisci a questa casella un\'altra referenza, per farle stare in una casella sola';
            bg.innerHTML = ICO_GRAFFETTA;
            cmd.appendChild(bg);

            /* Il DIVIETO sul box (j280). Michele l'ha voluto anche qui, oltre che sulla casella
               vuota e da trascinare: blocca la casella dove la referenza sta adesso, e la
               referenza «scorre di una posizione» - va nella prima casella buona dopo e le altre
               scalano dietro di lei. */
            var bd = document.createElement('button');
            bd.type = 'button';
            bd.className = 'icona divieto';
            bd.dataset.voce = v.id;
            bd.title = 'Blocca questa casella: la referenza scorre nella prima libera dopo';
            bd.innerHTML = ICO_DIVIETO;
            cmd.appendChild(bd);

            c.appendChild(cmd);

            /* LE MANIGLIE PER ALLARGARE (j275). Compaiono col mouse sopra il box: una striscia
               sul bordo destro per la larghezza, una sul bordo di sotto per l'altezza. Il meno
               si spegne quando si e' gia' a una casella sola. */
            function maniglia(verso, meno, piu) {
                var m = document.createElement('div');
                m.className = 'maniglia ' + verso;
                m.draggable = false;
                m.innerHTML =
                    '<button type="button" data-' + verso + '="1" data-voce="' + v.id + '" title="' + piu + '">+</button>' +
                    '<button type="button" data-' + verso + '="-1" data-voce="' + v.id + '" title="' + meno + '"' +
                    ((verso === 'largo' ? (v.colonne || 1) : (v.righe || 1)) <= 1 ? ' disabled' : '') +
                    '>&#8722;</button>';
                c.appendChild(m);
            }
            maniglia('largo', 'Stringi di una casella', 'Allarga di una casella');
            maniglia('alto', 'Abbassa di una casella', 'Alza di una casella');
        } else if (v.posizione) {
            /* j286: LA MATITA C'E' ANCHE QUANDO IL TIMONE E' IN SOLA LETTURA per chi guarda.
               Non e' una dimenticanza: la scheda dell'Edit avanzato ha permessi suoi - il
               Marketing salva, l'Agenzia conferma - e non c'entrano niente con chi in questo
               momento puo' spostare le referenze nel timone. Michele, 29/09: «se fanno modifiche
               l'agenzia deve poter salvare o confermare la correzione».
               Sta in alto a destra per non finire sopra il numero della casella. */
            if (v.idElemento) {
                var cm2 = document.createElement('div');
                cm2.className = 'cmd sola_matita';
                cm2.draggable = false;
                cm2.appendChild(bottoneMatita(v));
                c.appendChild(cm2);
            }
        }
        /* j291: sull'etichetta torna il CODICE GRUPPO per intero, come era prima di j290
           (Michele: «non mi garba che sia scomparso il codice gruppo dalle referenze»).
           j292b: e SENZA il «3x» davanti, che gli avevo messo per far vedere quante sono quando
           il codice e' lungo e la striscia lo taglia. Michele, 29/09: «togli anche quel 2x che hai
           messo davanti ai gruppi, non si può vedere». Quante sono si legge nel suggerimento del
           mouse e nei pannelli laterali, e nell'elenco del gruppo che arriva col passo dopo: non
           serve sporcare l'etichetta, che deve dire il codice e basta. */
        var cod = document.createElement('div');
        cod.className = 'cod';
        var testoCod = codiceDi(v);
        var tx = document.createElement('span');
        tx.className = 'txt';
        tx.textContent = testoCod;
        cod.appendChild(tx);
        /* j294: IL PULSANTINO CHE COPIA IL CODICE. Michele, 29/09: «se sono tanti i codici in un
           gruppo ci metti "..." e poi dai la possibilita' all'utente con un pulsantino di copiare
           tutto il codice anche se non lo vede. nel caso lo incollera' sulle sue note del pc».
           j305: c'e' SU TUTTE, anche sulle referenze singole. In j294 l'avevo messo solo sui
           gruppi, ragionando che un codice corto si legge e si ricopia a mano; ma chi lavora
           incolla, non ricopia, e non deve stare a guardare se quella casella e' un gruppo o no.
           Michele: «ho notato che nei singoli non mi hai messo il pulsante per copiare il codice..
           ne ho bisogno».
           draggable = false perche' la casella si trascina, e il tasto del mouse premuto sul
           pulsantino non deve far partire lo spostamento della referenza. */
        var bcp = document.createElement('button');
        bcp.type = 'button';
        bcp.className = 'icona copia';
        bcp.draggable = false;
        bcp.dataset.voce = v.id;
        bcp.title = quanteQui > 1
            ? 'Copia tutto il codice del gruppo (' + quanteQui + ' referenze):\n' + testoCod
            : 'Copia il codice: ' + testoCod;
        bcp.innerHTML = ICO_COPIA;
        cod.appendChild(bcp);
        c.appendChild(cod);

        foglio.appendChild(c);
    }

    /* DEPRECATO dal j300 - non la chiama piu' nessuno, e si tiene perche' sapere com'era fatta
       serve a chi legge.
       Era il contenuto della casella dal j254 al j296: un RITAGLIO della pagina stampata. La
       pagina e' un file statico gia' caricato nell'editor, e il taglio lo faceva il browser
       spostando l'immagine dentro un riquadro (la stessa tecnica della finestra delle
       propagazioni, j232) - quindi costava zero, nemmeno una chiamata.
       PERCHE' E' MORTA. Il ritaglio e' il BOX, non la referenza: dentro un gruppo si vedono tutte
       insieme, e una referenza staccata dal gruppo si vedrebbe ancora accanto alle compagne
       (Michele, 29/09: «quando sgruppiamo una referenza non si deve vedere il ritaglio del
       volantino, ci deve essere la foto del singolo caricata a sistema»). E mostrava la pagina
       GIA' STAMPATA, quindi una foto cambiata dalla scheda si vedeva solo dopo aver ricaricato.
       Al suo posto c'e' disegnaScheda, che usa la foto vera della referenza presa da Istanta.
       SE SI RIATTIVASSE: tornerebbero quei due difetti, e in piu' i due disegni si sovrapporrebbero
       nella stessa casella, perche' sono entrambi a tutta casella. Prima di rimetterla, chiedere. */
    function ritaglioDellaPagina(c, v, q, foglio, pw, ph, vw, vh) {
        var fOrig = document.querySelector('.foglio[data-numero="' + v.paginaOrigine + '"]') || foglio;
        var img = fOrig.querySelector('img.pagina');
        if (!img || !img.getAttribute('src')) return;
        var rit = document.createElement('div');
        rit.className = 'rit';
        var formaCasella = q.w / q.h, formaBox = vw / vh;
        if (formaBox >= formaCasella) {
            var alt = formaCasella / formaBox * 100;
            rit.style.left = '0'; rit.style.width = '100%';
            rit.style.height = alt + '%'; rit.style.top = ((100 - alt) / 2) + '%';
        } else {
            var lar = formaBox / formaCasella * 100;
            rit.style.top = '0'; rit.style.height = '100%';
            rit.style.width = lar + '%'; rit.style.left = ((100 - lar) / 2) + '%';
        }
        var i2 = document.createElement('img');
        i2.draggable = false;
        i2.src = img.getAttribute('src');
        i2.style.width = (pw / vw * 100) + '%';
        i2.style.height = (ph / vh * 100) + '%';
        i2.style.left = (-Number(v.x) / vw * 100) + '%';
        i2.style.top = (-Number(v.y) / vh * 100) + '%';
        rit.appendChild(i2);
        c.appendChild(rit);
    }

    /* Il riquadro che contiene tutte le referenze della pagina, in unita' di pagina. La griglia si
       disegna li' dentro e non su tutto il foglio: cosi' testata, piede e fasce restano fuori e le
       caselle cadono dove stanno davvero i prodotti. */
    /* IST-622: I BOX DELL'IMPAGINATO DI UNA PAGINA, su cui si appoggia la griglia: tutte le voci nate
       su quella pagina, dovunque siano adesso - in pagina, in un'altra pagina, sospese, fuori
       volantino o eliminate. Le loro misure sono quelle del box vero e non cambiano mai.
       Prima si prendevano solo le nate qui ancora in pagina: mandando in sospeso le referenze di
       sotto, il riquadro si stringeva su quelle rimaste in alto e la griglia intera si schiacciava
       («la griglia da grande si e' rimpicciolita», la cliente). Una voce senza misure (box non
       trovato: arriva con 0, 0, 0, 0) non conta, sennò tirerebbe il riquadro nell'angolo in alto.
       La stessa regola e' negli scambi per il Plugin (ServizioTimone.Plugin.cs, originiPagina):
       se cambia qui, va cambiata anche la'. */
    function boxDellImpaginato(pianoDi, numero) {
        return ((pianoDi && pianoDi.voci) || []).filter(function (v) {
            return v.paginaOrigine === numero && Number(v.w) > 0 && Number(v.h) > 0;
        });
    }

    function riquadro(voci, pagina) {
        var x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
        (voci || []).forEach(function (v) {
            x1 = Math.min(x1, Number(v.x)); y1 = Math.min(y1, Number(v.y));
            x2 = Math.max(x2, Number(v.x) + Number(v.w)); y2 = Math.max(y2, Number(v.y) + Number(v.h));
        });
        /* PARACADUTE (TASK-6c41ad00): il riquadro non esce mai dalla pagina. Un box dell'export
           che sporge (volantino 125: pagina 16 un box da 36.61 largo 181.89 su 210, pagina 9 uno
           da -24.82) allargava tutta la griglia e la mandava fuori ricalco. Si ritaglia a 0 ...
           larghezza e 0 ... altezza della pagina. La stessa regola e' in
           ServizioTimone.RiquadroNellaPagina (Servizi/ServizioTimone.Plugin.cs): se cambia qui,
           va cambiata anche la'. */
        var pl = pagina ? Number(pagina.larghezza) : 0, ph = pagina ? Number(pagina.altezza) : 0;
        if (isFinite(x1) && pl > 0 && ph > 0) {
            x1 = Math.max(0, x1); y1 = Math.max(0, y1);
            x2 = Math.min(pl, x2); y2 = Math.min(ph, y2);
            if (x2 <= x1 || y2 <= y1) x1 = Infinity;   // tutto fuori pagina: si usa il ripiego sotto
            /* IST-622: LA GRIGLIA ARRIVA AI MARGINI. Comincia dove cominciano i box, cosi' la testata
               resta fuori, ma finisce sempre al margine destro e al margine basso della pagina, gli
               stessi del ripiego qui sotto (4% e 6%). Una pagina con i box solo in alto - le altre
               referenze in InDesign uscite dai limiti della pagina - schiacciava tutta la griglia in
               quel pezzetto (pagina 15 de «La dispensa», 22/12). Una pagina piena fino in fondo
               cambia di quel poco che manca al margine. */
            else {
                x2 = Math.max(x2, pl * 0.96);
                y2 = Math.max(y2, ph * 0.94);
            }
        }
        if (isFinite(x1)) return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };

        // Nessun prodotto nato su questa pagina (per esempio perche' sono stati spostati tutti
        // altrove e ne sono arrivati di nuovi): il riquadro non si puo' dedurre, quindi si prende
        // la pagina intera con un margine, che e' la cosa piu' onesta.
        if (!pagina) return null;
        var l = Number(pagina.larghezza), h = Number(pagina.altezza);
        if (!l || !h) return null;
        return { x: l * 0.04, y: h * 0.06, w: l * 0.92, h: h * 0.88 };
    }

    /* Le caselle vuote della griglia, disegnate sotto le referenze: si vede subito quanti posti
       ci sono e quali sono liberi. Si contano per righe, da sinistra a destra. */
    function cellaDi(r, pagina, posizione) {
        var col = pagina.colonne, rig = pagina.righe;
        if (!col || !rig || !r) return null;
        var i = posizione - 1;
        if (i < 0 || i >= col * rig) return null;
        var cw = r.w / col, ch = r.h / rig;
        return { x: r.x + (i % col) * cw, y: r.y + Math.floor(i / col) * ch, w: cw, h: ch };
    }

    /* Da j275 una referenza puo' occupare piu' di una casella: la sua posizione e' quella in
       alto a sinistra, colonne e righe dicono quanto e' grande. Qui si ricava il rettangolo che
       tiene tutte le caselle. Null se sfora: in quel caso non si disegna, perche' sarebbe una
       bugia. */
    function rettangoloDi(r, pagina, posizione, colonne, righe) {
        var col = pagina.colonne, rig = pagina.righe;
        if (!col || !rig || !r || !posizione) return null;
        colonne = Math.max(1, Number(colonne) || 1);
        righe = Math.max(1, Number(righe) || 1);
        var i = posizione - 1;
        if (i < 0 || i >= col * rig) return null;
        var c0 = i % col, r0 = Math.floor(i / col);
        if (c0 + colonne > col || r0 + righe > rig) return null;
        var cw = r.w / col, ch = r.h / rig;
        return { x: r.x + c0 * cw, y: r.y + r0 * ch, w: cw * colonne, h: ch * righe };
    }

    function disegnaGriglia(foglio, pagina, r) {
        var pw = Number(pagina.larghezza), ph = Number(pagina.altezza);
        for (var k = 1; k <= pagina.righe * pagina.colonne; k++) {
            var q = cellaDi(r, pagina, k);
            var d = document.createElement('div');
            d.className = 'tim_cella';
            d.dataset.k = k;
            d.style.left = (q.x / pw * 100) + '%';
            d.style.top = (q.y / ph * 100) + '%';
            d.style.width = (q.w / pw * 100) + '%';
            d.style.height = (q.h / ph * 100) + '%';
            /* j280: passando sopra una casella vuota compare il divieto. E' la strada piu' corta
               per bloccare un posto: e' proprio li' che si vuole che non vada niente. */
            d.innerHTML = '<span>' + k + '</span>' +
                (piano.puoScrivere === true
                    ? '<button type="button" class="blocca" data-pag="' + pagina.id + '" data-k="' + k +
                      '" title="Blocca questa casella: qui non andra' + '\' niente">' + ICO_DIVIETO + '</button>'
                    : '');
            foglio.appendChild(d);
        }
    }

    function disegna() {
        pulisci();
        // IST-617: i fogli delle pagine aggiunte seguono il piano (anche quando si chiude: niente piano)
        sistemaFogliAggiunti();
        disegnaPannelloPagine();
        if (!piano || !piano.esiste) return;

        var fogli = fogliVisibili();
        // IST-626: con le pagine affiancate la barra parla della pagina scelta, segnata col bordo
        var numBarra = numeroPaginaVisibile();

        fogli.forEach(function (foglio) {
            var numero = parseInt(foglio.dataset.numero, 10);
            foglio.classList.toggle('tim_barra', fogli.length > 1 && numero === numBarra);
            var pagina = (piano.pagine || []).filter(function (p) { return p.numero === numero; })[0];
            // IST-617: una pagina tolta non ha piu' niente da disegnare
            if (!pagina || pagina.attiva === false) return;

            /* Fuori, eliminate e sospese non stanno in pagina.
               E da j290 il piano tiene UNA VOCE PER REFERENZA, non per box: un gruppo di tre
               referenze sono tre voci, ma occupano UNA casella - quella del capogruppo, l'unico
               con la posizione. Qui si disegnano le caselle, quindi si prendono solo i
               capogruppo: gli altri gli stanno dietro e non hanno un posto loro.
               Senza questo filtro le tre referenze di un gruppo si disegnerebbero una sopra
               l'altra, tutte alla geometria dello stesso box. */
            var tutteInPagina = (piano.voci || []).filter(function (v) {
                return v.stato === 0 && v.idPagina === pagina.id;
            });
            var dentro = tutteInPagina.filter(function (v) { return !!v.posizione; });
            // la FORMA della pagina la danno solo i prodotti nati qui: quelli arrivati da
            // un'altra pagina hanno coordinate che su questo foglio non vogliono dire niente
            var nativi = dentro.filter(function (v) { return v.paginaOrigine === pagina.numero; });
            // se la pagina non ha ancora una griglia scelta, le si mette quella che ha gia'
            // nell'impaginato: cosi' il rettangolino evidenziato dice sempre la verita'
            grigliaDiPartenza(pagina, nativi, dentro.length);
            // se la griglia arriva da un salvataggio, e' lei il pavimento: allargando si puo'
            // salire, stringendo si torna fin qui
            if (!pagina.grigliaBase && pagina.griglia) pagina.grigliaBase = pagina.griglia;
            // IST-622: il riquadro dai box dell'impaginato della pagina, non dai nativi rimasti
            var r = riquadro(boxDellImpaginato(piano, pagina.numero), pagina);
            var conGriglia = pagina.righe > 0 && pagina.colonne > 0 && r;
            if (conGriglia) disegnaGriglia(foglio, pagina, r);
            // IST-623: i bordi spostati fra referenze affiancate (solo Coop)
            var bordiPagina = conGriglia ? spostamentiBordi(pagina, dentro) : {};
            dentro.forEach(function (v) {
                disegnaCasella(foglio, v, pagina,
                    conGriglia ? rettangoloConBordi(rettangoloDi(r, pagina, v.posizione, v.colonne, v.righe), r, pagina, bordiPagina[v.id]) : null);
            });
            if (conGriglia) disegnaManiglieBordo(foglio, pagina, dentro);
            // j280: sopra a tutto, le caselle bloccate. Si disegnano per ultime apposta: devono
            // vedersi, sono la cosa che dice «qui non mettere niente».
            if (conGriglia) blocchiDi(pagina.id).forEach(function (b) {
                disegnaBloccata(foglio, pagina, b, cellaDi(r, pagina, b.posizione));
            });
        });

        aggiornaBarra();
        disegnaPannelli();
    }

    /* La barra del menabo': numero di pagina, caselle, griglia, frecce. Parla di UNA pagina, quella
       che si guarda; con le pagine affiancate (IST-626) l'ultima su cui si e' premuto il mouse.
       Sta a parte da disegna() perche' scegliendo l'altra pagina della coppia si aggiorna solo lei:
       ridisegnare le caselle sotto il mouse premuto fermerebbe il trascinamento appena cominciato. */
    function aggiornaBarra() {
        if (!piano || !piano.esiste) return;
        var prima = paginaVista();
        if (prima && prima.attiva === false) prima = null;
        var tutteInPagina = prima ? (piano.voci || []).filter(function (v) {
            return v.stato === 0 && v.idPagina === prima.id;
        }) : [];
        var primoQuante = tutteInPagina.filter(function (v) { return !!v.posizione; }).length;   // le CASELLE occupate
        var primoReferenze = tutteInPagina.length;       // le REFERENZE, gruppi sciolti nel conto

        /* il numero di pagina adesso sta nel campo della barra, non piu' nel testo di stato.
           Non si tocca il campo mentre ci si sta scrivendo dentro. */
        var cn = document.getElementById('tim_npag');
        document.getElementById('tim_tot').textContent = quantePagine();
        if (cn && document.activeElement !== cn) cn.value = postoVisibile();

        // il divieto da trascinare si vede solo a chi puo' scrivere (j280)
        etDivieto.style.display = (piano.puoScrivere === true) ? '' : 'none';
        var quanteBloccate = prima ? blocchiDi(prima.id).length : 0;

        document.getElementById('tim_stato').textContent =
            /* j290: caselle e referenze non sono piu' la stessa cosa. Una pagina puo' avere 6
               caselle e 9 referenze, perche' un gruppo occupa una casella e dentro ne tiene tre.
               Quando i due numeri coincidono si scrive solo quello, sennò la barra direbbe due
               volte la stessa cifra. */
            primoQuante + (primoQuante === 1 ? ' casella' : ' caselle') +
            (primoReferenze !== primoQuante
                ? ' · ' + primoReferenze + (primoReferenze === 1 ? ' referenza' : ' referenze')
                : (primoQuante === 1 ? ' (1 referenza)' : '')) +
            (quanteBloccate ? ' · ' + quanteBloccate +
                (quanteBloccate === 1 ? ' casella bloccata' : ' caselle bloccate') : '') +
            /* j282: qui la griglia non si scrive piu'. Michele, 29/09: «leverei sicuramente la
               specifica del (2 colonne × 3 righe)». E il nome della griglia lo dice gia' il
               pulsante qui accanto, che ora sta appiccicato al numero di pagina: scriverlo due
               volte a un metro di distanza era solo roba in piu' da leggere. Le colonne e le
               righe restano nel «title» del pulsante, per chi le vuole. */
            (piano.finestraAperta ? ' · finestra Marketing aperta fino al ' + quando(piano.finestraFine) : '');

        // IST-617: le frecce vanno per posto nel volantino del piano (per gli altri, il numero).
        // IST-626: con le pagine affiancate vanno di coppia in coppia
        var cp = coppiaVista(paginaVista());
        document.getElementById('tim_prec').disabled = affiancate() && cp.length
            ? postoDi(cp[0]) <= 1 : postoVisibile() <= 1;
        document.getElementById('tim_succ').disabled = affiancate() && cp.length
            ? postoDi(cp[cp.length - 1]) >= quantePagine() : postoVisibile() >= quantePagine();

        aggiornaGriglia(prima, primoQuante);
    }

    function disegnaPannelli() {
        var voci = (piano && piano.voci) ? piano.voci : [];
        var puo = piano && piano.puoScrivere === true;

        /* Una riga di pannello: da che pagina viene, il codice, il prezzo promo e - se si puo'
           scrivere - il modo di rimetterla in pagina. Il codice da solo non basta a riconoscere
           una referenza tolta dal volantino (Michele, 28/09). */
        function riempi(pan, lista, vuoto) {
            /* j291: UNA RIGA PER GRUPPO, non per referenza. Un gruppo di tre referenze mandato
               fuori volantino sono tre voci nel piano, ma e' un gesto solo e deve restare una
               riga sola: sennò premi il cestino una volta e ti compaiono tre schede.
               Il numeretto sulla testa conta le righe, cioe' le cose che l'utente ha spostato. */
            lista = lista.filter(eIlCapo);
            pan.querySelector('.n').textContent = lista.length;
            var corpo = pan.querySelector('.corpo');
            if (!lista.length) { corpo.innerHTML = '<div class="vuoto">' + vuoto + '</div>'; return; }
            /* j300: OGNI RIGA CON LA SUA FOTO. Michele, 29/09, sulla referenza staccata: «non si
               deve vedere il ritaglio del volantino, ci deve essere la foto del singolo caricata a
               sistema o il no foto nel caso non ci sia». Qui prima non c'era nessuna immagine; la
               foto e' quella della referenza (la primaria del gruppo, se e' un gruppo), chiesta a
               Istanta come per le caselle. */
            corpo.innerHTML = lista.map(function (v) {
                var quanteG = quanteNelGruppo(v);
                var pr = primariaDi(v);
                if (v.idElemento && !schedePerBox[String(v.idElemento)]) {
                    chiediSchedaBox(v.idElemento, function () { ridisegnaFraPoco(); });
                }
                var via = (pr.f && (pr.f.guidFoto || '').trim())
                    ? miniaturaDi(pr.f.guidFoto, 120) : VIA_NOFOTO;
                return '<div class="voce' + (eCercata(v) ? ' cercata' : '') + '" data-voce="' + v.id + '">' +
                       '<div class="conFoto">' +
                       '<img class="mini" src="' + esc(via) + '" alt="" draggable="false">' +
                       '<div class="testo">' +
                       '<div class="da">da pagina ' + esc(v.paginaOrigine || '?') +
                       ((v.meccanica || '').trim() ? ' · ' + esc(v.meccanica) : '') +
                       (quanteG > 1 ? ' · gruppo di ' + quanteG : '') + '</div>' +
                       '<b>' + esc(codiceDi(v)) + '</b>' +
                       (v.prezzo ? ' <span class="prezzo">' + esc(v.prezzo) + '</span>' : '') +
                       '<br>' + esc(leggibile(v.etichetta).substring(0, 70)) +
                       '</div></div>' +
                       (puo ? '<button type="button" class="rimetti_qui" data-voce="' + v.id +
                              '">rimettila in pagina</button>' : '') +
                       '</div>';
            }).join('');
            /* IST-620: chi puo' scrivere trascina la riga su una casella della pagina, o su un altro
               pannello. In sola lettura la riga resta ferma. */
            if (puo) corpo.querySelectorAll('.voce').forEach(function (r) {
                r.draggable = true;
                r.classList.add('mobile');
            });
        }

        /* Le tre scritte di pannello vuoto le ha dettate Michele (29/09): «mi scrivi "Niente
           fuori volantino", mi ci devi scrivere "Nessun elemento in fuori volantino." e al posto
           di "Niente eliminato" mi scrivi "Nessun elemento eliminato"». Tutte e tre cominciano
           con «Nessun elemento»: in tre pannelli in fila, uno sotto l'altro, tre modi diversi di
           dire la stessa cosa si leggono come tre cose diverse. */
        riempi(panSospesi, voci.filter(function (v) { return v.stato === 3; }),
               'Nessun elemento in sospeso.');
        riempi(panFuori, voci.filter(function (v) { return v.stato === 1; }),
               'Nessun elemento in fuori volantino.');
        riempi(panEliminate, voci.filter(function (v) { return v.stato === 2; }),
               'Nessun elemento eliminato.');
    }

    /* ---------- la griglia della pagina (j254) ----------
       Le griglie sono sette e fisse (1x3 … 5x4): nel nome il primo numero sono le COLONNE e il
       secondo le RIGHE. Quindi la 2x3 e' 2 colonne e 3 righe, e la 1x3 e' una striscia verticale.
       Le caselle si contano per righe, da sinistra a destra, e il numero che si vede sulla
       referenza e' proprio la sua casella.

       QUESTO COMMENTO ERA SBAGLIATO, ed e' stato corretto il 02/10 (j326): diceva «il primo
       numero sono le RIGHE». Era rimasto dalla prima versione (j254): il verso e' stato girato il
       28/09 (j261), quando Michele l'ha visto a schermo - «nella 2x3 mi stai facendo 3 colonne e
       2 righe, io voglio 3 righe e 2 colonne» - ma il commento qui non e' stato aggiornato. Il
       codice invece era giusto: prende righe e colonne da griglieAmmesse, che le riceve dal
       server (Servizi/GriglieFormato.cs), dove il verso e' quello buono. Lo si corregge perche'
       un commento che dice il contrario del codice fa perdere mezz'ora a chi cerca un difetto
       nelle griglie - a me e' successo oggi. */
    var bGriglia = document.getElementById('tim_bgriglia');

    /* Indovina che griglia ha gia' la pagina, guardando dove stanno davvero i prodotti.
       Si contano le colonne e le righe raggruppando i box che si sovrappongono in orizzontale
       (stessa colonna) e in verticale (stessa riga): e' come le conterebbe un occhio umano.
       I20-1233: la stessa regola e' riscritta in ServizioTimone.GrigliaDiPartenza
       (Servizi/ServizioTimone.Plugin.cs), che riconosce la griglia di partenza per gli scambi del
       Report Correggo nel Plugin. Se la si cambia qui, va cambiata anche la'. */
    function indovinaGriglia(perForma, quante) {
        if (!perForma || !perForma.length) return null;
        var dentro = perForma;
        var amm = piano.griglieAmmesse || [];
        quante = quante || perForma.length;

        function quantiGruppi(inizio, fine) {
            var v = dentro.map(function (x) { return { a: Number(x[inizio]), b: Number(x[inizio]) + Number(x[fine]) }; })
                          .sort(function (p, q) { return p.a - q.a; });
            var gruppi = 0, limite = -Infinity;
            v.forEach(function (x) {
                // un po' di tolleranza: due box che si sfiorano appena sono nella stessa fila
                if (x.a >= limite - (x.b - x.a) * 0.35) { gruppi++; limite = x.b; }
                else if (x.b > limite) { limite = x.b; }
            });
            return gruppi;
        }

        var colonne = quantiGruppi('x', 'w');
        var righe = quantiGruppi('y', 'h');

        // 1) una griglia che combacia esattamente
        var g = amm.filter(function (x) { return x.colonne === colonne && x.righe === righe; })[0];
        // 2) altrimenti: stesse colonne, la piu' piccola che contiene tutti
        if (!g) g = amm.filter(function (x) { return x.colonne === colonne && x.posti >= quante; })[0];
        // 3) altrimenti: la piu' piccola che contiene tutti, e pazienza
        if (!g) g = amm.filter(function (x) { return x.posti >= quante; })[0];
        // e comunque non puo' essere piu' piccola di quante referenze ci sono davvero
        if (g && g.posti < quante) g = amm.filter(function (x) { return x.posti >= quante; })[0];
        return g || null;
    }

    /* Se la pagina non ha ancora una griglia, le si mette quella indovinata. Non conta come una
       modifica dell'utente: non ha scelto niente lui, si sta solo mostrando com'e' fatta la
       pagina. Al primo SALVA quella griglia diventa ufficiale, ed e' giusto cosi'.

       I20-1245, LA PAGINA VUOTA. Una pagina senza prodotti suoi non ha niente da cui indovinare la
       griglia, e senza griglia si disegnano solo le referenze nate li': una referenza mandata in
       una pagina vuota cambiava pagina ma non si vedeva, e sembrava che lo spostamento non fosse
       successo. Se nella pagina c'e' qualcosa da mettere («quante» > 0) e la griglia non si puo'
       indovinare, si prende la piu' piccola che basta: con una referenza la 1x3 (scelta
       dell'operatore, 19/11). E' la stessa regola della pagina piena, e da li' la griglia cresce
       da sola se ne arrivano altre. Una pagina vuota in cui non arriva niente resta senza. */
    function grigliaDiPartenza(pagina, nativi, quante) {
        if (pagina.griglia) return;
        var g = indovinaGriglia(nativi, quante);
        if (!g && quante > 0) g = piuPiccolaCheBasta(quante);
        if (!g) return;
        pagina.griglia = g.nome;
        pagina.righe = g.righe;
        pagina.colonne = g.colonne;
        pagina.capienza = g.posti;
        // questa e' la griglia "di base" della pagina: allargando una referenza si puo' salire,
        // ma stringendola si torna fin qui e non piu' in giu' (Michele, 28/09)
        pagina.grigliaBase = g.nome;
    }

    /* I20-1245: la piu' piccola griglia in cui ci stanno «quante» caselle. Le griglie ammesse
       arrivano dal server gia' in ordine, dalla piu' piccola (GriglieFormato.Tutte). */
    function piuPiccolaCheBasta(quante) {
        return (piano.griglieAmmesse || []).filter(function (x) { return x.posti >= quante; })[0] || null;
    }

    /* ---------- la finestrella della scelta ----------
       Michele (28/09): non i sette rettangolini in fila nella barra, ma una finestra che si apre.
       Nella barra resta un bottone solo, che dice quale griglia ha la pagina adesso. */
    function aggiornaGriglia(pagina, quante) {
        var si = !!(piano && pagina);
        bGriglia.style.display = si ? '' : 'none';
        if (!si) { chiudiScelta(); return; }

        bGriglia.textContent = pagina.griglia
            ? 'griglia ' + pagina.griglia + '  \u25BE'
            : 'scegli la griglia  \u25BE';
        bGriglia.title = pagina.griglia
            ? pagina.colonne + (pagina.colonne === 1 ? ' colonna' : ' colonne') + ' \u00D7 ' +
              pagina.righe + (pagina.righe === 1 ? ' riga' : ' righe') + ', ' + pagina.capienza + ' posti'
            : 'Scegli come dividere la pagina';
        bGriglia.dataset.pagina = pagina.id;
        bGriglia.dataset.quante = quante;

        // se la finestrella e' aperta si ridisegna, cosi' segue il cambio di pagina
        if (document.getElementById('tim_scelta')) apriScelta();
    }

    function chiudiScelta() {
        var q = document.getElementById('tim_scelta');
        if (q) q.remove();
        bGriglia.classList.remove('aperto');
    }

    function apriScelta() {
        chiudiScelta();
        var idPag = Number(bGriglia.dataset.pagina);
        var quante = Number(bGriglia.dataset.quante || 0);
        var pagina = (piano.pagine || []).filter(function (p) { return p.id === idPag; })[0];
        if (!pagina) return;
        var puo = piano.puoScrivere === true;

        var q = document.createElement('div');
        q.id = 'tim_scelta';
        var dentro = '<h4>Griglia della pagina ' + postoDi(pagina) + '</h4>' +
                     '<div class="quante">' + quante +
                     (quante === 1 ? ' referenza in pagina' : ' referenze in pagina') +
                     (puo ? '' : ' \u00B7 sola lettura') + '</div><div class="opzioni">';

        (piano.griglieAmmesse || []).forEach(function (g) {
            var celle = '';
            for (var k = 0; k < g.posti; k++) celle += '<i></i>';
            var spenta = !puo || g.posti < quante;
            dentro += '<button type="button" data-g="' + esc(g.nome) + '"' +
                      (g.nome === pagina.griglia ? ' class="scelta"' : '') +
                      (spenta ? ' disabled' : '') +
                      ' title="' + g.colonne + (g.colonne === 1 ? ' colonna' : ' colonne') + ' \u00D7 ' +
                      g.righe + (g.righe === 1 ? ' riga' : ' righe') +
                      (g.posti < quante ? ' \u2014 non bastano per le ' + quante + ' referenze' : '') + '">' +
                      '<span class="mini" style="grid-template-columns:repeat(' + g.colonne + ',1fr);' +
                      'grid-template-rows:repeat(' + g.righe + ',1fr)">' + celle + '</span>' +
                      '<span class="nome">' + esc(g.nome) + '</span>' +
                      '<span class="posti">' + g.posti + ' posti</span>' +
                      '</button>';
        });
        dentro += '</div><div class="fondo"><button type="button" id="tim_scelta_no">Chiudi</button></div>';
        q.innerHTML = dentro;
        document.body.appendChild(q);
        bGriglia.classList.add('aperto');

        document.getElementById('tim_scelta_no').addEventListener('click', chiudiScelta);
        q.querySelector('.opzioni').addEventListener('click', function (e) {
            var b = e.target.closest ? e.target.closest('button') : null;
            if (!b || b.disabled) return;
            scegliGriglia(idPag, b.dataset.g);
        });
    }

    bGriglia.addEventListener('click', function () {
        if (document.getElementById('tim_scelta')) chiudiScelta(); else apriScelta();
    });

    /* La griglia si cambia SOLO nella bozza: niente va al server finche' non si preme SALVA. */
    function scegliGriglia(idPag, nome) {
        var pagina = (piano.pagine || []).filter(function (p) { return p.id === idPag; })[0];
        if (!pagina || nome === pagina.griglia) { chiudiScelta(); return; }

        var g = (piano.griglieAmmesse || []).filter(function (x) { return x.nome === nome; })[0];
        var dentro = (piano.voci || []).filter(function (v) { return v.stato === 0 && v.idPagina === idPag; });
        if (!g) return;

        /* CASELLE E REFERENZE NON SONO LA STESSA COSA, e qui stava un bug che Michele ha chiamato
           «gigantesco» - a ragione.
           «dentro» sono tutte le referenze della pagina. Di queste, quelle di un gruppo che non
           tengono la casella hanno posizione null e NON OCCUPANO NIENTE: il gruppo sta tutto in
           una casella (j290). «caselle» sono quelle che una casella ce l'hanno davvero.
           Questo pezzo e' scritto prima che i gruppi esistessero, e trattava le due cose come una:
           contava dieci referenze dove le caselle occupate erano sei, e soprattutto rinumerava
           TUTTE le voci da 1 a N - quindi dava una casella anche alle referenze dei gruppi, che
           comparivano una seconda volta in pagina. Michele, 29/09: «ho provato a mettere una 4x3
           alla prima pagina che ha solo 6 referenze ed e' spuntato questo, come se si fossero
           sdoppiate le referenze». Erano proprio i quattro compagni di gruppo.
           REGOLA: per i POSTI si contano le caselle; per dire all'utente quante referenze ci sono
           si contano le referenze. */
        var caselle = dentro.filter(function (x) { return !!x.posizione; });

        // j280: le caselle bloccate occupano posto come le referenze
        var bl = blocchiDi(idPag);
        if (caselle.length + bl.length > g.posti) {
            var quanti = caselle.length + bl.length;
            var basta = (piano.griglieAmmesse || []).filter(function (x) { return x.posti >= quanti; })[0];
            chiudiScelta();
            messaggio('Non ci stanno',
                'In questa pagina ci sono ' + caselle.length +
                (caselle.length === 1 ? ' casella occupata' : ' caselle occupate') +
                (dentro.length !== caselle.length ? ' (' + dentro.length + ' referenze, perche\' i ' +
                 'gruppi stanno in una casella sola)' : '') +
                (bl.length ? ' e ' + bl.length + (bl.length === 1 ? ' casella bloccata' : ' caselle bloccate') : '') +
                ', e nella ' + nome + ' di posti ce ne sono ' + g.posti + '. ' +
                (basta ? 'La piu\' piccola che le contiene tutte e\' la ' + basta.nome + '.'
                       : 'Nessuna griglia e\' abbastanza grande: vanno prima tolte delle referenze.'));
            return;
        }

        var gVecchia = grigliaDi(pagina);

        if (qualcunoAllargato(dentro) || bl.length) {
            /* Con referenze allargate - o con caselle bloccate (j280) - non si puo' rinumerare
               alla cieca: si prova a sistemare la pagina nella griglia scelta, tenendo ognuno
               dov'e' se ci sta. I blocchi non si spostano mai: se non ci stanno, la griglia non
               va bene e non si fa niente. */
            var prova = provaSistemare(null, 1, 1, gVecchia || g, g, dentro, bl);
            if (!prova || prova.sospesi.length) {
                messaggio('Non ci stanno tutte',
                    'Nella ' + nome + ' quello che c\'e\' in questa pagina non ci sta come e\' ' +
                    'messo adesso. Restringi prima qualche referenza, libera una casella bloccata, ' +
                    'oppure scegli una griglia piu\' grande.');
                return;
            }
            dentro.concat(bl).forEach(function (x) {
                if (prova.posizioni[x.id] !== undefined) x.posizione = prova.posizioni[x.id];
            });
        } else {
            /* Le caselle tornano 1, 2, 3… senza buchi, tenendo l'ordine che hanno adesso.
               Si rinumerano SOLO quelle che una casella ce l'hanno: prima qui c'era «dentro», e
               le referenze dei gruppi - che hanno posizione null - finivano in coda e si
               prendevano una casella a testa. Era il bug delle referenze sdoppiate. */
            caselle.sort(function (a, b2) { return a.posizione - b2.posizione; })
                   .forEach(function (v, i2) { v.posizione = i2 + 1; });
        }

        pagina.griglia = g.nome;
        pagina.righe = g.righe;
        pagina.colonne = g.colonne;
        pagina.capienza = g.posti;
        // l'utente ha scelto: da qui in giu' non si scende da soli
        pagina.grigliaBase = g.nome;

        chiudiScelta();
        segnaModifica();
        disegna();
    }

    /* ---------- SPOSTARE LE REFERENZE DENTRO LA PAGINA (j268) ----------
       Si prende una referenza e la si trascina su un'altra casella. Le due regole le ha scelte
       Michele il 28/09:

       - su una casella GIA' OCCUPATA: la referenza si infila li' e le altre scalano, come quando
         si sposta una riga in un elenco. Chi sta in mezzo fra la partenza e l'arrivo si sposta di
         una casella nel verso opposto, e il buco lasciato dalla partenza viene riassorbito;
       - su una casella VUOTA: ci va e basta, e dov'era resta un buco. Se il Marketing vuole
         lasciare un posto libero apposta, deve poterlo fare.

       Per adesso si sposta solo DENTRO la stessa pagina: da una pagina all'altra e' il pezzo
       dopo, e finche' non c'e' un trascinamento su un'altra pagina viene semplicemente ignorato.

       Come sempre: si tocca solo la bozza, in banca dati non va niente finche' non si preme
       SALVA. */
    var trascinata = null;      // la voce che si sta spostando
    var evidenziato = null;     // l'ultima casella illuminata

    function vocePerId(id) {
        return (piano && piano.voci || []).filter(function (v) { return v.id === id; })[0] || null;
    }

    function spegniBersaglio() {
        if (evidenziato) { evidenziato.classList.remove('bersaglio'); evidenziato = null; }
    }

    /* Dove sta puntando il mouse: una casella occupata, una casella vuota, o niente di buono. */
    function bersaglioDi(e) {
        if (!aperto || !trascinata || !piano || piano.puoScrivere !== true) return null;

        /* j280: il divieto trascinato dalla barra. Va bene su qualunque casella di qualunque
           pagina - anche su una gia' occupata, li' la referenza scorre - ma non sui pannelli. */
        if (trascinata === DIVIETO) {
            var td = e.target && e.target.closest
                ? e.target.closest('.tim_casella, .tim_cella') : null;
            /* Se da e.target non si arriva a una casella - per esempio perche' sotto il cursore
               c'e' finito qualcos'altro - si guarda chi c'e' davvero in quel punto dello schermo.
               Il divieto si molla su una casella qualunque, quindi vale la pena insistere. */
            if (!td && document.elementsFromPoint) {
                var sotto = document.elementsFromPoint(e.clientX, e.clientY);
                for (var si = 0; si < sotto.length; si++) {
                    var el = sotto[si];
                    if (el.classList && (el.classList.contains('tim_casella')
                                         || el.classList.contains('tim_cella'))) { td = el; break; }
                    if (el.closest) {
                        var su = el.closest('.tim_casella, .tim_cella');
                        if (su) { td = su; break; }
                    }
                }
            }
            if (!td) return null;
            var fd = td.closest('.foglio');
            if (!fd) return null;
            var pd = (piano.pagine || []).filter(function (p) {
                return p.numero === parseInt(fd.dataset.numero, 10);
            })[0];
            if (!pd) return null;
            var kd;
            if (td.classList.contains('tim_casella')) {
                var vd = vocePerId(Number(td.dataset.voce));
                if (!vd || !vd.posizione) return null;
                kd = vd.posizione;
            } else {
                kd = Number(td.dataset.k);
            }
            if (!kd || bloccoIn(pd.id, kd)) return null;
            return { dove: td, tipo: 'divieto', pos: kd, pagina: pd };
        }

        // si puo' lasciare anche su uno dei tre pannelli: la referenza esce dalla pagina
        var pan = e.target && e.target.closest ? e.target.closest('.tim_pan') : null;
        if (pan) {
            var st = pan.id === 'tim_sospesi' ? 3 : pan.id === 'tim_fuori' ? 1 : pan.id === 'tim_eliminate' ? 2 : null;
            if (st === null || trascinata.stato === st) return null;
            return { dove: pan, tipo: 'pannello', stato: st };
        }

        /* IST-620: una referenza presa da un pannello torna in pagina, in QUALUNQUE pagina che si
           vede: non ha una pagina sua da cui partire. Va su una casella (vuota o piena); una
           pagina senza griglia non ha caselle, e li' il bersaglio e' il foglio intero. Mai su una
           casella bloccata, ne' su una pagina tolta. */
        if (trascinata.stato !== 0) {
            if (!e.target || !e.target.closest || e.target.closest('.tim_bloccata')) return null;
            var fp = e.target.closest('.foglio');
            if (!fp) return null;
            var pp = (piano.pagine || []).filter(function (p) {
                return p.numero === parseInt(fp.dataset.numero, 10);
            })[0];
            if (!pp || pp.attiva === false) return null;
            var tp = e.target.closest('.tim_casella, .tim_cella');
            if (tp && tp.classList.contains('tim_casella')) {
                var vp = vocePerId(Number(tp.dataset.voce));
                if (!vp || !vp.posizione) return null;
                return { dove: tp, tipo: 'dalPannello', pos: vp.posizione, piena: true, pagina: pp };
            }
            if (tp) {
                var kp = Number(tp.dataset.k);
                if (!kp || bloccoIn(pp.id, kp)) return null;
                return { dove: tp, tipo: 'dalPannello', pos: kp, piena: false, pagina: pp };
            }
            if (pp.griglia) return null;     // con la griglia si mira a una casella
            return { dove: fp, tipo: 'dalPannello', pos: 0, piena: false, pagina: pp };
        }

        var t = e.target && e.target.closest ? e.target.closest('.tim_casella, .tim_cella') : null;
        if (!t) return null;
        var foglio = t.closest('.foglio');
        if (!foglio) return null;

        var numero = parseInt(foglio.dataset.numero, 10);
        var pagina = (piano.pagine || []).filter(function (p) { return p.numero === numero; })[0];
        if (!pagina) return null;
        /* IST-626: con le pagine affiancate si puo' lasciare anche sull'altra pagina della coppia;
           altrimenti solo dentro la stessa pagina */
        var altra = pagina.id !== trascinata.idPagina;
        if (altra && (!affiancate() || pagina.attiva === false)) return null;

        if (t.classList.contains('tim_casella')) {
            var v = vocePerId(Number(t.dataset.voce));
            if (!v || v.id === trascinata.id || !v.posizione) return null;
            if (altra) return { dove: t, tipo: 'altraPagina', pos: v.posizione, piena: true, pagina: pagina };
            return { dove: t, tipo: 'piena', pos: v.posizione, pagina: pagina };
        }
        var k = Number(t.dataset.k);
        if (!k) return null;
        if (altra) {
            if (bloccoIn(pagina.id, k)) return null;
            return { dove: t, tipo: 'altraPagina', pos: k, piena: false, pagina: pagina };
        }
        return { dove: t, tipo: 'vuota', pos: k, pagina: pagina };
    }

    function sposta(v, b) {
        var partenza = v.posizione, arrivo = b.pos;
        if (!partenza || !arrivo || partenza === arrivo) return;

        var dentro = (piano.voci || []).filter(function (x) {
            return x.stato === 0 && x.idPagina === b.pagina.id;
        });

        /* ATTENZIONE AI RETTANGOLI (j275). Far scalare tutti di una casella funziona finche'
           ognuno ne occupa una: un rettangolo largo, spostato di uno, finirebbe a cavallo di due
           righe. Quindi se in pagina c'e' qualcosa di allargato non si fa scalare niente:
           - sulla casella VUOTA la referenza ci va lo stesso, se il suo rettangolo ci sta;
           - sulla casella PIENA le due si scambiano di posto, ma solo se sono della stessa
             misura; altrimenti si dice perche' non si puo' e non si tocca niente. */
        var g = grigliaDi(b.pagina);
        var allargati = qualcunoAllargato(dentro);

        if (allargati) {
            var altro = dentro.filter(function (x) { return x.id !== v.id && x.posizione === arrivo; })[0];
            if (b.tipo === 'piena' && altro) {
                var stessa = (altro.colonne || 1) === (v.colonne || 1) && (altro.righe || 1) === (v.righe || 1);
                if (!stessa) {
                    messaggio('Di misura diversa',
                        'In questa pagina ci sono referenze allargate, e «' + codiceDi(v) +
                        '» e «' + (altro.codice || '') + '» non occupano lo stesso numero di caselle: ' +
                        'scambiandole una delle due finirebbe fuori posto. Riportale prima alla stessa ' +
                        'misura, oppure spostale su caselle libere.');
                    return;
                }
                altro.posizione = partenza;
                v.posizione = arrivo;
            } else {
                // casella libera: ci va solo se tutto il suo rettangolo ci sta ed e' libero
                if (!ciStaLibero(g, conBlocchi(dentro, b.pagina.id), v.id, arrivo, v.colonne || 1, v.righe || 1)) {
                    messaggio('Non ci sta',
                        '«' + codiceDi(v) + '» occupa ' + (v.colonne || 1) + ' per ' + (v.righe || 1) +
                        ' caselle e da li\' non ci sta. Va messa dove c\'e\' spazio, o prima ristretta.');
                    return;
                }
                v.posizione = arrivo;
            }
        } else {
            if (b.tipo === 'piena') {
                /* Le altre scalano di una casella nel verso opposto. Da j280 lo scalamento non
                   puo' piu' essere un semplice +1 o -1: in mezzo ci puo' essere una casella
                   BLOCCATA, e scavalcandola due referenze finirebbero sopra il divieto. Allora si
                   prendono le caselle BUONE fra partenza e arrivo, in ordine, si guarda chi le
                   occupa, si toglie la referenza che si muove e la si rimette dove e' stata
                   lasciata: le altre scorrono da sole. Senza caselle bloccate il risultato e'
                   esattamente quello di prima. */
                var da = Math.min(partenza, arrivo), a = Math.max(partenza, arrivo);
                var buone = [];
                for (var k = da; k <= a; k++) if (!bloccoIn(b.pagina.id, k)) buone.push(k);
                var occ = buone.map(function (k2) {
                    return dentro.filter(function (x) { return x.posizione === k2; })[0] || null;
                });
                var iPart = buone.indexOf(partenza), iArr = buone.indexOf(arrivo);
                if (iPart >= 0 && iArr >= 0) {
                    occ.splice(iPart, 1);
                    occ.splice(iArr, 0, v);
                    occ.forEach(function (x, i2) { if (x) x.posizione = buone[i2]; });
                    segnaModifica();
                    disegna();
                    return;
                }
            }
            // sulla casella vuota non scala nessuno: dov'era resta un buco
            v.posizione = arrivo;
        }

        segnaModifica();
        disegna();
    }

    /* il divieto che si trascina dalla barra: non e' una voce, e' un segnaposto. Si riconosce da
       qui in poi perche' trascinata === DIVIETO (j280). */
    var DIVIETO = { divieto: true };

    document.addEventListener('dragstart', function (e) {
        // IST-623: mentre si trascina un bordo la casella resta dov'e'
        if (bordoInCorso) { e.preventDefault(); return; }
        var dv = e.target && e.target.closest ? e.target.closest('#tim_divieto') : null;
        if (dv) {
            if (!aperto || !piano || piano.puoScrivere !== true) return;
            trascinata = DIVIETO;
            dv.classList.add('sipiglia');
            try {
                /* 'move' e non 'copy' (difetto di j280, sistemato in j284): il dragover dice
                   dropEffect = 'move', e se qui si dichiara 'copy' il browser considera la
                   combinazione non ammessa e il rilascio non arriva mai. Sul box funzionava per
                   caso, perche' li' l'effetto era 'move' da entrambe le parti. */
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', 'divieto');
            } catch (x) { }
            return;
        }

        // IST-620: la riga di un pannello (in sospeso, fuori volantino, eliminate)
        var rp = e.target && e.target.closest ? e.target.closest('.tim_pan .voce.mobile') : null;
        if (rp) {
            if (!aperto || !piano || piano.puoScrivere !== true) return;
            var vr = vocePerId(Number(rp.dataset.voce));
            if (!vr) return;
            trascinata = vr;
            rp.classList.add('sipiglia');
            try {
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', String(vr.id));
            } catch (x) { }
            return;
        }

        var c = e.target && e.target.closest ? e.target.closest('.tim_casella') : null;
        if (!aperto || !c || !c.classList.contains('mobile')) return;
        var v = vocePerId(Number(c.dataset.voce));
        if (!v) return;
        trascinata = v;
        c.classList.add('sipiglia');
        try {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', String(v.id));
        } catch (x) { /* qualche browser e' schizzinoso, ma il trascinamento parte lo stesso */ }
    });

    document.addEventListener('dragend', function () {
        trascinata = null;
        spegniBersaglio();
        document.querySelectorAll('.tim_casella.sipiglia, #tim_divieto.sipiglia, .tim_pan .voce.sipiglia').forEach(function (c) {
            c.classList.remove('sipiglia');
        });
    });

    document.addEventListener('dragover', function (e) {
        var b = bersaglioDi(e);
        if (!b) { spegniBersaglio(); return; }
        e.preventDefault();
        try { e.dataTransfer.dropEffect = 'move'; } catch (x) { }
        if (evidenziato !== b.dove) {
            spegniBersaglio();
            evidenziato = b.dove;
            evidenziato.classList.add('bersaglio');
        }
    });

    document.addEventListener('drop', function (e) {
        var b = bersaglioDi(e);
        if (!b) return;
        e.preventDefault();
        var v = trascinata;
        spegniBersaglio();
        trascinata = null;
        if (!v) return;
        if (b.tipo === 'divieto') { bloccaCasella(b.pagina, b.pos); return; }
        if (b.tipo === 'dalPannello') { rimettiDaPannello(v, b); return; }
        if (b.tipo === 'altraPagina') { spostaSullAltraPagina(v, b); return; }
        if (b.tipo === 'pannello') mandaA(v, b.stato); else sposta(v, b);
    });

    /* ---------- SPOSTARE DAL NUMERINO E DA UNA PAGINA ALL'ALTRA (j269) ----------
       Michele, 28/09: oltre al trascinamento, il numerino in alto a sinistra della casella
       diventa un menu a tendina con tutte le posizioni, e accanto c'e' un bottone «sposta a
       pagina». Scegliendo un'altra pagina la referenza ci arriva in POSIZIONE 1 e tutti gli
       altri box di quella pagina scalano; se la griglia e' gia' piena, si passa da soli alla
       griglia piu' grande.

       Come si fa scalare senza fare disastri: si cerca il PRIMO BUCO della pagina di arrivo e si
       spostano di uno solo le referenze che stanno prima di quel buco. Cosi' la casella 1 si
       libera, nessuno finisce fuori dalla griglia, e i buchi che il Marketing aveva lasciato piu'
       in la' restano dove sono. Se buchi non ce ne sono, la pagina e' piena: allora si prende la
       griglia piu' piccola che basti, e il primo buco diventa la prima casella nuova.

       Anche qui si tocca solo la bozza: in banca dati ci va solo premendo SALVA. */

    /* NEGLI APPUNTI (j294). Due strade, e la seconda serve davvero.
       navigator.clipboard esiste solo in «contesto sicuro»: https, oppure localhost. Correggo4 in
       casa gira dietro https e va; ma se un giorno lo si apre per prova su http con l'indirizzo
       della macchina, quella riga non c'e' e il pulsantino non farebbe niente, in silenzio.
       Percio' la seconda strada: una casella di testo nascosta, si seleziona, document.execCommand
       copia. E' vecchia e sconsigliata, ma e' l'unica che funziona anche su http, quindi resta.
       Torna true o false: chi chiama fa vedere l'esito, non si da' mai per scontato. */
    function negliAppunti(testo) {
        try {
            if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
                navigator.clipboard.writeText(testo);
                return true;
            }
        } catch (e) { /* si passa alla seconda strada */ }
        try {
            var ta = document.createElement('textarea');
            ta.value = testo;
            ta.setAttribute('readonly', '');
            // fuori dallo schermo, ma NON display:none: una casella nascosta non si puo' selezionare
            ta.style.cssText = 'position:fixed;top:-100px;left:-100px;opacity:0;';
            document.body.appendChild(ta);
            ta.select();
            ta.setSelectionRange(0, testo.length);
            var fatto = document.execCommand('copy');
            ta.remove();
            return !!fatto;
        } catch (e2) { return false; }
    }

    function avviso(testo) {
        var vecchio = document.getElementById('tim_avviso');
        if (vecchio) vecchio.remove();
        var a = document.createElement('div');
        a.id = 'tim_avviso';
        a.textContent = testo;
        document.body.appendChild(a);
        setTimeout(function () { if (a.parentNode) a.remove(); }, 4500);
    }

    function grigliaDi(pagina) {
        return grigliaPerNome(pagina.griglia);
    }

    /* IST-673: una griglia per nome fra TUTTE quelle a sistema (piano.griglieTutte), non solo fra
       quelle dell'area del volantino: una pagina salvata prima con una griglia che la sua area oggi
       non offre deve continuare a disegnarsi. Per SCEGLIERE una griglia (finestra della scelta,
       pagina piena, allargamenti) si usa sempre piano.griglieAmmesse. */
    function grigliaPerNome(nome) {
        if (!nome) return null;
        return (piano.griglieTutte || piano.griglieAmmesse || []).filter(function (g) { return g.nome === nome; })[0] || null;
    }

    /* ---------- I GRUPPI, NEL BROWSER (j291) ----------
       Da j290 il piano tiene una voce per REFERENZA: un box che sul volantino ne contiene tre
       sono tre voci con lo stesso idGruppo, e la casella la tiene una sola - il capogruppo.

       Due cose, scoperte appena Michele ha guardato lo schermo.

       LA PRIMA, sua: «non mi garba che sia scomparso il codice gruppo dalle referenze». Aveva
       ragione: prima sull'etichetta del box c'era scritto «96807-1,96807-2,96807-3» e si capiva a
       colpo d'occhio che li' dentro ce n'erano tre. Dopo j290 la voce disegnata e' il capogruppo e
       sull'etichetta restava «96807-1»: sembrava una referenza sola. Il codice gruppo si rimette,
       ricostruito dalle voci del gruppo.

       LA SECONDA, mia, ed era peggio: il timone spostava SOLO il capogruppo. Mandando un gruppo su
       un'altra pagina, o nel cestino, i compagni restavano indietro - e al salvataggio il server
       rifiutava tutto («gruppo_pagine_diverse», «gruppo_senza_capo»). Il rifiuto era giusto, il
       gesto no: un gruppo e' un corpo solo e deve viaggiare tutto insieme. Adesso lo fa.

       IL CAPOGRUPPO e' la voce col numero piu' piccolo: e' stabile, e' quella che nello spezzare
       i codici ha preso il primo, e non dipende dalla casella - cosi' si riconosce anche quando il
       gruppo e' fuori pagina, dove nessuno ha piu' una casella. */
    function gruppoDi(v) {
        if (!v || v.idGruppo === null || v.idGruppo === undefined) return v ? [v] : [];
        return (piano.voci || []).filter(function (x) { return x.idGruppo === v.idGruppo; })
            .sort(function (a, b) { return a.id - b.id; });
    }

    function eIlCapo(v) {
        if (!v || v.idGruppo === null || v.idGruppo === undefined) return true;
        var g = gruppoDi(v);
        return g.length === 0 || g[0].id === v.id;
    }

    /* il codice da mostrare: per un gruppo sono i codici di tutte le sue referenze, come era
       scritto nel box del volantino */
    /* CHI TIENE LA CASELLA non e' sempre il «capogruppo» di eIlCapo, che e' soltanto quello col
       numero piu' basso. Finche' i gruppi nascevano da Istanta i due coincidevano: il primo codice
       si prendeva la casella. Ma da j295 si puo' staccare proprio quella che tiene la casella e
       passarla a un'altra, e da quel momento i due ruoli stanno su referenze diverse.
       Difetto mio, trovato in j296 guardando il codice: l'elenco del gruppo evidenziava la riga
       sbagliata e non scriveva piu' «casella N» da nessuna parte, e lo stacca non riconosceva piu'
       di stare staccando quella con la casella - quindi non la passava a nessuno e al salvataggio
       il server rifiutava (gruppo_senza_capo), giustamente.
       REGOLA: per tutto quello che riguarda la CASELLA conta tieneLaCasella; eIlCapo serve solo a
       scegliere UNA riga per gruppo nei pannelli laterali, dove nessuno ha una casella. */
    function tieneLaCasella(x) { return !!(x && x.posizione); }

    /* Chi rappresenta il gruppo: chi tiene la casella se c'e', sennò il primo per numero. */
    function capoDi(v) {
        var g = gruppoDi(v);
        return g.filter(tieneLaCasella)[0] || g[0] || v;
    }

    function codiceDi(v) {
        if (!v) return '';
        var g = gruppoDi(v);
        if (g.length < 2) return v.codice || '';
        return g.map(function (x) { return x.codice; }).join(',');
    }

    function quanteNelGruppo(v) {
        return gruppoDi(v).length;
    }

    /* I20-1186: un GRUPPO DEL TIMONE mette in una casella referenze che sull'impaginato stanno in
       box diversi. E' lo stesso conto del server (ServizioTimone.ModificaGruppo.cs): referenze in
       pagina, almeno due box. Un gruppo nato da Istanta (piu' codici nello stesso box) non lo e':
       quello la scheda dell'Edit avanzato lo conosce gia'. */
    function boxDelGruppo(v) {
        if (!v || v.stato !== 0) return [];
        var visti = {}, boxes = [];
        // per primo il box di chi tiene la casella: nella scheda la sua foto e' proposta come P
        var capo = capoDi(v);
        [capo].concat(gruppoDi(v).filter(function (x) { return x !== capo; })).forEach(function (x) {
            if (x.stato !== 0 || !x.idElemento || visti[x.idElemento]) return;
            visti[x.idElemento] = true;
            boxes.push(x.idElemento);
        });
        return boxes;
    }
    function eGruppoDelTimone(v) { return boxDelGruppo(v).length >= 2; }

    /* La correzione del gruppo sta su chi tiene la casella. Se il capo e' cambiato (stacca, unisci)
       vale quella del capo, poi quella della voce piu' vecchia: la stessa regola del server. */
    function modificaDelGruppo(v) {
        var capo = capoDi(v);
        if (capo && capo.modificaGruppo) return capo.modificaGruppo;
        var altra = gruppoDi(v).filter(function (x) { return !!x.modificaGruppo; })[0];
        return altra ? altra.modificaGruppo : null;
    }
    function scriviModificaDelGruppo(v, modifica) {
        var capo = capoDi(v);
        gruppoDi(v).forEach(function (x) { x.modificaGruppo = x === capo ? modifica : null; });
    }

    /* Il gruppo segue il capo: stessa pagina, stesso stato. La casella la tiene solo il capo,
       quindi i compagni restano senza - ed e' l'invariante che il server pretende. */
    function seguiIlCapo(v) {
        if (!v || v.idGruppo === null || v.idGruppo === undefined) return;
        gruppoDi(v).forEach(function (x) {
            if (x.id === v.id) return;
            x.idPagina = v.idPagina;
            x.stato = v.stato;
            x.posizione = null;
            x.colonne = 1;
            x.righe = 1;
        });
    }

    /* ---------- LE CASELLE BLOCCATE (j280) ----------
       Una casella bloccata e' un posto dove non deve andare nessuna referenza, perche' li' ci
       andra' un elemento grafico. Nel browser le si tratta come se fossero referenze di una
       casella sola: cosi' tutti i conti gia' scritti - il primo buco, se un rettangolo ci sta,
       quanto serve di griglia - funzionano senza toccarli, basta passargli la lista allungata.
       L'id e' una stringa («b3») proprio per non confondersi mai con l'id di una voce, che e' un
       numero: cosi' un filtro per id non puo' prendere un blocco per una referenza.
       Il blocco prende UNA casella sola, per decisione di Michele (28/09). */
    var contaBlocchi = 0;

    function sistemaBlocchi() {
        if (!piano) return;
        if (!piano.blocchi) piano.blocchi = [];
        contaBlocchi = 0;
        piano.blocchi.forEach(function (b) {
            b.id = 'b' + (++contaBlocchi);
            b.colonne = 1;
            b.righe = 1;
            b.bloccata = true;
        });
    }

    function blocchiDi(idPagina) {
        return (piano && piano.blocchi ? piano.blocchi : []).filter(function (b) {
            return b.idPagina === idPagina && b.posizione;
        });
    }

    /* la lista delle voci in pagina piu' le caselle bloccate: e' quella che vuole ogni conto
       sull'occupazione delle caselle */
    function conBlocchi(dentro, idPagina) {
        return dentro.concat(blocchiDi(idPagina));
    }

    function bloccoIn(idPagina, posizione) {
        return blocchiDi(idPagina).filter(function (b) { return b.posizione === posizione; })[0] || null;
    }

    /* Infila qualcosa nella casella «casella» facendo SCORRERE chi c'e' gia': chi sta li' va
       nella prima casella buona dopo, e se anche quella e' occupata la catena continua. Le
       caselle bloccate si saltano. Michele (28/09), sul divieto messo dove c'e' gia' una
       referenza: «scorre di una posizione».
       Torna false se non c'e' dove farli scorrere: allora non si tocca niente. */
    function infilaIn(dentro, bl, g, casella) {
        if (!g || !g.posti || !casella) return false;
        var bloccate = {};
        bl.forEach(function (b) { if (b.posizione) bloccate[b.posizione] = true; });
        var chi = {};
        dentro.forEach(function (x) { if (x.posizione) chi[x.posizione] = x; });

        var celle = [];
        var k = casella;
        while (true) {
            celle.push(k);
            if (!chi[k]) break;              // qui e' libero: la catena finisce
            var s = k + 1;
            while (s <= g.posti && bloccate[s]) s++;
            if (s > g.posti) return false;   // non c'e' piu' posto dopo
            k = s;
        }
        // si risale la catena all'indietro, sennò ci si sovrascriverebbe addosso
        for (var i = celle.length - 2; i >= 0; i--) chi[celle[i]].posizione = celle[i + 1];
        return true;
    }

    /* La prima casella libera. Da j275 una referenza puo' occuparne piu' d'una, quindi non basta
       segnare la sua posizione: si segnano tutte le caselle del suo rettangolo. */
    function celleOccupate(dentro, g) {
        var prese = {};
        if (!g || !g.colonne) return prese;
        dentro.forEach(function (x) {
            if (!x.posizione) return;
            var i = x.posizione - 1, c0 = i % g.colonne, r0 = Math.floor(i / g.colonne);
            var cc = Math.max(1, x.colonne || 1), rr = Math.max(1, x.righe || 1);
            for (var r = r0; r < r0 + rr; r++)
                for (var c = c0; c < c0 + cc; c++) prese[r * g.colonne + c + 1] = true;
        });
        return prese;
    }

    /* ---------- QUANTI POSTI SERVONO DAVVERO IN UNA PAGINA (j326) ----------
       Michele, 02/10: «hai un problema con le griglie.. non vengono riadattate secondo il numero
       di prodotti in pagina. ho lasciato 6 elementi in pagina e poi ho messo un blocco e in
       automatico mi ha messo una 5x4 a caso».

       LA REGOLA, che e' una sola: si contano le CASELLE OCCUPATE, non le referenze. Un GRUPPO sta
       in una casella sola - il capogruppo tiene la posizione, i compagni hanno posizione null e
       non occupano niente (j290). Una referenza ALLARGATA invece occupa colonne x righe caselle
       (j275). Le caselle bloccate occupano una casella ciascuna (j279).

       PERCHE' QUESTA FUNZIONE ESISTE. La stessa regola serviva in TRE punti - quando si sposta
       una referenza su un'altra pagina, quando si blocca una casella, quando si allarga una
       referenza - ed era scritta tre volte. Il 29/09 (j305) l'errore e' stato corretto in UNO dei
       tre, e gli altri due hanno continuato a contare le referenze: sulla pagina 4 di Michele,
       che ha 6 caselle occupate e 16 referenze perche' dieci sono compagni di gruppo, bloccare
       una casella chiedeva una griglia da 17 posti invece che da 7, e la piu' piccola con 17
       posti e' proprio la 5x4. E' lo stesso difetto che Michele aveva gia' visto il 29/09 - «come
       se si fossero sdoppiate le referenze» - tornato da un'altra porta.
       Da qui in avanti il conto si fa QUI e in nessun altro posto: correggerlo una volta vuol
       dire correggerlo per tutti e tre.

       I due parametri in coda:
         piu  = quante caselle in piu' bisogna far stare (1 quando sta arrivando un blocco o una
                referenza nuova);
         sost = { id, colonne, righe } quando una referenza va contata con una misura diversa da
                quella che ha adesso, cioe' mentre la si sta allargando o restringendo. Quella
                referenza si conta SEMPRE, anche se per qualche motivo non avesse una posizione:
                e' lei il motivo del conto. */
    function postiCheServono(dentro, bl, piu, sost) {
        var area = (bl ? bl.length : 0) + (piu || 0);
        (dentro || []).forEach(function (x) {
            var e = !!(sost && x.id === sost.id);
            // compagno di gruppo: il gruppo sta in una casella sola, lui non ne occupa nessuna
            if (!x.posizione && !e) return;
            area += e ? Math.max(1, sost.colonne || 1) * Math.max(1, sost.righe || 1)
                      : Math.max(1, x.colonne || 1) * Math.max(1, x.righe || 1);
        });
        return area;
    }

    /* ---------- LA GRIGLIA TORNA GIU' DA SOLA (j327) ----------
       Michele, 02/10: «se io ho 6 referenze impaginate in una griglia 2x3 e aggiungo il blocco su
       una casella giustamente lui mi mette una 2x4, ma se io tolgo il blocco allora la griglia
       deve tornare una 2x3».

       Fino a j326 la griglia sapeva solo CRESCERE: si allargava quando serviva e poi restava
       grande per sempre, con le caselle vuote in mezzo. Da qui scende anche, e scende da sola nei
       quattro momenti in cui una pagina si svuota: si libera una casella bloccata, una referenza
       va in uno dei tre pannelli (fuori volantino, eliminata, in sospeso), una referenza se ne va
       su un'altra pagina, delle referenze si raggruppano (anche raggruppare libera caselle,
       perche' un gruppo sta in una casella sola).

       DUE PALETTI, e sono entrambi scelte di Michele:

       1. NON SI SCENDE SOTTO «grigliaBase», cioe' la griglia che l'utente ha scelto a mano o
          quella che la pagina aveva all'apertura del timone. Michele, scegliendo fra tre strade
          il 02/10: «sì, ma non sotto quella che ho scelto io». Serve a questo: se uno mette
          apposta una 3x4 su una pagina con sei referenze per tenersi lo spazio libero, bloccare e
          sbloccare una casella non gli deve portare via quello spazio.
          ⚠ UN LIMITE DA SAPERE: grigliaBase vive solo nel browser. Dopo un SALVA e una riapertura
          del timone, la griglia salvata diventa la nuova grigliaBase - quindi se si salva stando
          in 2x4 e il giorno dopo si toglie il blocco, la pagina resta 2x4. Per farla tornare 2x3
          anche in quel caso servirebbe una colonna nuova in banca dati (volantini_timone_pagine.
          griglia_base): non e' stata fatta, e quando servira' si parte da qui.

       2. NESSUNA REFERENZA SI MUOVE. Si scende solo in una griglia che ha abbastanza colonne e
          abbastanza righe per lasciare tutti esattamente dove sono. Se per scendere bisognerebbe
          rimescolare la pagina, NON si scende: meglio una casella vuota in piu' che le referenze
          che ballano sotto gli occhi di chi guarda.
          Conseguenza, scritta perche' si veda: da una 3x4 con sei referenze nelle caselle 1-6 si
          torna alla 3x3 e non alla 2x3, perche' la terza colonna serve a tenerle ferme. Dalla 2x4
          alla 2x3 invece si scende sempre: le colonne sono le stesse, le posizioni non cambiano
          nemmeno di numero.

       Restituisce il nome del cambio ('2x4 a 2x3') per l'avviso, o null se non c'e' niente da
       fare. Non segna la modifica e non ridisegna: lo fa chi la chiama, che sta gia' facendo
       entrambe le cose. */
    /* ---------- SI CHIUDE IL BUCO (j327) ----------
       L'operazione INVERSA di infilaIn. Quando si mette qualcosa in una casella occupata, chi
       c'era «scorre» avanti e gli altri scalano dietro di lui (scelta di Michele, 28/09). Quindi
       quando si TOGLIE qualcosa, chi sta subito dopo deve scalare indietro: sennò resta un buco e
       le referenze restano piu' in basso di dove dovrebbero, e la griglia non puo' tornare giu'.

       E' proprio questo che mancava: nella prima prova di j327, togliendo il blocco da una 2x4 le
       sei referenze restavano nelle caselle 2-7 - cioe' su quattro righe - e nessuna griglia da
       tre righe le poteva contenere. La griglia restava 2x4 e Michele avrebbe rivisto lo stesso
       difetto da un'altra parte.

       LA REGOLA: si chiude un buco solo se SUBITO DOPO c'e' qualcuno. Se dopo il buco la fila e'
       vuota, non si tocca niente - non si va a ripescare roba da altre righe.
       Le caselle BLOCCATE non si muovono mai: il divieto sta dove l'ha messo l'utente, e chi
       scala indietro lo salta. E' anche il modo di tenersi un posto libero: se si vuole una
       casella vuota, si blocca. Una casella semplicemente vuota, nel timone, non e' uno spazio
       riservato - e' solo una casella vuota.
       Una referenza ALLARGATA non si fa scalare: spostata di una casella andrebbe a cavallo di due
       righe. Se il primo dopo il buco e' allargato, si lascia tutto com'e' (e' la stessa cautela
       che infilaIn ha dall'altro verso).

       Torna quante referenze sono scalate. */
    function chiudiIBuchi(pagina) {
        if (!piano || !pagina) return 0;
        var g = grigliaDi(pagina);
        if (!g || !g.posti) return 0;
        var dentro = vociInPagina(pagina.id);
        var bloccate = {};
        blocchiDi(pagina.id).forEach(function (b) { if (b.posizione) bloccate[b.posizione] = true; });

        var mossi = 0, ancora = true;
        while (ancora) {
            ancora = false;
            /* j328: «prese» sono TUTTE le caselle occupate, comprese quelle COPERTE da una
               referenza allargata - non solo quelle dove una referenza e' ancorata. Nella prima
               versione (j327) si guardava solo l'ancora: su una pagina con un box allargato, la
               casella che il box copre sembrava un buco e ci si infilava dentro la referenza
               successiva, una sopra l'altra. Si vedeva solo allargando, ed e' il motivo per cui
               questa riga c'e'. */
            var prese = celleOccupate(dentro, g);
            var chi = {};
            dentro.forEach(function (x) { if (x.posizione) chi[x.posizione] = x; });
            for (var k = 1; k <= g.posti; k++) {
                if (bloccate[k] || prese[k]) continue;      // qui non c'e' nessun buco
                var s = k + 1;
                while (s <= g.posti && bloccate[s]) s++;    // il divieto si salta, non si sposta
                if (s > g.posti || !prese[s]) break;        // dopo il buco non c'e' nessuno: finito
                var x = chi[s];
                // c'e' qualcosa, ma non e' l'ancora di nessuno: e' il corpo di una referenza
                // allargata, e il corpo non si stacca dalla sua testa
                if (!x) break;
                if (Math.max(1, x.colonne || 1) > 1 || Math.max(1, x.righe || 1) > 1) break;
                x.posizione = k;
                mossi++; ancora = true;
                break;
            }
        }
        return mossi;
    }

    function riadattaGiu(pagina) {
        if (!piano || !pagina) return null;
        var g = grigliaDi(pagina);
        if (!g) return null;

        var dentro = vociInPagina(pagina.id);
        var bl = blocchiDi(pagina.id);
        var area = postiCheServono(dentro, bl, 0);

        // quanta griglia serve per lasciare tutti dove sono: si guardano le posizioni vere, non
        // la griglia di adesso, sennò da quella non si scenderebbe mai
        var serveCol = 1, serveRig = 1;
        dentro.concat(bl).forEach(function (x) {
            if (!x.posizione) return;
            var q = x.posizione - 1;
            serveCol = Math.max(serveCol, (q % g.colonne) + Math.max(1, x.colonne || 1));
            serveRig = Math.max(serveRig, Math.floor(q / g.colonne) + Math.max(1, x.righe || 1));
        });

        // IST-673: la griglia di base si cerca fra tutte, potrebbe essere fuori dall'elenco dell'area
        var base = grigliaPerNome(pagina.grigliaBase);
        var pavimento = base ? base.posti : 0;

        var nuova = (piano.griglieAmmesse || []).filter(function (x) {
            return x.colonne >= serveCol && x.righe >= serveRig
                && x.posti >= area && x.posti >= pavimento;
        })[0];
        // da qui si scende e non si sale: salire e' il mestiere degli altri tre punti, che sanno
        // anche far scorrere le referenze e mandare in sospeso chi non ci sta
        if (!nuova || nuova.posti >= g.posti) return null;

        rifaiPosizioni(dentro.concat(bl), g, nuova);
        pagina.griglia = nuova.nome;
        pagina.righe = nuova.righe;
        pagina.colonne = nuova.colonne;
        pagina.capienza = nuova.posti;
        return g.nome + ' a ' + nuova.nome;
    }

    function primoBuco(dentro, g) {
        if (!g || !g.posti) return 0;
        var prese = celleOccupate(dentro, g);
        for (var k = 1; k <= g.posti; k++) if (!prese[k]) return k;
        return 0;      // nessun buco: la pagina e' piena
    }

    /* Il rettangolo che parte dalla casella "posizione" ci sta ed e' tutto libero?
       "escludiId" e' chi si sta spostando: le sue caselle di adesso non contano. */
    function ciStaLibero(g, dentro, escludiId, posizione, col, rig) {
        if (!g || !g.colonne || !posizione) return false;
        var i = posizione - 1, c0 = i % g.colonne, r0 = Math.floor(i / g.colonne);
        if (c0 + col > g.colonne || r0 + rig > g.righe) return false;
        // una casella bloccata non si esclude mai: l'id di un blocco e' una stringa, quello di
        // una voce un numero, ma il controllo si scrive lo stesso per chiarezza (j280)
        var prese = celleOccupate(dentro.filter(function (x) {
            return x.bloccata || x.id !== escludiId;
        }), g);
        for (var r = r0; r < r0 + rig; r++)
            for (var c = c0; c < c0 + col; c++)
                if (prese[r * g.colonne + c + 1]) return false;
        return true;
    }

    function qualcunoAllargato(dentro) {
        return dentro.some(function (x) { return (x.colonne || 1) > 1 || (x.righe || 1) > 1; });
    }

    /* Cambiare griglia cambia il SIGNIFICATO del numero di casella, perche' si conta per righe.
       Si tiene la posizione vera (riga e colonna) e si ricalcola il numero. */
    function rifaiPosizioni(dentro, gv, gn) {
        if (!gv || !gn || gv.colonne === gn.colonne) return;
        dentro.forEach(function (x) {
            if (!x.posizione) return;
            var i = x.posizione - 1;
            x.posizione = Math.floor(i / gv.colonne) * gn.colonne + (i % gv.colonne) + 1;
        });
    }

    /* IST-620: una referenza trascinata da un pannello (in sospeso, fuori volantino, eliminate)
       su una pagina. Sulla casella VUOTA ci va e basta, come quando si sposta dentro la pagina:
       nessuno scala. Sulla casella PIENA, o su una pagina senza griglia, vale la strada di
       «rimettila in pagina» (spostaInPagina), solo che parte dalla casella scelta invece che
       dalla 1: chi c'e' scala, e se la pagina e' piena la griglia cresce. */
    function rimettiDaPannello(v, b) {
        if (!v || v.stato === 0 || !b || !b.pagina) return;
        var dest = b.pagina;
        var g = grigliaDi(dest);
        if (!g || !b.pos) { spostaInPagina(v, dest); return; }
        if (!b.piena) {
            var dentro = (piano.voci || []).filter(function (x) {
                return x.stato === 0 && x.idPagina === dest.id;
            });
            if (ciStaLibero(g, conBlocchi(dentro, dest.id), v.id, b.pos, 1, 1)) {
                var quante = quanteNelGruppo(v);
                v.stato = 0;
                v.idPagina = dest.id;
                v.posizione = b.pos;
                v.colonne = 1;
                v.righe = 1;
                // un gruppo torna in pagina tutto insieme (j291)
                seguiIlCapo(v);
                segnaModifica();
                disegna();
                avviso('«' + codiceDi(v) + '»' + (quante > 1 ? ' (gruppo di ' + quante + ')' : '') +
                       ' e\' tornata in pagina ' + postoDi(dest) + ', casella ' + b.pos + '.');
                return;
            }
        }
        spostaInPagina(v, dest, b.pos);
    }

    /* IST-626: con le pagine affiancate una referenza trascinata dalla pagina di sinistra a quella di
       destra (o viceversa). Come dal pannello (IST-620): sulla casella vuota ci va e basta, sulla
       piena prende quella casella e le altre scalano (spostaInPagina). In piu' qui c'e' la pagina da
       cui parte, che resta con un buco: lo si chiude e la sua griglia puo' tornare giu', come quando
       si sposta con «sposta a pagina». */
    function spostaSullAltraPagina(v, b) {
        if (!v || v.stato !== 0 || !b || !b.pagina || v.idPagina === b.pagina.id) return;
        var dest = b.pagina;
        var g = grigliaDi(dest);
        if (g && b.pos && !b.piena) {
            var dentro = (piano.voci || []).filter(function (x) {
                return x.stato === 0 && x.idPagina === dest.id;
            });
            if (ciStaLibero(g, conBlocchi(dentro, dest.id), v.id, b.pos, 1, 1)) {
                var daDove = paginaDi(v.idPagina);
                v.idPagina = dest.id;
                v.posizione = b.pos;
                v.colonne = 1;
                v.righe = 1;
                seguiIlCapo(v);
                chiudiIBuchi(daDove);
                var tornata = riadattaGiu(daDove);
                segnaModifica();
                disegna();
                avviso('«' + codiceDi(v) + '» e\' andata in pagina ' + postoDi(dest) + ', casella ' + b.pos + '.' +
                       (tornata && daDove ? ' La pagina ' + postoDi(daDove) + ' e\' tornata da ' + tornata + '.' : ''));
                return;
            }
        }
        spostaInPagina(v, dest, b.pos || 1);
    }

    function spostaInPagina(v, dest, voluta) {
        if (!v || !dest || v.idPagina === dest.id) return;
        // IST-620: la casella in cui deve arrivare; senza, la 1 come sempre
        voluta = voluta || 1;

        // j327: la pagina da cui parte, letta prima di spostare. Perde una casella, quindi alla
        // fine la sua griglia puo' tornare giu'.
        var daDove = paginaDi(v.idPagina);

        var dentro = (piano.voci || []).filter(function (x) {
            return x.stato === 0 && x.idPagina === dest.id;
        });

        // se la pagina di arrivo non ha ancora una griglia, le si mette quella che ha nell'impaginato
        grigliaDiPartenza(dest, dentro.filter(function (x) { return x.paginaOrigine === dest.numero; }),
                          dentro.length);
        /* I20-1245: se la griglia non si e' potuta indovinare (pagina vuota, o con sole referenze
           arrivate da altre pagine), la si da' adesso contando anche chi sta arrivando: le caselle
           gia' prese piu' una. Lo si dice nell'avviso, perche' la griglia l'ha scelta il timone. */
        var grigliaDataOra = null;
        if (!dest.griglia) {
            grigliaDiPartenza(dest, [], dentro.filter(function (x) { return !!x.posizione; }).length + 1);
            grigliaDataOra = dest.griglia || null;
        }
        var g = grigliaDi(dest);
        // j280: le caselle bloccate contano come occupate, sennò la referenza andrebbe a finirci sopra
        var bl = blocchiDi(dest.id);
        var buco = g ? primoBuco(conBlocchi(dentro, dest.id), g) : dentro.length + 1;
        var cambiata = null;

        if (g && !buco) {
            /* Pagina piena: si cerca la piu' piccola griglia che basti. E non basta che abbia piu'
               POSTI: deve avere abbastanza COLONNE e abbastanza RIGHE per tutto quello che c'e'
               gia', perche' le griglie non crescono in modo ordinato (dalla 2x4 alla 3x3 si
               guadagna una colonna ma si perde una riga). */
            // j326: il conto dei posti si fa in un posto solo, postiCheServono. Il «+1» e' la
            // referenza che sta arrivando. Prima questo conto era scritto qui a mano (j305) e in
            // altri due punti, dove era rimasto sbagliato: vedi il commento su postiCheServono.
            var area = postiCheServono(dentro, blocchiDi(dest.id), 1);
            var serveCol = g.colonne, serveRig = g.righe;
            conBlocchi(dentro, dest.id).forEach(function (x) {
                var cc = Math.max(1, x.colonne || 1), rr = Math.max(1, x.righe || 1);
                if (!x.posizione) return;
                var q = x.posizione - 1;
                serveCol = Math.max(serveCol, (q % g.colonne) + cc);
                serveRig = Math.max(serveRig, Math.floor(q / g.colonne) + rr);
            });
            var nuova = (piano.griglieAmmesse || []).filter(function (x) {
                return x.colonne >= serveCol && x.righe >= serveRig && x.posti >= area;
            })[0];
            if (!nuova) {
                messaggio('Non ci sta da nessuna parte',
                    'La pagina ' + postoDi(dest) + ' e\' piena e non c\'e\' nessuna griglia abbastanza ' +
                    'grande per una referenza in piu\'. Va tolto prima qualcosa da quella pagina.');
                return;
            }
            cambiata = g.nome + ' a ' + nuova.nome;
            // il numero della casella cambia significato con le colonne: si ricalcola (j275).
            // Anche le caselle bloccate devono seguire, sennò il divieto si sposterebbe da solo.
            rifaiPosizioni(conBlocchi(dentro, dest.id), g, nuova);
            // IST-620: anche la casella voluta segue la griglia nuova, sennò si finirebbe altrove
            if (g.colonne !== nuova.colonne) {
                voluta = Math.floor((voluta - 1) / g.colonne) * nuova.colonne + ((voluta - 1) % g.colonne) + 1;
            }
            dest.griglia = nuova.nome;
            dest.righe = nuova.righe;
            dest.colonne = nuova.colonne;
            dest.capienza = nuova.posti;
            g = nuova;
            buco = primoBuco(conBlocchi(dentro, dest.id), g);     // adesso un buco c'e' di sicuro
        }

        /* Far scalare di una casella va bene finche' tutti occupano una casella sola: un
           rettangolo largo, spostato di uno, andrebbe a cavallo di due righe. Se in pagina c'e'
           qualcosa di allargato, invece di combinare guai si mette la referenza nella prima
           casella libera e lo si dice. */
        var casella = voluta;
        var allargate = g && qualcunoAllargato(dentro);
        if (g && (allargate || bloccoIn(dest.id, voluta))) {
            // con referenze allargate, o con la casella voluta bloccata, non si fa scalare niente:
            // la referenza va nella prima casella libera
            casella = buco || 1;
        } else if (g) {
            // j280: lo scorrimento salta le caselle bloccate
            if (!infilaIn(dentro, bl, g, voluta)) casella = buco || 1;
        } else {
            casella = 1;
            dentro.forEach(function (x) {
                if (x.posizione && x.posizione < buco) x.posizione += 1;
            });
        }

        // se veniva da uno dei tre pannelli, torna in pagina a tutti gli effetti
        v.stato = 0;
        v.idPagina = dest.id;
        v.posizione = casella;
        v.colonne = 1;
        v.righe = 1;
        // j291: i compagni del gruppo vanno sulla pagina nuova con lui, sennò il gruppo
        // resterebbe a cavallo di due pagine e il salvataggio rifiuterebbe tutto
        seguiIlCapo(v);

        // j327: la pagina di partenza si e' liberata di una casella
        chiudiIBuchi(daDove);
        var tornata = riadattaGiu(daDove);
        segnaModifica();
        disegna();
        avviso('«' + codiceDi(v) + '» e\' andata in pagina ' + postoDi(dest) + ', casella ' + casella +
               (casella !== voluta
                   ? (allargate ? ' (in quella pagina ci sono referenze allargate, quindi non si fa scalare tutto)'
                                : ' (da li\' le altre non potevano scalare, quindi e\' andata nella prima casella libera)')
                   : '') +
               (cambiata ? '. La pagina ' + postoDi(dest) + ' e\' passata da ' + cambiata : '.') +
               (grigliaDataOra && !cambiata ? ' La pagina ' + postoDi(dest) + ' non aveva una griglia: ' +
                   'le e\' stata data la ' + grigliaDataOra + ', che si cambia dal pulsante della griglia.' : '') +
               (tornata && daDove ? ' La pagina ' + postoDi(daDove) + ' e\' tornata da ' + tornata + '.' : ''));
    }

    var NOMESTATO = { 0: 'in pagina', 1: 'fuori volantino', 2: 'eliminata', 3: 'in sospeso' };

    /* Togliere una referenza dalla pagina: va in uno dei tre pannelli. Non si cancella niente -
       resta nel piano, con la sua pagina d'origine e il suo prezzo - e da li' si puo' rimettere
       in pagina quando si vuole. Gli elementi in sospeso sono un problema aperto: da IST-619 non
       bloccano piu' il salvataggio, ma dopo il SALVA si avvisa che sono rimasti (salva());
       fuori volantino ed eliminate no, quelle sono una scelta. */
    function mandaA(v, stato) {
        if (!v || v.stato === stato) return;
        var quante = quanteNelGruppo(v);
        var nome = codiceDi(v);
        // j327: la pagina da cui esce, letta PRIMA di azzerarla: dopo non si saprebbe piu' quale
        // pagina e' rimasta con una casella in meno
        var daDove = paginaDi(v.idPagina);
        v.stato = stato;
        v.idPagina = null;
        v.posizione = null;
        // j291: un gruppo e' un corpo solo. Se va fuori pagina ci va tutto, sennò i compagni
        // restano in pagina senza casella e al salvataggio il server rifiuta (gruppo_senza_capo).
        seguiIlCapo(v);
        // j327: la pagina si e' liberata di una casella: si chiude il buco e la griglia puo'
        // tornare giu'
        chiudiIBuchi(daDove);
        var tornata = riadattaGiu(daDove);
        segnaModifica();
        disegna();
        avviso('«' + nome + '»' + (quante > 1 ? ' (gruppo di ' + quante + ')' : '') +
               ' e\' adesso ' + NOMESTATO[stato] +
               (stato === 3 ? '. Ricordati di sistemarla: rimettila in pagina, mandala fuori volantino o eliminala.' : '.') +
               (tornata && daDove ? ' La pagina ' + postoDi(daDove) + ' e\' tornata da ' + tornata + '.' : ''));
    }

    /* ================= L'ELENCO DELLE REFERENZE DI UN GRUPPO (j295) =================

       Michele, 29/09: «mi chiedono di poter sgruppare o raggruppare referenze... nell'edit
       avanzato esiste questa funzionalita', ma non e' visivo... se loro visivamente volessero
       vedere direttamente il prodotto eliminato dal gruppo e decidere se metterlo in pagina?».

       Qui c'e' la prima meta': VEDERE e STACCARE. Il raggruppare (la graffetta) viene dopo.

       DOVE STANNO I DATI. Le voci del timone sanno solo il codice: peso, descrizione della
       singola, prezzo e foto stanno in Istanta, e si chiedono alla stessa scheda che apre la
       matita - GET /Correzioni/Edit/{idBox}/Scheda - che da j293 porta anche il peso. La scheda
       e' per BOX, non per referenza: torna tutte le referenze di quel box, e si accostano al
       codice della voce. Si tiene da parte per box, cosi' riaprendo l'elenco non si richiede
       niente a Istanta.

       COSA NON FA. Non tocca il volantino: sciogliere un gruppo qui vuol dire che nel TIMONE
       quelle referenze non stanno piu' nella stessa casella. Michele, sul mettere anche l'azione
       nell'Edit avanzato: «No, basta il timone». */
    var schedePerBox = {};          // idElemento -> { stato: 'carico'|'ok'|'errore', foto, errore }

    /* TASK-d127ca4e: AL MASSIMO 6 SCHEDE ALLA VOLTA. Il report completo chiede insieme le schede di
       tutti i box che non ha: in un volantino grande sono centinaia di richieste nello stesso
       istante, e ognuna fa chiedere Correggo4 a Istanta. Il 29/12 (Coop) il server davanti a
       Correggo4 rispondeva 502 su alcune, e quei box restavano senza foto. Le richieste in piu'
       aspettano in fila e partono man mano che le altre tornano, riuscite o no. */
    var SCHEDE_INSIEME = 6;
    var schedeInViaggio = 0;
    var schedeInFila = [];

    function chiediSchedaInFila(via) {
        return new Promise(function (risolvi, rifiuta) {
            schedeInFila.push({ via: via, risolvi: risolvi, rifiuta: rifiuta });
            prossimaScheda();
        });
    }

    function prossimaScheda() {
        if (schedeInViaggio >= SCHEDE_INSIEME || !schedeInFila.length) return;
        var r = schedeInFila.shift();
        schedeInViaggio++;
        function libera() { schedeInViaggio--; prossimaScheda(); }
        chiedi(r.via).then(function (j) { libera(); r.risolvi(j); },
                           function (e) { libera(); r.rifiuta(e); });
    }

    function chiediSchedaBox(idElemento, poi) {
        var k = String(idElemento);
        var s = schedePerBox[k];
        if (s && s.stato !== 'carico') { poi(s); return; }
        /* Se la richiesta e' gia' in viaggio, la chiamata si METTE IN CODA. Se invece uscissi qui
           senza dire niente - come avevo scritto prima - chi chiude e riapre l'elenco mentre
           Istanta risponde resterebbe con «Chiedo a Istanta...» per sempre: la risposta arriva,
           ma nessuno gliel'ha piu' chiesta. */
        if (s && s.stato === 'carico') { s.attesa.push(poi); return; }
        var mio = { stato: 'carico', attesa: [poi] };
        schedePerBox[k] = mio;
        function finito(esito) {
            schedePerBox[k] = esito;
            mio.attesa.forEach(function (cb) { cb(esito); });
        }
        chiediSchedaInFila(C4_BASE + 'Correzioni/Edit/' + encodeURIComponent(k) + '/Scheda').then(function (j) {
            finito((j && j.ok)
                ? { stato: 'ok', foto: (j.dati && j.dati.foto) || [] }
                // il messaggio arriva sempre come campo, ma vale null: senza il «or» qui si
                // stampa la parola «null» all'utente
                : { stato: 'errore', errore: (j && (j.messaggio || '')) || 'Istanta non ha risposto.' });
        }).catch(function () {
            finito({ stato: 'errore', errore: 'Non si e\' riusciti a chiedere la scheda.' });
        });
    }

    /* La miniatura la serve Correggo4, non Istanta: /Foto/Miniatura?width=..&guidId=.. , la stessa
       che usa la scheda dell'Edit avanzato (Views/Volantini/Dettaglio.cshtml, funzione miniatura).
       Il browser non parla mai con Istanta direttamente. */
    function miniaturaDi(guid, larghezza) {
        return C4_BASE + 'Foto/Miniatura?width=' + larghezza + '&guidId=' + encodeURIComponent(guid);
    }

    /* QUANDO ARRIVA UNA SCHEDA si ridisegna, ma non una volta per scheda: le pagine con venti box
       sono venti risposte che arrivano a raffica, e venti ridisegni di fila si vedono. Si aspetta
       un attimo e si ridisegna una volta per tutte quelle arrivate nel frattempo.
       E non si ridisegna MENTRE si trascina una referenza: rifare il foglio sotto il mouse
       interrompe il trascinamento a metà. */
    var ridisegnoInAttesa = false;
    function ridisegnaFraPoco() {
        if (ridisegnoInAttesa) return;
        ridisegnoInAttesa = true;
        setTimeout(function () {
            ridisegnoInAttesa = false;
            if (document.querySelector('.tim_casella.sipiglia, #tim_divieto.sipiglia')) {
                ridisegnaFraPoco();          // si sta trascinando: si riprova piu' tardi
                return;
            }
            if (aperto) disegna();
        }, 90);
    }

    /* La referenza di un codice, come la manda Istanta: null se la scheda di quel box non e'
       ancora arrivata (o non e' arrivata affatto). */
    function refDiCodice(idElemento, codice) {
        if (!idElemento) return null;
        var s = schedePerBox[String(idElemento)];
        if (!s || s.stato !== 'ok') return null;
        return (s.foto || []).filter(function (f) { return f.codice === codice; })[0] || null;
    }

    /* CHI SI VEDE NELLA CASELLA. Non chi tiene il posto, ma la PRIMARIA di Istanta: e' quella che
       va in stampa. Sui dati veri di Michele le due cose spesso non coincidono - nella casella 1
       il posto lo tiene 152346-1 (i Kinderini) ma la primaria e' 237740-1 (Nutella Biscuits), e
       nei Magnum tiene il posto 96807-1 mentre la primaria e' 96807-2. Col ritaglio non si notava,
       perche' il ritaglio e' il box intero e la primaria ce l'ha dentro per forza.
       Se la scheda non e' ancora arrivata, o nessuna e' selezionata, si ripiega su chi tiene il
       posto: e' l'unica cosa che si sa per certo. */
    function primariaDi(v) {
        var g = gruppoDi(v);
        for (var i = 0; i < g.length; i++) {
            var f = refDiCodice(g[i].idElemento, g[i].codice);
            if (f && f.statoSelezione === 1) return { voce: g[i], f: f };
        }
        var q = capoDi(v);
        return { voce: q, f: refDiCodice(q.idElemento, q.codice) };
    }

    /* La scheda dentro la casella: fondo bianco, foto della referenza, codice, descrizione, peso,
       prezzo. Se la scheda del box non e' ancora arrivata la chiede e intanto disegna quello che
       sa gia' dal piano (codice, descrizione, prezzo): la casella non resta mai vuota. */
    /* I20-1183: LA SCHEDA SEGUE LO ZOOM. Lo zoom allarga il foglio e le caselle crescono con lui,
       ma dentro la scheda i caratteri sono in pixel e la foto e' una miniatura da 220: zoomando
       la casella cresceva e scritte e foto restavano uguali, cioe' sempre piu' piccole rispetto
       alla pagina. Oltre lo zoom «adatta» (il 48% di #zoomFit) la scheda si disegna com'e' a
       «adatta» e si ingrandisce intera. Sotto resta com'era: si adatta alla casella (j304). */
    var ZOOM_ADATTA = 48;
    function scalaScheda() {
        var z = document.getElementById('zoom');
        var quanto = z ? Number(z.value) || 0 : 0;
        return quanto > ZOOM_ADATTA ? quanto / ZOOM_ADATTA : 1;
    }

    function disegnaScheda(c, v, scala) {
        var s = v.idElemento ? schedePerBox[String(v.idElemento)] : null;
        if (v.idElemento && !s) {
            chiediSchedaBox(v.idElemento, function () { ridisegnaFraPoco(); });
            s = schedePerBox[String(v.idElemento)];
        }
        var pr = primariaDi(v);
        var f = pr.f;
        var quanti = quanteNelGruppo(v);

        var sk = document.createElement('div');
        sk.className = 'sk';
        if (scala > 1) {
            // grande quanto la casella divisa per la scala, poi ingrandita: riempie la casella
            sk.style.setProperty('--tim-s', String(scala));
            sk.style.right = 'auto';
            sk.style.bottom = 'auto';
            sk.style.width = (100 / scala) + '%';
            sk.style.height = (100 / scala) + '%';
            sk.style.transform = 'scale(' + scala + ')';
            sk.style.transformOrigin = '0 0';
        }

        var box = document.createElement('div');
        box.className = 'foto';
        if (f && (f.guidFoto || '').trim()) {
            var im = document.createElement('img');
            im.draggable = false;
            im.setAttribute('alt', '');
            im.setAttribute('src', miniaturaDi(f.guidFoto, 220));
            box.appendChild(im);
        } else if (s && s.stato === 'carico') {
            var att = document.createElement('div');
            att.className = 'carico';
            att.textContent = 'carico…';
            box.appendChild(att);
        } else {
            var nf = document.createElement('img');
            nf.className = 'nofoto';
            nf.draggable = false;
            nf.setAttribute('src', VIA_NOFOTO);
            nf.setAttribute('alt', 'nessuna foto');
            nf.title = s && s.stato === 'errore'
                ? 'Foto non disponibili: ' + s.errore
                : 'A sistema non c\'e' + '\' una foto per questa referenza';
            box.appendChild(nf);
        }
        var loghi = (f && f.loghi) || [];
        if (loghi.length) {
            var bo = document.createElement('div');
            bo.className = 'bolli';
            loghi.slice(0, 3).forEach(function (l) {
                if (!l || !l.guidId) return;
                var li = document.createElement('img');
                li.draggable = false;
                li.setAttribute('alt', '');
                // IST-618: un logo piu' largo del doppio della sua altezza (la bandiera di «Origine
                // Italia») si fa piu' basso, se no da solo prende tutta la colonna. La forma si sa solo
                // quando l'immagine e' arrivata, quindi il «load» si aggancia prima del src.
                li.addEventListener('load', function () {
                    if (this.naturalHeight > 0 && this.naturalWidth > 2 * this.naturalHeight) this.classList.add('largo');
                });
                // IST-618: 200 e non 60, un logo largo arriva a circa 100 pixel e sui Retina sono il doppio
                li.setAttribute('src', miniaturaDi(l.guidId, 200));
                li.title = l.sigla || l.nome || '';
                bo.appendChild(li);
            });
            box.appendChild(bo);
        }
        sk.appendChild(box);

        var info = document.createElement('div');
        info.className = 'info';
        var r1 = document.createElement('div');
        r1.className = 'riga1';
        var cc = document.createElement('span');
        cc.className = 'c';
        cc.textContent = pr.voce.codice;
        r1.appendChild(cc);
        if (f && (f.statoSelezione === 1 || f.statoSelezione === 2)) {
            var ps = document.createElement('span');
            ps.className = 'ps ' + (f.statoSelezione === 1 ? 'p' : 's');
            ps.textContent = f.statoSelezione === 1 ? 'P' : 'S';
            ps.title = f.statoSelezione === 1 ? 'Primaria in Istanta' : 'Secondaria in Istanta';
            r1.appendChild(ps);
        }
        if (quanti > 1) {
            var ch = document.createElement('span');
            ch.className = 'chip';
            ch.textContent = 'gruppo di ' + quanti;
            r1.appendChild(ch);
        }
        info.appendChild(r1);

        var dd = document.createElement('div');
        dd.className = 'd';
        // la descrizione del BOX: e' quella che va in stampa. Quella della singola referenza si
        // legge nell'elenco del gruppo (la graffetta), dove serve a distinguerle.
        dd.textContent = leggibile(v.etichetta) || leggibile(f && f.descrizione);
        info.appendChild(dd);

        var tec = document.createElement('div');
        tec.className = 'tec';
        /* LA MECCANICA (j300). Michele, 29/09: «tra le info mettiamo anche la meccanica applicata
           per quella referenza (ad esempio BOX_STD o BOX_FID....)». Viene dal piano - e' il
           boxName del box, che sta nel database di Correggo4 - quindi si vede subito, senza
           aspettare Istanta. */
        if ((v.meccanica || '').trim()) {
            var mc = document.createElement('span');
            mc.className = 'mec';
            mc.textContent = v.meccanica;
            mc.title = 'Meccanica applicata a questo box';
            tec.appendChild(mc);
        }
        var pe = document.createElement('span');
        pe.className = 'pe';
        pe.textContent = (f && (f.peso || '').trim())
            ? (f.peso + (f.um ? ' ' + f.um : '')) : '';
        tec.appendChild(pe);
        info.appendChild(tec);

        var giu = document.createElement('div');
        giu.className = 'giu';
        /* IST-624: gli sconti, a sinistra del prezzo. Aurora (Marketing Coop) li vuole vedere perche'
           nel PIANO A i Campioni del risparmio sono ordinati per sconto; nei box a doppio sconto
           ci sono tutti e due, NON SOCI e SOCI. */
        var sconti = rpSconti(v);
        if (sconti.length) {
            var sc = document.createElement('span');
            sc.className = 'sc';
            sconti.forEach(function (t) {
                var s1 = document.createElement('span');
                s1.textContent = t;
                sc.appendChild(s1);
            });
            sc.title = 'Sconto stampato nel box';
            giu.appendChild(sc);
        }
        var pz = document.createElement('span');
        pz.className = 'pz';
        // il prezzo del BOX, non quello di Istanta: e' quello che si stampa. Sui dati veri i due
        // a volte non coincidono (il 32664-1 sul box e' 4,52 € e in Istanta 4.53).
        pz.textContent = v.prezzo || '';
        giu.appendChild(pz);
        info.appendChild(giu);
        sk.appendChild(info);

        c.appendChild(sk);
    }

    function chiudiGruppo() {
        var q = document.getElementById('tim_gruppo');
        if (q) q.remove();
    }

    /* IL PULSANTE SI RITROVA, NON SI TIENE DA PARTE. Dopo un'unione il foglio si ridisegna da
       capo: la casella e i suoi pulsanti vengono buttati e rifatti, quindi il pulsante di prima
       non e' piu' attaccato alla pagina. Chiedergli dove sta darebbe zero, e la finestra
       schizzerebbe nell'angolo in alto a sinistra. Quindi ogni volta si ricerca quello nuovo. */
    function bottoneDi(v) {
        return document.querySelector('.tim_casella .cmd button.graffetta[data-voce="' + v.id + '"]');
    }

    function apriGruppo(bottone, v) {
        chiudiGruppo();
        cercaGruppo = '';       // I20-1197: un gruppo nuovo, una ricerca nuova
        var q = document.createElement('div');
        q.id = 'tim_gruppo';
        document.body.appendChild(q);
        q.dataset.voce = v.id;
        disegnaGruppo(v, null);
        mettiVicino(q, bottone);
        if (v.idElemento) {
            chiediSchedaBox(v.idElemento, function () {
                // se nel frattempo l'elenco e' stato chiuso o e' un altro, non si tocca niente
                var q2 = document.getElementById('tim_gruppo');
                if (q2 && q2.dataset.voce !== String(v.id)) return;
                disegnaGruppo(v, null);
                var b2 = bottoneDi(v) || bottone;
                mettiVicino(q2, b2);
            });
        }
    }

    /* la finestrella sta sotto al bottone se ci sta, sennò sopra; e mai fuori dallo schermo.
       E' la stessa regola di apriCestino, scritta una volta sola perche' ora la usano in due. */
    function mettiVicino(q, bottone) {
        var r = bottone.getBoundingClientRect();
        var lar = q.offsetWidth, alt = q.offsetHeight;
        q.style.left = Math.max(8, Math.min(window.innerWidth - lar - 8, r.left)) + 'px';
        q.style.top = (r.bottom + alt + 8 < window.innerHeight ? r.bottom + 6
                                                               : Math.max(8, r.top - alt - 6)) + 'px';
    }

    /* I20-1197: le icone della finestra del gruppo, come nel mockup del cliente: la mano
       dell'istruzione, la lente della ricerca e l'omino col piu' di «UNISCI AL GRUPPO». */
    var ICO_MANO = '<svg viewBox="0 0 24 24" aria-hidden="true">' +
                   '<path d="M9 11.24V7.5a2.5 2.5 0 0 1 5 0v3.74c1.21-.81 2-2.18 2-3.74C16 5.01 13.99 3 11.5 3S7 5.01 7 7.5c0 1.56.79 2.93 2 3.74z"/>' +
                   '<path d="M18.84 15.87l-4.54-2.26a1.3 1.3 0 0 0-.54-.11H13v-6c0-.83-.67-1.5-1.5-1.5S10 6.67 10 7.5v10.74l-3.43-.72a1.1 1.1 0 0 0-1.03.3l-.79.8 4.94 4.94c.27.27.65.44 1.06.44h6.79c.75 0 1.33-.55 1.44-1.28l.75-5.27c.01-.07.02-.14.02-.2 0-.62-.38-1.16-.91-1.38z"/></svg>';
    var ICO_LENTE = '<svg viewBox="0 0 24 24" aria-hidden="true">' +
                    '<path d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>';
    var ICO_UNISCI = '<svg viewBox="0 0 24 24" aria-hidden="true">' +
                     '<path d="M15 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-9-2V7H4v3H1v2h3v3h2v-3h3v-2H6zm9 4c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>';

    /* I20-1197: il testo cercato. Resta finche' la finestra e' sullo stesso gruppo - dopo un'unione
       l'elenco si ridisegna e chi stava cercando ritrova la sua ricerca - e si azzera aprendola. */
    var cercaGruppo = '';

    /* La foto di una referenza dalla scheda del suo box, se e' gia' arrivata da Istanta. */
    function fotoDellaScheda(x) {
        var s = x && x.idElemento ? schedePerBox[String(x.idElemento)] : null;
        if (!s || s.stato !== 'ok') return null;
        return (s.foto || []).filter(function (y) { return y.codice === x.codice; })[0] || null;
    }

    /* Il nome da far leggere: la descrizione della scheda se c'e', altrimenti quella del box
       (etichetta, che il server legge dal dna) e in fondo il codice. */
    function nomeDi(x) {
        var f = fotoDellaScheda(x);
        var n = f && f.descrizione ? leggibile(f.descrizione) : '';
        return n || leggibile(x.etichetta || '') || x.codice || '';
    }

    /* La ricerca: ogni parola scritta deve stare nel nome, nel codice, nel reparto o nel tema di
       una referenza del gruppo candidato. Senza badare a maiuscole e accenti. */
    function normalizzaRicerca(s) {
        return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    }
    function corrispondeAllaRicerca(x, testo) {
        var parole = normalizzaRicerca(testo).split(/\s+/).filter(function (w) { return w.length > 0; });
        if (parole.length === 0) return true;
        var dove = normalizzaRicerca(gruppoDi(x).map(function (y) {
            return [y.codice, y.etichetta, nomeDi(y), y.reparto, y.tema].join(' ');
        }).join(' '));
        return parole.every(function (w) { return dove.indexOf(w) >= 0; });
    }

    /* Disegna la finestra. «chiCapo» diverso da null vuol dire che si sta staccando il capogruppo e
       si sta chiedendo chi tiene la casella: in quel caso l'elenco lascia il posto alla domanda. */
    function disegnaGruppo(v, chiCapo) {
        var q = document.getElementById('tim_gruppo');
        if (!q) return;
        var g = gruppoDi(v);
        var capo = capoDi(v);
        var s = v.idElemento ? schedePerBox[String(v.idElemento)] : null;
        q.innerHTML = '';

        // I20-1197: la fascia verde del mockup. L'intestazione «GESTIONE GRUPPO (ID)» sopra di lei
        // l'operatore l'ha fatta togliere: la finestra comincia da qui.
        var fa = document.createElement('div');
        fa.className = 'tg_fascia';
        fa.textContent = g.length > 1
            ? 'Gruppo di ' + g.length + ' referenze' + (capo.posizione ? ' in casella ' + capo.posizione : '')
            : 'Referenza da sola' + (v.posizione ? ' in casella ' + v.posizione : '');
        q.appendChild(fa);
        var corpo = document.createElement('div');
        corpo.className = 'tg_corpo';
        q.appendChild(corpo);

        if (g.length > 1) {
            var is = document.createElement('div');
            is.className = 'tg_istr';
            is.innerHTML = ICO_MANO;
            var ist = document.createElement('span');
            ist.textContent = 'Stacca una referenza per metterla in sospeso. Puoi poi trascinarla in una casella vuota.';
            is.appendChild(ist);
            corpo.appendChild(is);
        }

        if (s && s.stato === 'carico') {
            var att = document.createElement('div');
            att.className = 'avvisino';
            att.textContent = 'Chiedo a Istanta foto, peso e prezzi…';
            corpo.appendChild(att);
        } else if (s && s.stato === 'errore') {
            var er = document.createElement('div');
            er.className = 'avvisino';
            er.textContent = 'Foto, peso e prezzi non disponibili: ' + s.errore +
                             ' I codici sotto sono quelli giusti.';
            corpo.appendChild(er);
        }

        if (chiCapo) {
            var box = document.createElement('div');
            box.className = 'chi';
            var pp = document.createElement('p');
            pp.textContent = '«' + chiCapo.codice + '» tiene la casella ' + chiCapo.posizione +
                             '. Staccandola, quella casella a chi resta?';
            // le altre del gruppo, in ordine di codice: e' come le legge lui sull'etichetta
            box.appendChild(pp);
            g.forEach(function (x) {
                if (x.id === chiCapo.id) return;
                var b = document.createElement('button');
                b.type = 'button';
                b.dataset.nuovocapo = x.id;
                b.textContent = x.codice + ' — tiene lei la casella';
                box.appendChild(b);
            });
            var la = document.createElement('button');
            la.type = 'button';
            la.className = 'lascia';
            la.dataset.lascia = '1';
            la.textContent = 'lascia stare';
            box.appendChild(la);
            corpo.appendChild(box);
            return;
        }

        // I20-1197: le referenze del gruppo affiancate, ognuna col suo «SGRUPPA E SOSPENDI»
        var griglia = document.createElement('div');
        griglia.className = 'tg_refs';
        g.forEach(function (x, i) {
            var f = fotoDellaScheda(x);
            /* I20-1197: un gruppo del timone mette insieme referenze di box diversi, e ogni box ha la
               sua scheda in Istanta. Prima si chiedeva solo quella del box della casella: le altre
               referenze restavano col «no foto», senza peso ne' prezzo. */
            if (x.idElemento && !schedePerBox[String(x.idElemento)]) chiediSchedaBox(x.idElemento, gruppoFraPoco);
            var r = document.createElement('div');
            r.className = 'tg_ref' + (tieneLaCasella(x) ? ' capo' : '');

            var qu = document.createElement('div');
            qu.className = 'tg_quale';
            qu.textContent = 'Referenza ' + (i + 1) + ':';
            if (tieneLaCasella(x)) {
                var qq = document.createElement('span');
                qq.className = 'qui';
                qq.textContent = 'casella ' + x.posizione;
                qq.title = 'E\' lei che tiene la casella per tutto il gruppo';
                qu.appendChild(document.createTextNode(' '));
                qu.appendChild(qq);
            }
            r.appendChild(qu);

            var alto = document.createElement('div');
            alto.className = 'tg_alto';
            if (f && f.guidFoto) {
                var im = document.createElement('img');
                im.setAttribute('src', miniaturaDi(f.guidFoto, 92));
                im.setAttribute('alt', '');
                im.draggable = false;
                alto.appendChild(im);
            } else {
                /* j300: anche qui il «no foto» e' quello di sistema, non una scritta mia (Michele,
                   29/09). Due segnaposti diversi nella stessa schermata si leggono come due cose
                   diverse. */
                var nf = document.createElement('img');
                nf.className = 'nofoto';
                nf.draggable = false;
                nf.setAttribute('src', VIA_NOFOTO);
                nf.setAttribute('alt', 'nessuna foto');
                nf.title = s && s.stato === 'ok'
                    ? 'A sistema non c\'e' + '\' una foto per questa referenza'
                    : 'Foto non ancora arrivate da Istanta';
                alto.appendChild(nf);
            }
            var d = document.createElement('div');
            var no = document.createElement('div');
            no.className = 'tg_nome';
            no.textContent = nomeDi(x);
            d.appendChild(no);
            var cc = document.createElement('div');
            cc.className = 'codice';
            if (f) {
                var ps = document.createElement('span');
                var st = (f.statoSelezione === 1 || f.statoSelezione === 2) ? f.statoSelezione : 3;
                ps.className = 'ps ' + (st === 1 ? 'p' : st === 2 ? 's' : 'n');
                ps.textContent = st === 1 ? 'P' : st === 2 ? 'S' : '–';
                ps.title = st === 1 ? 'Primaria in Istanta' : st === 2 ? 'Secondaria in Istanta'
                                                                       : 'Non selezionata in Istanta';
                cc.appendChild(ps);
            }
            cc.appendChild(document.createTextNode(x.codice));
            d.appendChild(cc);
            alto.appendChild(d);
            r.appendChild(alto);

            /* IL PESO e' il motivo per cui questo elenco esiste: dentro un gruppo descrizione,
               foto e prezzo del box sono uno solo, il peso invece distingue una referenza
               dall'altra (Michele: «aggiungici anche l'info del peso che e' importante»). */
            var pezzi = [];
            if (f && (f.peso || '').trim()) pezzi.push('peso ' + f.peso + (f.um ? ' ' + f.um : ''));
            if (f && (f.prezzoPromo || '').trim()) pezzi.push('prezzo ' + f.prezzoPromo);
            if (pezzi.length) {
                var nu = document.createElement('div');
                nu.className = 'numeri';
                nu.textContent = pezzi.join(' · ');
                r.appendChild(nu);
            }

            var bv = document.createElement('button');
            bv.type = 'button';
            bv.className = 'via';
            bv.dataset.stacca = x.id;
            // I20-1197: in italiano e senza le forbici, come ha chiesto l'operatore in revisione
            bv.textContent = 'SGRUPPA E SOSPENDI';
            if (g.length < 2) {
                bv.disabled = true;
                bv.title = 'Non e\' in un gruppo: non c\'e' + '\' niente da staccare';
            } else if (piano && piano.puoScrivere === true) {
                bv.title = 'Stacca «' + x.codice + '» dal gruppo: va negli elementi in sospeso';
            } else {
                bv.disabled = true;
                bv.title = 'Il timone e\' in sola lettura: staccare non si puo\'';
            }
            r.appendChild(bv);
            griglia.appendChild(r);
        });
        corpo.appendChild(griglia);

        /* ---- e in fondo: UNISCI (j296). Solo a chi puo' scrivere: a chi guarda mostrare un
           elenco di cose che non puo' fare sarebbe una presa in giro. */
        if (!piano || piano.puoScrivere !== true) return;
        var u = document.createElement('div');
        u.className = 'unisci';
        var h6 = document.createElement('h6');
        h6.textContent = g.length > 1 ? 'Unisci un\'altra referenza a questo gruppo'
                                      : 'Unisci un\'altra referenza a questa casella';
        u.appendChild(h6);
        var su = document.createElement('div');
        su.className = 'sotto';
        su.textContent = 'Va nella casella ' + (capo.posizione || v.posizione || '') + ' insieme a questa, e la ' +
                         'sua casella si libera, anche se sta in un\'altra pagina.';
        u.appendChild(su);

        // I20-1197: la ricerca per nome, codice, reparto o tema
        var ce = document.createElement('div');
        ce.className = 'tg_cerca';
        ce.innerHTML = ICO_LENTE;
        var inp = document.createElement('input');
        inp.type = 'search';
        inp.placeholder = 'Cerca per nome, codice, reparto o tema';
        inp.value = cercaGruppo;
        inp.setAttribute('aria-label', 'Cerca una referenza da unire');
        ce.appendChild(inp);
        u.appendChild(ce);

        var el = document.createElement('div');
        el.className = 'tg_elenco';
        u.appendChild(el);
        corpo.appendChild(u);
        inp.addEventListener('input', function () {
            cercaGruppo = inp.value;
            disegnaElencoUnisci(v, el);
        });
        disegnaElencoUnisci(v, el);
    }

    /* I20-1197: l'elenco di chi si puo' unire, filtrato dalla ricerca. Si rifa' da solo, senza
       toccare il resto della finestra: cosi' il campo di ricerca non perde il cursore. */
    var SCHEDE_PER_ELENCO = 30;     // quante foto si chiedono a Istanta a ogni giro, al massimo
    function disegnaElencoUnisci(v, el) {
        el.innerHTML = '';
        var tutte = candidatiPer(v);
        if (tutte.length === 0) {
            var nn = document.createElement('div');
            nn.className = 'niente';
            nn.textContent = 'Non c\'e' + '\' nessun\'altra referenza in casella da unire, e non ci sono ' +
                             'elementi in sospeso.';
            el.appendChild(nn);
            return;
        }
        var cand = tutte.filter(function (x) { return corrispondeAllaRicerca(x, cercaGruppo); });
        if (cand.length === 0) {
            var n2 = document.createElement('div');
            n2.className = 'niente';
            n2.textContent = 'Nessuna referenza corrisponde a «' + cercaGruppo.trim() + '».';
            el.appendChild(n2);
            return;
        }
        var mio = prezzoDi(v);
        var titolato = {};
        var chieste = 0;
        cand.forEach(function (x) {
            var chiave = x.stato === 3 ? 'sospesi' : (x.idPagina === v.idPagina ? 'pagina' : 'altre');
            if (!titolato[chiave]) {
                titolato[chiave] = true;
                var ti = document.createElement('div');
                ti.className = 'gruppetto';
                ti.textContent = chiave === 'sospesi' ? 'in sospeso'
                               : chiave === 'pagina' ? 'in questa pagina' : 'nelle altre pagine';
                el.appendChild(ti);
            }
            var r = document.createElement('div');
            r.className = 'tg_riga';

            /* La miniatura viene dalla scheda del box, come nelle caselle. Le schede che mancano si
               chiedono a Istanta, ma poche per volta: un volantino intero sarebbero centinaia di
               richieste. Chi cerca restringe l'elenco, e le foto delle righe rimaste arrivano. */
            var f = fotoDellaScheda(x);
            var im = document.createElement('img');
            im.draggable = false;
            im.setAttribute('alt', '');
            if (f && f.guidFoto) {
                im.setAttribute('src', miniaturaDi(f.guidFoto, 72));
            } else {
                im.className = 'nofoto';
                im.setAttribute('src', VIA_NOFOTO);
                if (x.idElemento && !schedePerBox[String(x.idElemento)] && chieste < SCHEDE_PER_ELENCO) {
                    chieste++;
                    chiediSchedaBox(x.idElemento, elencoFraPoco);
                }
            }
            r.appendChild(im);

            var info = document.createElement('div');
            info.className = 'tg_info';
            var no = document.createElement('div');
            no.className = 'tg_nome2';
            no.textContent = nomeDi(x);
            info.appendChild(no);
            var c1 = document.createElement('span');
            c1.className = 'cod2';
            c1.textContent = codiceDi(x);
            info.appendChild(c1);
            var pg = x.stato === 3 ? null : paginaDi(x.idPagina);
            var quanteX = quanteNelGruppo(x);
            info.appendChild(document.createTextNode(' · ' +
                (x.stato === 3 ? 'in sospeso'
                 : (x.idPagina === v.idPagina ? '' : 'pag. ' + (pg ? postoDi(pg) : '?') + ' · ') + 'casella ' + x.posizione) +
                (quanteX > 1 ? ' · gruppo di ' + quanteX : '')));
            var suo = prezzoDi(x);
            if (suo) {
                info.appendChild(document.createTextNode(' · '));
                var pr = document.createElement('span');
                pr.className = 'pr' + (mio && suo !== mio ? ' diverso' : '');
                pr.textContent = suo;
                if (mio && suo !== mio) pr.title = 'Prezzo promo diverso da questa casella (' + mio + ')';
                info.appendChild(pr);
            }
            r.appendChild(info);

            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'c';
            b.dataset.unisci = x.id;
            b.innerHTML = ICO_UNISCI + '<span>UNISCI AL GRUPPO</span>';
            b.title = 'Unisci «' + codiceDi(x) + '» a questa casella';
            r.appendChild(b);
            el.appendChild(r);
        });
    }

    /* I20-1197: arriva la scheda di un altro box del gruppo: si rifa' la finestra, una volta sola per
       una raffica. Non mentre chiede chi tiene la casella (rifarla toglierebbe la domanda), e chi
       stava scrivendo nella ricerca ritrova il cursore dove l'aveva lasciato. */
    var gruppoInAttesa = false;
    function gruppoFraPoco() {
        if (gruppoInAttesa) return;
        gruppoInAttesa = true;
        setTimeout(function () {
            gruppoInAttesa = false;
            var q = document.getElementById('tim_gruppo');
            if (!q || q.querySelector('.chi')) return;
            var v = vocePerId(Number(q.dataset.voce));
            if (!v) return;
            var cerca = q.querySelector('.tg_cerca input');
            var scrivendo = cerca && document.activeElement === cerca;
            var inizio = scrivendo ? cerca.selectionStart : 0, fine = scrivendo ? cerca.selectionEnd : 0;
            var scorrimento = q.scrollTop;
            disegnaGruppo(v, null);
            q.scrollTop = scorrimento;
            var nuovo = scrivendo ? q.querySelector('.tg_cerca input') : null;
            if (nuovo) {
                try { nuovo.focus({ preventScroll: true }); } catch (e) { nuovo.focus(); }
                try { nuovo.setSelectionRange(inizio, fine); } catch (e2) { /* il campo non lo consente */ }
            }
        }, 150);
    }

    /* Arriva una scheda chiesta dall'elenco: si rifa' l'elenco, una volta sola per una raffica. */
    var elencoInAttesa = false;
    function elencoFraPoco() {
        if (elencoInAttesa) return;
        elencoInAttesa = true;
        setTimeout(function () {
            elencoInAttesa = false;
            var q = document.getElementById('tim_gruppo');
            var el = q ? q.querySelector('.tg_elenco') : null;
            var v = q ? vocePerId(Number(q.dataset.voce)) : null;
            if (el && v) disegnaElencoUnisci(v, el);
        }, 150);
    }

    /* ================= UNIRE DUE REFERENZE IN UNA CASELLA (j296) =================

       Michele, 29/09: «se volessero mettere un singolo e unirlo con altre referenze per prendere
       meno spazio in volantino?». Meno spazio vuol dire una casella per tutte.

       CHI SI PUO' UNIRE. Una referenza per riga (il capogruppo: se e' un gruppo, entra tutto), e
       solo due razze:
        - quelle IN CASELLA, prima in questa pagina e poi - da I20-1197 - nelle altre. Un gruppo
          sta su una pagina sola (il server rifiuta quelli a cavallo, gruppo_pagine_diverse), ma
          chi entra nel gruppo viene in QUESTA pagina e lascia la sua casella: unisciDavvero gli
          cambia pagina, e la pagina da cui viene si ricompatta come questa;
        - quelle IN SOSPESO, da qualunque pagina vengano: e' dove finisce chi viene staccato, e
          unirla e' anche il modo di sistemarla (in sospeso resta un problema aperto, IST-619).
       Quelle fuori volantino ed eliminate no: sono state messe via di proposito, e ripescarle di
       nascosto da questa finestra sarebbe una sorpresa. Si rimettono in pagina dal loro pannello.

       IL PREZZO. Michele, sul cosa fare se i prezzi promo sono diversi: «Si', ma con un avviso».
       Quindi si unisce lo stesso, ma prima si vede il pallino arancione sulla riga e poi si legge
       una domanda che dice i DUE numeri. Il prezzo e' quello del box, e ce l'ho gia' nella voce
       (campo "prezzo", che il server riempie da prezzo_promo): non serve chiedere niente a Istanta. */
    function prezzoDi(v) {
        return ((v && v.prezzo) || '').trim();
    }

    function candidatiPer(v) {
        var mio = gruppoDi(v).map(function (x) { return x.id; });
        return (piano.voci || []).filter(function (x) {
            if (mio.indexOf(x.id) >= 0) return false;
            if (capoDi(x).id !== x.id) return false;    // una riga per gruppo: entra tutto lui
            if (x.stato === 3) return true;             // in sospeso: sempre
            return x.stato === 0 && !!x.posizione;      // I20-1197: in casella, in qualunque pagina
        }).sort(function (a, b) {
            // prima quelle in casella in questa pagina, poi nelle altre pagine in ordine di pagina,
            // ognuna in ordine di casella; in fondo i sospesi
            function gruppo(x) { return x.stato === 3 ? 2 : (x.idPagina === v.idPagina ? 0 : 1); }
            function numero(x) { var pg = paginaDi(x.idPagina); return pg ? (pg.ordine || pg.numero || 0) : 0; }
            return gruppo(a) - gruppo(b) || numero(a) - numero(b) ||
                   (a.posizione || 0) - (b.posizione || 0) || a.id - b.id;
        });
    }

    /* Un numero di gruppo che in questo piano non c'e' ancora. Il server non pretende niente su
       questo numero: gli serve solo per sapere chi sta con chi dentro lo stesso piano. */
    function nuovoIdGruppo() {
        var max = 0;
        (piano.voci || []).forEach(function (x) {
            if (x.idGruppo !== null && x.idGruppo !== undefined && x.idGruppo > max) max = x.idGruppo;
        });
        return max + 1;
    }

    function unisci(v, c) {
        if (!v || !c || !piano || piano.puoScrivere !== true) return;
        var pv = prezzoDi(v), pc = prezzoDi(c);
        if (pv && pc && pv !== pc) {
            messaggio('I prezzi promo sono diversi',
                '«' + codiceDi(v) + '» sta a ' + pv + ' e «' + codiceDi(c) + '» sta a ' + pc + '. ' +
                'Unendole finiscono in una casella sola, e sul volantino il prezzo che si stampa e\' ' +
                'uno: quello di «' + codiceDi(v) + '», che tiene la casella. Se non e\' quello ' +
                'giusto, il prezzo si cambia dalla matita.',
                'UNISCI COMUNQUE', function () { unisciDavvero(v, c); });
            return;
        }
        unisciDavvero(v, c);
    }

    function unisciDavvero(v, c) {
        var gid = (v.idGruppo === null || v.idGruppo === undefined) ? nuovoIdGruppo() : v.idGruppo;
        v.idGruppo = gid;
        var quanti = 0;
        /* I20-1197: chi arriva da un'altra pagina vi lascia una casella vuota. Si ricorda da dove
           viene, per ricompattare anche quella pagina come si fa qui sotto con questa. */
        var paginaDiProvenienza = (c.stato === 0 && c.idPagina !== v.idPagina) ? paginaDi(c.idPagina) : null;
        /* Si prende il gruppo di «c» PRIMA di toccargli il numero: dopo, gruppoDi non lo
           ritroverebbe piu' insieme ai suoi, e i compagni resterebbero indietro - in pagina e
           senza casella, che al salvataggio e' proprio quello che il server rifiuta. */
        gruppoDi(c).forEach(function (x) {
            x.idGruppo = gid;
            x.idPagina = v.idPagina;
            x.stato = v.stato;
            x.posizione = null;        // la casella la tiene v: e' tutto il punto dell'unione
            x.colonne = 1;
            x.righe = 1;
            quanti++;
        });
        var nome = codiceDi(c);
        /* j327: unendo si LIBERANO caselle - le referenze che entrano nel gruppo lasciano la
           loro, perche' il gruppo sta in una casella sola. Quindi anche qui la griglia puo'
           tornare giu'. E' il caso meno evidente dei quattro, ed e' proprio per questo che va
           scritto: a guardare lo schermo sembra che non si sia tolto niente dalla pagina. */
        var paginaUnione = paginaDi(v.idPagina);
        chiudiIBuchi(paginaUnione);
        var tornata = riadattaGiu(paginaUnione);
        if (paginaDiProvenienza) {
            chiudiIBuchi(paginaDiProvenienza);
            riadattaGiu(paginaDiProvenienza);
        }
        segnaModifica();
        disegna();
        disegnaGruppo(v, null);
        var bn = bottoneDi(v);
        if (bn) mettiVicino(document.getElementById('tim_gruppo'), bn);
        avviso('«' + nome + '»' + (quanti > 1 ? ' (gruppo di ' + quanti + ')' : '') +
               (paginaDiProvenienza ? ' e\' arrivata da pagina ' + postoDi(paginaDiProvenienza) + ' ed' : '') +
               ' e\' entrata nella casella ' + v.posizione + ' con «' + v.codice + '»: adesso il ' +
               'gruppo e\' di ' + quanteNelGruppo(v) + ' referenze e occupa una casella sola.' +
               (tornata ? ' La pagina e\' tornata da ' + tornata + '.' : ''));
    }

    /* Stacca una referenza dal gruppo. Michele, sul dove finisce: «Negli elementi sospesi».
       TRE CASI, e il terzo e' quello che poteva far male:
       1. non e' il capogruppo: esce e basta;
       2. e' il capogruppo e nel gruppo restano in due: chi resta prende la casella senza chiedere
          niente, perche' non c'e' un'altra risposta possibile;
       3. e' il capogruppo e restano in tre o piu': la casella e' UNA e bisogna sapere a chi va.
          Michele: «Il timone lo chiede». Se non lo chiedessi e scegliessi io, al salvataggio il
          server avrebbe ragione a lamentarsi (gruppo_senza_capo) o sposterei una referenza in una
          casella che non ha scelto nessuno. */
    function stacca(v, nuovoCapoId) {
        if (!v || !piano || piano.puoScrivere !== true) return;
        var g = gruppoDi(v);
        if (g.length < 2) return;
        var restano = g.filter(function (x) { return x.id !== v.id; });

        if (tieneLaCasella(v)) {
            var nuovo = null;
            if (nuovoCapoId) nuovo = restano.filter(function (x) { return x.id === Number(nuovoCapoId); })[0] || null;
            else if (restano.length === 1) nuovo = restano[0];
            if (!nuovo) { disegnaGruppo(v, v); return; }       // la domanda: chi tiene la casella
            nuovo.posizione = v.posizione;
            nuovo.colonne = v.colonne || 1;
            nuovo.righe = v.righe || 1;
            nuovo.idPagina = v.idPagina;
            nuovo.stato = v.stato;
        }
        // I20-1186: la correzione del gruppo resta al gruppo (passa al nuovo capo); sciolto il gruppo, si perde
        var modificaRestante = modificaDelGruppo(v);
        v.modificaGruppo = null;
        restano.forEach(function (x) { x.modificaGruppo = null; });
        if (restano.length > 1 && modificaRestante) {
            var capoRestante = restano.filter(tieneLaCasella)[0] || restano[0];
            capoRestante.modificaGruppo = modificaRestante;
        }

        // prima si esce dal gruppo, POI si manda in sospeso: mandaA chiama seguiIlCapo, e se la
        // voce fosse ancora nel gruppo si porterebbe dietro tutti gli altri.
        v.idGruppo = null;
        v.colonne = 1;
        v.righe = 1;
        // un gruppo di uno non e' un gruppo: chi resta solo torna una referenza normale
        if (restano.length === 1) restano[0].idGruppo = null;

        var nome = v.codice;
        chiudiGruppo();
        mandaA(v, 3);
        /* IL MIO AVVISO CANCELLA QUELLO DI mandaA (ce n'e' uno per volta), e quello diceva la cosa
           piu' importante: la referenza in sospeso va sistemata. Quindi la frase va ripetuta qui.
           Fino a IST-619 un elemento in sospeso bloccava anche il salvataggio (409
           «elementi_in_sospeso», trovato dal collaudo di j295): adesso il timone si salva lo
           stesso, e dopo il SALVA si avvisa che ci sono prodotti in sospeso. */
        avviso('«' + nome + '» e\' uscita dal gruppo ed e\' in sospeso. Adesso rimettila in pagina ' +
               'dove vuoi, oppure mandala fuori volantino o nel cestino.');
    }

    function chiudiCestino() {
        var q = document.getElementById('tim_cestino');
        if (q) q.remove();
    }

    function apriCestino(bottone, v) {
        chiudiCestino();
        var q = document.createElement('div');
        q.id = 'tim_cestino';
        q.innerHTML =
            '<h5>Togli «' + esc(codiceDi(v)) + '» dal volantino</h5>' +
            '<button type="button" data-s="1">' + ICO_FUORI + '<span>Fuori volantino' +
            '<small>Non va in pagina, ma resta una scelta fatta apposta. Non blocca il salvataggio.</small></span></button>' +
            '<button type="button" class="rossa" data-s="2">' + ICO_CESTINO + '<span>Eliminata' +
            '<small>Non deve piu' + '\' andare sul volantino. Non blocca il salvataggio.</small></span></button>';
        document.body.appendChild(q);

        mettiVicino(q, bottone);

        q.addEventListener('click', function (e) {
            var b = e.target.closest ? e.target.closest('button') : null;
            if (!b) return;
            chiudiCestino();
            mandaA(v, Number(b.dataset.s));
        });
    }

    function chiudiPagine() {
        var q = document.getElementById('tim_pagine');
        if (q) q.remove();
    }

    function apriPagine(bottone, v) {
        chiudiPagine();
        var sua = (piano.pagine || []).filter(function (p) { return p.id === v.idPagina; })[0];
        var q = document.createElement('div');
        q.id = 'tim_pagine';
        // IST-617: nell'ordine del piano e senza le pagine tolte (per gli altri clienti, per numero)
        var ordinate = gestionePagine() ? pagineInOrdine()
            : (piano.pagine || []).slice().sort(function (a, b) { return a.numero - b.numero; });
        var dentro = '<h5>Sposta «' + esc(codiceDi(v)) + '»</h5>' +
                     '<div class="sotto">Arriva in casella 1 e le altre scalano.</div>' +
                     '<div class="vai">manda a pagina' +
                     '<input type="text" inputmode="numeric" maxlength="4" ' +
                     'placeholder="n°" aria-label="numero di pagina">' +
                     '<button type="button" class="ok">vai</button></div>' +
                     '<div class="righe">';
        ordinate.forEach(function (p) {
            var quante = (piano.voci || []).filter(function (x) {
                return x.stato === 0 && x.idPagina === p.id;
            }).length;
            var piena = p.capienza > 0 && quante >= p.capienza;
            var cl = (p.id === v.idPagina ? 'qui' : '') + (piena ? ' piena' : '');
            dentro += '<button type="button" data-p="' + p.id + '" data-n="' + p.numero + '"' +
                      (cl.trim() ? ' class="' + cl.trim() + '"' : '') +
                      (p.id === v.idPagina ? ' disabled' : '') +
                      (piena ? ' title="Pagina piena: la griglia si allarga da sola"' : '') +
                      '>' + postoDi(p) +
                      '<small>' + quante + (p.griglia ? '/' + p.capienza : '') + '</small></button>';
        });
        dentro += '</div>';
        q.innerHTML = dentro;
        document.body.appendChild(q);

        /* si va sulla pagina scritta a mano: e' il modo piu' veloce quando le pagine sono tante,
           perche' chi lavora sa gia' dove vuole mandare la referenza e non la cerca con gli occhi. */
        var campo = q.querySelector('.vai input');
        function vaiScritto() {
            var n = parseInt(campo.value, 10);
            var dest = ordinate.filter(function (p) { return postoDi(p) === n; })[0];
            if (!dest) { campo.value = ''; campo.focus(); return; }
            if (dest.id === v.idPagina) { chiudiPagine(); return; }
            chiudiPagine();
            spostaInPagina(v, dest);
        }
        campo.addEventListener('keydown', function (e) {
            // l'Escape non si tocca: se lo chiudessi io, il gestore generale non troverebbe piu'
            // la finestrella e chiuderebbe tutto il timone
            if (e.key === 'Enter') { e.preventDefault(); vaiScritto(); }
        });
        q.querySelector('.vai button.ok').addEventListener('click', vaiScritto);

        // si apre accanto al bottone, senza uscire dallo schermo
        var r = bottone.getBoundingClientRect();
        var lar = q.offsetWidth, alt = q.offsetHeight;
        q.style.left = Math.max(8, Math.min(window.innerWidth - lar - 8, r.left)) + 'px';
        q.style.top = (r.bottom + alt + 8 < window.innerHeight ? r.bottom + 6 : Math.max(8, r.top - alt - 6)) + 'px';

        /* il riquadro si apre gia' sulla pagina dove la referenza sta adesso, cosi' con 40 pagine
           non si comincia sempre dalla 1. Si sposta solo lui, non la finestra del browser. */
        var righe = q.querySelector('.righe');
        var qui = righe.querySelector('button.qui');
        if (qui && righe.scrollHeight > righe.clientHeight) {
            righe.scrollTop = Math.max(0, qui.offsetTop - (righe.clientHeight / 2) + (qui.offsetHeight / 2));
        }
        // il cursore e' gia' nel campo: si scrive il numero e si preme Invio, senza altri clic
        try { campo.focus({ preventScroll: true }); } catch (e2) { campo.focus(); }

        righe.addEventListener('click', function (e) {
            var b = e.target.closest ? e.target.closest('button') : null;
            if (!b || b.disabled) return;
            var dest = (piano.pagine || []).filter(function (p) { return p.id === Number(b.dataset.p); })[0];
            chiudiPagine();
            spostaInPagina(v, dest);
        });
        if (sua) { /* niente: serviva solo a sapere da dove viene */ }
    }

    /* ================= IST-617: IL PANNELLO DELLE PAGINE DEL MENABO' (solo Coop) =================
       Richiesta del cliente: nel vecchio sistema aggiungevano una pagina per metterci gli elementi
       provvisori, e spostavano le pagine (la ricetta, il dedicato Toscana) per far tornare gli
       specchi. Qui, «come in InDesign»: a menabo' aperto il pannello delle pagine a destra e' questo,
       con le pagine nell'ordine del piano. Chi puo' scrivere aggiunge una pagina dopo quella che sta
       guardando, la toglie, e la sposta trascinandone la miniatura. Le pagine del volantino tolte
       stanno in fondo e si rimettono; una pagina aggiunta tolta sparisce. Tutto resta nella bozza
       finche' non si preme SALVA, come il resto del menabo'. Le miniature sono quelle dell'editor. */
    var panPagine = document.createElement('div');
    panPagine.id = 'tim_pp';
    panPagine.innerHTML =
        '<div class="testa"><span class="tit">PAGINE</span>' +
        '<span class="cmd">' +
        '<button type="button" id="tim_pp_agg" title="Aggiungi una pagina vuota dopo quella che stai guardando">+ PAGINA</button>' +
        '<button type="button" id="tim_pp_tog" class="togli" title="Togli la pagina che stai guardando">TOGLI</button>' +
        '</span><a id="tim_pp_chiudi">CHIUDI</a></div>' +
        '<div class="aiuto" id="tim_pp_aiuto"></div>' +
        '<div class="griglia" id="tim_pp_griglia"></div>';
    document.body.appendChild(panPagine);
    var linguettaPP = document.createElement('button');
    linguettaPP.type = 'button';
    linguettaPP.id = 'tim_pp_riapri';
    linguettaPP.className = 'riapri_pagine';
    linguettaPP.title = 'Mostra le pagine del menabò';
    linguettaPP.innerHTML = '&#8249;';
    document.body.appendChild(linguettaPP);
    document.getElementById('tim_pp_chiudi').addEventListener('click', function () {
        document.body.classList.add('tim_pp_chiuso');
    });
    linguettaPP.addEventListener('click', function () { document.body.classList.remove('tim_pp_chiuso'); });

    function miniaturaPagina(p) {
        if (!p.aggiunta) {
            var im = document.querySelector('.pannello_pagine .cella[data-pagina="' + p.numero + '"] img');
            if (im) return '<img src="' + esc(im.getAttribute('src')) + '" alt="" draggable="false">';
        }
        var forma = (Number(p.larghezza) && Number(p.altezza))
            ? ' style="aspect-ratio: ' + Number(p.larghezza) + ' / ' + Number(p.altezza) + '"' : '';
        return '<div class="bianca"' + forma + '>' + (p.aggiunta ? 'PAGINA<br>AGGIUNTA' : '') + '</div>';
    }

    function disegnaPannelloPagine() {
        var g = document.getElementById('tim_pp_griglia');
        var gp = aperto && gestionePagine();
        document.body.classList.toggle('tim_gp', gp);
        if (!g) return;
        if (!gp) { g.innerHTML = ''; return; }
        var puo = piano.puoScrivere === true;
        var vista = paginaVista();
        var ordine = pagineInOrdine();
        var h = [];
        ordine.forEach(function (p, i) {
            var posto = i + 1;
            h.push('<div class="cella' + (i === 0 ? ' copertina' : '') + (p === vista ? ' scelta' : '') +
                   (p.aggiunta ? ' nuova' : '') + '" data-pag="' + p.id + '"' + (puo ? ' draggable="true"' : '') + '>' +
                   miniaturaPagina(p) +
                   '<div class="did">Pag. ' + posto +
                   (p.aggiunta ? '<span class="era">aggiunta</span>'
                               : (posto !== p.numero ? '<span class="era">era la ' + p.numero + '</span>' : '')) +
                   '</div></div>');
        });
        var tolte = (piano.pagine || []).filter(function (p) { return p.attiva === false && !p.aggiunta; })
            .sort(function (a, b) { return a.numero - b.numero; });
        if (tolte.length) {
            h.push('<div class="tolte">PAGINE TOLTE</div>');
            tolte.forEach(function (p) {
                h.push('<div class="cella tolta" data-pag="' + p.id + '">' + miniaturaPagina(p) +
                       '<div class="did">era la ' + p.numero + '</div>' +
                       (puo ? '<button type="button" class="rimetti" data-rimetti="' + p.id + '">RIMETTI</button>' : '') +
                       '</div>');
            });
        }
        g.innerHTML = h.join('');
        document.getElementById('tim_pp_agg').style.display = puo ? '' : 'none';
        document.getElementById('tim_pp_tog').style.display = puo ? '' : 'none';
        document.getElementById('tim_pp_tog').disabled = !vista || vista.attiva === false || ordine.length <= 1;
        document.getElementById('tim_pp_aiuto').textContent = puo
            ? 'Trascina una pagina per spostarla. + PAGINA e TOGLI lavorano sulla pagina che stai guardando.'
            : 'Le pagine nell\'ordine del menabò.';
    }

    /* Tutte le operazioni rinumerano le pagine attive da 1, nell'ordine nuovo: e' l'ordine che va
       al server. Le tolte stanno a 999, in fondo, come le pagine senza referenze nei filtri. */
    function riordinaPagine(ordine) {
        ordine.forEach(function (p, i) { p.ordine = i + 1; });
    }

    function aggiungiPagina() {
        if (!gestionePagine() || piano.puoScrivere !== true) return;
        var ordine = pagineInOrdine();
        var i = ordine.indexOf(paginaVista());
        if (i < 0) i = ordine.length - 1;
        var numero = 1, id = -1;
        (piano.pagine || []).forEach(function (p) {
            numero = Math.max(numero, p.numero + 1);
            id = Math.min(id, p.id - 1);
        });
        // la misura di una pagina interna del volantino: la copertina puo' essere diversa
        var misura = ordine.filter(function (p) { return !p.aggiunta && Number(p.larghezza) && Number(p.altezza); })
            .sort(function (a, b) { return (a.numero === 1) - (b.numero === 1); })[0] || {};
        var nuova = { id: id, numero: numero, aggiunta: true, attiva: true, ordine: 0, bloccata: false,
                      griglia: null, capienza: 0, righe: 0, colonne: 0, quante: 0, bloccate: 0,
                      larghezza: misura.larghezza || 0, altezza: misura.altezza || 0 };
        piano.pagine.push(nuova);
        ordine.splice(i + 1, 0, nuova);
        riordinaPagine(ordine);
        segnaModifica();
        sistemaFogliAggiunti();
        vaiA(numero);
        avviso('Pagina aggiunta dopo la ' + (i + 1) + ': adesso e\' la ' + (i + 2) +
               '. Ci si mandano le referenze con «sposta a pagina».');
    }

    function togliPagina(p) {
        if (!p || p.attiva === false || !gestionePagine() || piano.puoScrivere !== true) return;
        var ordine = pagineInOrdine();
        if (ordine.length <= 1) { avviso('Il volantino deve avere almeno una pagina.'); return; }
        var posto = ordine.indexOf(p) + 1;
        var quante = (piano.voci || []).filter(function (v) { return v.stato === 0 && v.idPagina === p.id; }).length;
        if (!quante) { togliDavvero(p, posto, 0); return; }
        domanda('Togliere la pagina ' + posto + '?',
            quante === 1
                // IST-619: il sospeso non blocca piu' il salvataggio, ma resta da decidere dove va
                ? 'Sulla pagina c\'e\' 1 referenza: va negli elementi sospesi, e poi va decisa: rimessa in un\'altra pagina, fuori volantino o eliminata.'
                : 'Sulla pagina ci sono ' + quante + ' referenze: vanno negli elementi sospesi, e poi vanno decise: rimesse in altre pagine, fuori volantino o eliminate.',
            [{ testo: 'Togli la pagina', chiaro: true, fai: function () { togliDavvero(p, posto, quante); } },
             { testo: 'Lascia stare', fai: function () { } }]);
    }

    function togliDavvero(p, posto, quante) {
        var ordine = pagineInOrdine();
        var i = ordine.indexOf(p);
        var eraVista = paginaVista() === p;
        // le referenze negli elementi sospesi, gruppi compresi (il capo e chi gli sta dietro)
        (piano.voci || []).forEach(function (v) {
            if (v.stato !== 0 || v.idPagina !== p.id) return;
            v.stato = 3;
            v.idPagina = null;
            v.posizione = null;
            v.colonne = 1;
            v.righe = 1;
        });
        piano.blocchi = (piano.blocchi || []).filter(function (b) { return b.idPagina !== p.id; });
        ordine.splice(i, 1);
        if (p.aggiunta && p.id < 0) {
            piano.pagine = piano.pagine.filter(function (x) { return x !== p; });   // mai salvata: sparisce
        } else {
            p.attiva = false;
            p.ordine = 999;
        }
        riordinaPagine(ordine);
        segnaModifica();
        if (eraVista) {
            sistemaFogliAggiunti();
            vaiA(ordine[Math.min(i, ordine.length - 1)].numero);
        } else {
            disegna();
        }
        avviso('Pagina ' + posto + ' tolta' +
               (quante ? ': ' + (quante === 1 ? 'la sua referenza e\' negli elementi sospesi'
                                              : 'le sue ' + quante + ' referenze sono negli elementi sospesi') : '') +
               (p.aggiunta ? '.' : '. Si rimette dal fondo del pannello delle pagine.'));
    }

    // una pagina del volantino tolta torna dove stava: dopo la pagina del volantino che la precedeva
    function rimettiPagina(p) {
        if (!p || p.attiva !== false || !gestionePagine() || piano.puoScrivere !== true) return;
        var ordine = pagineInOrdine();
        var prima = -1;
        ordine.forEach(function (x, k) { if (!x.aggiunta && x.numero < p.numero) prima = k; });
        p.attiva = true;
        ordine.splice(prima + 1, 0, p);
        riordinaPagine(ordine);
        segnaModifica();
        vaiA(p.numero);
        disegna();
        avviso('La pagina ' + p.numero + ' e\' di nuovo nel volantino: adesso e\' la ' + (prima + 2) + '.');
    }

    function spostaPagina(p, dest, primaDi) {
        if (!p || !dest || p === dest || !gestionePagine() || piano.puoScrivere !== true) return;
        var ordine = pagineInOrdine();
        var da = ordine.indexOf(p);
        ordine.splice(da, 1);
        var a = ordine.indexOf(dest) + (primaDi ? 0 : 1);
        ordine.splice(a, 0, p);
        if (a === da) return;      // rimasta dov'era: niente da segnare
        riordinaPagine(ordine);
        segnaModifica();
        disegna();
        avviso('La pagina' + (p.aggiunta ? ' aggiunta' : ' ' + p.numero) + ' adesso e\' la ' + (a + 1) + '.');
    }

    function paginaDelPannello(el) {
        var c = el && el.closest ? el.closest('#tim_pp .cella') : null;
        return c ? paginaDi(Number(c.dataset.pag)) : null;
    }

    document.getElementById('tim_pp_agg').addEventListener('click', aggiungiPagina);
    document.getElementById('tim_pp_tog').addEventListener('click', function () { togliPagina(paginaVista()); });
    var griglaPP = document.getElementById('tim_pp_griglia');
    griglaPP.addEventListener('click', function (e) {
        var r = e.target.closest ? e.target.closest('[data-rimetti]') : null;
        if (r) { rimettiPagina(paginaDi(Number(r.dataset.rimetti))); return; }
        var p = paginaDelPannello(e.target);
        if (p && p.attiva !== false) vaiA(p.numero);
    });

    /* Il trascinamento: la miniatura si lascia prima o dopo un'altra, a seconda della meta' su cui
       sta il mouse; la riga blu dice dove andra'. Ha i suoi gestori sul pannello e non tocca quelli
       delle caselle, che senza una referenza trascinata non fanno niente. */
    var paginaTrascinata = null;
    function spegniIns() {
        griglaPP.querySelectorAll('.ins_prima, .ins_dopo').forEach(function (c) {
            c.classList.remove('ins_prima'); c.classList.remove('ins_dopo');
        });
    }
    function bersaglioPagina(e) {
        if (!paginaTrascinata) return null;
        var c = e.target && e.target.closest ? e.target.closest('#tim_pp .cella') : null;
        if (!c || c.classList.contains('tolta')) return null;
        var dest = paginaDi(Number(c.dataset.pag));
        if (!dest || dest === paginaTrascinata) return null;
        var r = c.getBoundingClientRect();
        return { cella: c, dest: dest, prima: e.clientX < r.left + r.width / 2 };
    }
    griglaPP.addEventListener('dragstart', function (e) {
        var p = paginaDelPannello(e.target);
        if (!p || p.attiva === false || piano.puoScrivere !== true) return;
        paginaTrascinata = p;
        e.target.closest('.cella').classList.add('trascinata');
        try {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', 'pagina ' + p.id);
        } catch (x) { }
    });
    griglaPP.addEventListener('dragover', function (e) {
        var b = bersaglioPagina(e);
        spegniIns();
        if (!b) return;
        e.preventDefault();
        try { e.dataTransfer.dropEffect = 'move'; } catch (x) { }
        b.cella.classList.add(b.prima ? 'ins_prima' : 'ins_dopo');
    });
    griglaPP.addEventListener('drop', function (e) {
        var b = bersaglioPagina(e);
        var p = paginaTrascinata;
        spegniIns();
        paginaTrascinata = null;
        if (!b) return;
        e.preventDefault();
        spostaPagina(p, b.dest, b.prima);
    });
    griglaPP.addEventListener('dragend', function () {
        paginaTrascinata = null;
        spegniIns();
        griglaPP.querySelectorAll('.trascinata').forEach(function (c) { c.classList.remove('trascinata'); });
    });

    /* il menu a tendina del numerino: scegliere una casella e' come trascinarci sopra */
    document.addEventListener('change', function (e) {
        var sel = e.target;
        if (!aperto || !sel || sel.tagName !== 'SELECT' || !sel.closest('.tim_casella')) return;
        var v = vocePerId(Number(sel.dataset.voce));
        if (!v || piano.puoScrivere !== true) return;
        var arrivo = Number(sel.value);
        var pagina = (piano.pagine || []).filter(function (p) { return p.id === v.idPagina; })[0];
        if (!pagina || !arrivo || arrivo === v.posizione) return;
        // j280: sulla casella bloccata non ci si va nemmeno dal numerino
        if (bloccoIn(pagina.id, arrivo)) {
            disegna();
            avviso('La casella ' + arrivo + ' e\' bloccata: li\' non va nessuna referenza.');
            return;
        }
        var occupata = (piano.voci || []).some(function (x) {
            return x.stato === 0 && x.idPagina === pagina.id && x.id !== v.id && x.posizione === arrivo;
        });
        sposta(v, { tipo: occupata ? 'piena' : 'vuota', pos: arrivo, pagina: pagina });
    });

    document.addEventListener('click', function (e) {
        var puo = aperto && piano && piano.puoScrivere === true;
        var q = e.target && e.target.closest ? e.target : null;
        if (!q) return;

        var b = q.closest('.tim_casella .cmd button.vaipag');
        if (b) { if (puo) { var v1 = vocePerId(Number(b.dataset.voce)); if (v1) apriPagine(b, v1); }
                 e.stopPropagation(); return; }

        var bs = q.closest('.tim_casella .cmd button.pausa');
        if (bs) { if (puo) mandaA(vocePerId(Number(bs.dataset.voce)), 3); e.stopPropagation(); return; }

        var bc = q.closest('.tim_casella .cmd button.cestino');
        if (bc) { if (puo) { var v2 = vocePerId(Number(bc.dataset.voce)); if (v2) apriCestino(bc, v2); }
                  e.stopPropagation(); return; }

        /* j295 - l'elenco delle referenze del gruppo. Aprirlo non cambia niente, quindi lo puo'
           fare anche chi guarda: e' dentro l'elenco che lo strappo si spegne in sola lettura. */
        var bg2 = q.closest('.tim_casella .cmd button.graffetta');
        if (bg2) {
            var vg = vocePerId(Number(bg2.dataset.voce));
            if (vg) apriGruppo(bg2, vg);
            e.stopPropagation(); return;
        }

        var bst = q.closest('#tim_gruppo button[data-stacca]');
        if (bst) {
            if (puo) stacca(vocePerId(Number(bst.dataset.stacca)), null);
            e.stopPropagation(); return;
        }

        var bnc = q.closest('#tim_gruppo button[data-nuovocapo]');
        if (bnc) {
            var qg = document.getElementById('tim_gruppo');
            var vv = qg ? vocePerId(Number(qg.dataset.voce)) : null;
            if (puo && vv) stacca(vv, bnc.dataset.nuovocapo);
            e.stopPropagation(); return;
        }

        var bla = q.closest('#tim_gruppo button[data-lascia]');
        if (bla) { chiudiGruppo(); e.stopPropagation(); return; }

        /* j296 - unisci: la referenza scelta entra nella casella di questa. */
        var bun = q.closest('#tim_gruppo button[data-unisci]');
        if (bun) {
            var qg2 = document.getElementById('tim_gruppo');
            var vt = qg2 ? vocePerId(Number(qg2.dataset.voce)) : null;
            if (puo && vt) unisci(vt, vocePerId(Number(bun.dataset.unisci)));
            e.stopPropagation(); return;
        }

        /* j294 - il pulsantino che copia il codice del gruppo. Non passa da «puo»: copiare non
           cambia niente, quindi lo puo' fare anche chi il timone lo guarda e basta. */
        var bcp2 = q.closest('.tim_casella .cod button.copia');
        if (bcp2) {
            var v5 = vocePerId(Number(bcp2.dataset.voce));
            var testo5 = v5 ? codiceDi(v5) : '';
            if (testo5 && negliAppunti(testo5)) {
                // il segno di spunta per un attimo, poi torna il foglietto: si vede che e' andata
                bcp2.classList.add('fatto');
                bcp2.innerHTML = ICO_FATTO;
                setTimeout(function () {
                    bcp2.classList.remove('fatto');
                    bcp2.innerHTML = ICO_COPIA;
                }, 1400);
                avviso('Codice copiato: ' + testo5);
            } else {
                avviso('Il codice non si e\' potuto copiare. E\' questo, da copiare a mano: ' + testo5);
            }
            e.stopPropagation(); return;
        }

        /* j286 - la matita: apre la scheda dell'Edit avanzato. Non passa da «puo»: i permessi di
           quella scheda sono suoi e valgono anche quando il timone e' in sola lettura. */
        var bm = q.closest('.tim_casella .cmd button.matita');
        if (bm) {
            apriSchedaBox(vocePerId(Number(bm.dataset.voce)));
            e.stopPropagation(); return;
        }

        /* j280 - le tre strade per bloccare una casella, e quella per liberarla */
        var bd2 = q.closest('.tim_casella .cmd button.divieto');
        if (bd2) {
            if (puo) {
                var v4 = vocePerId(Number(bd2.dataset.voce));
                var pg4 = v4 ? paginaDi(v4.idPagina) : null;
                if (v4 && pg4 && v4.posizione) bloccaCasella(pg4, v4.posizione);
            }
            e.stopPropagation(); return;
        }

        var bb = q.closest('.tim_cella .blocca');
        if (bb) {
            if (puo) bloccaCasella(paginaDi(Number(bb.dataset.pag)), Number(bb.dataset.k));
            e.stopPropagation(); return;
        }

        var bx = q.closest('.tim_bloccata .libera');
        if (bx) {
            if (puo) liberaCasella(Number(bx.dataset.pag), Number(bx.dataset.k));
            e.stopPropagation(); return;
        }

        // dai pannelli si rimette in pagina: si sceglie quale, e arriva in casella 1
        var br = q.closest('.tim_pan .voce .rimetti_qui');
        if (br) { if (puo) { var v3 = vocePerId(Number(br.dataset.voce)); if (v3) apriPagine(br, v3); }
                  e.stopPropagation(); return; }

        // un clic fuori chiude le finestrelle
        if (document.getElementById('tim_pagine') && !q.closest('#tim_pagine')) chiudiPagine();
        if (document.getElementById('tim_cestino') && !q.closest('#tim_cestino')) chiudiCestino();
        if (document.getElementById('tim_gruppo') && !q.closest('#tim_gruppo')
            && !q.closest('.tim_casella .cmd button.gruppo')) chiudiGruppo();
    });

    /* ---------- ALLARGARE UNA REFERENZA (j275) ----------
       Michele, 28/09: una referenza deve poter prendere piu' di un posto, in larghezza o in
       altezza, «sempre rispettando la grandezza della griglia». E allargandola, le altre scalano.

       DUE COSE DA SAPERE, e la seconda e' un difetto che ho introdotto io in j269.

       1. La casella si conta PER RIGHE: in una griglia da 2 colonne la casella 3 e' la prima
          della seconda riga, in una da 3 colonne e' l'ultima della prima. Quindi il NUMERO della
          casella vuol dire cose diverse a seconda di quante colonne ha la griglia. Ogni volta che
          la griglia cambia bisogna tenere la posizione VERA (riga e colonna) e ricalcolare il
          numero. In j269, cambiando griglia da solo perche' la pagina era piena, questo non lo
          facevo: se la griglia nuova aveva un numero di colonne diverso, tutte le referenze di
          quella pagina finivano altrove senza che nessuno le avesse toccate. Qui e' sistemato, e
          spostaInPagina passa dalla stessa strada.

       2. Le griglie non crescono in modo ordinato: dalla 2x4 (2 colonne, 4 righe) alla 3x3 si
          guadagna una colonna ma si PERDE una riga. Quindi non basta cercare una griglia con piu'
          posti: ci vogliono abbastanza colonne E abbastanza righe E abbastanza posti.

       Come si fa scalare: si prova la griglia di adesso; se non basta si provano, dalla piu'
       piccola alla piu' grande, quelle che potrebbero bastare. Per ognuna: la referenza allargata
       si prende il suo rettangolo, chi non e' toccato resta dov'e', e chi e' stato scacciato va
       nella prima casella libera dove ci sta. Si tiene la prima griglia in cui non resta fuori
       nessuno. Se non ce n'e' nessuna, si prende comunque la migliore e chi resta fuori va in
       sospeso - che e' esattamente quello che dice la specifica (6.2). */

    /* ---------- BLOCCARE E LIBERARE UNA CASELLA (j280) ----------
       Se la casella e' gia' occupata da una referenza, quella SCORRE: va nella prima casella
       buona dopo e le altre scalano dietro di lei (scelta di Michele, 28/09). Se non c'e' piu'
       dove scorrere, si passa da soli alla griglia piu' piccola che basti - la stessa regola che
       vale gia' quando si sposta una referenza su una pagina piena. Se non basta nemmeno quella,
       non si fa niente e si dice perche'. */
    function bloccaCasella(pagina, posizione) {
        if (!piano || piano.puoScrivere !== true || !pagina || !posizione) return;
        var g = grigliaDi(pagina);
        if (!g) {
            messaggio('Prima la griglia',
                'Per bloccare una casella la pagina deve avere una griglia: senza griglia le ' +
                'caselle non ci sono.');
            return;
        }
        if (posizione > g.posti) return;
        if (bloccoIn(pagina.id, posizione)) return;       // gia' bloccata, non si fa niente

        var dentro = vociInPagina(pagina.id);
        var bl = blocchiDi(pagina.id);
        var prese = celleOccupate(dentro, g);
        var sopra = dentro.filter(function (x) { return x.posizione === posizione; })[0] || null;

        // una referenza ALLARGATA sopra la casella: non la si fa scorrere, sarebbe un disastro
        if (prese[posizione] && (!sopra || (sopra.colonne || 1) > 1 || (sopra.righe || 1) > 1)) {
            messaggio('C\'e\' una referenza allargata',
                'La casella ' + posizione + ' e\' presa da una referenza che ne occupa piu\' di una. ' +
                'Prima va ristretta o spostata, poi la casella si puo\' bloccare.');
            return;
        }

        var cambiata = null;
        if (sopra && !infilaIn(dentro, bl, g, posizione)) {
            /* non c'e' dove farle scorrere: si cerca la griglia piu' piccola che basti, come si fa
               gia' quando arriva una referenza su una pagina piena */
            var serveCol = g.colonne, serveRig = g.righe;
            /* j326 - ERA QUI IL DIFETTO CHE MICHELE HA TROVATO IL 02/10. Il conto diceva
                   area = somma di TUTTE le voci della pagina + le bloccate + 1
               e contava anche i compagni di gruppo, che non occupano nessuna casella. Sulla sua
               pagina 4 - 6 caselle occupate, 16 referenze - chiedeva 17 posti invece di 7, e
               l'unica griglia con 17 posti e' la 5x4: ecco la «5x4 a caso». Adesso il conto e'
               quello di postiCheServono, lo stesso per tutti e tre i punti. */
            var area = postiCheServono(dentro, bl, 1);
            dentro.concat(bl).forEach(function (x) {
                if (!x.posizione) return;
                var q = x.posizione - 1;
                serveCol = Math.max(serveCol, (q % g.colonne) + Math.max(1, x.colonne || 1));
                serveRig = Math.max(serveRig, Math.floor(q / g.colonne) + Math.max(1, x.righe || 1));
            });
            var nuova = (piano.griglieAmmesse || []).filter(function (x) {
                return x.colonne >= serveCol && x.righe >= serveRig && x.posti >= area;
            })[0];
            if (!nuova) {
                messaggio('Non c\'e\' dove farla scorrere',
                    'La pagina ' + postoDi(pagina) + ' e\' piena e non c\'e\' nessuna griglia piu\' ' +
                    'grande fra quelle a sistema. Va prima tolta una referenza da questa pagina.');
                return;
            }
            cambiata = g.nome + ' a ' + nuova.nome;
            rifaiPosizioni(dentro.concat(bl), g, nuova);
            posizione = rifaiUna(posizione, g, nuova);
            pagina.griglia = nuova.nome;
            pagina.righe = nuova.righe;
            pagina.colonne = nuova.colonne;
            pagina.capienza = nuova.posti;
            g = nuova;
            if (!infilaIn(dentro, bl, g, posizione)) {
                messaggio('Non c\'e\' dove farla scorrere',
                    'Anche con la ' + g.nome + ' non si riesce a far scorrere le referenze di ' +
                    'questa pagina. Va prima tolto qualcosa.');
                return;
            }
        }

        piano.blocchi.push({ id: 'b' + (++contaBlocchi), idPagina: pagina.id, posizione: posizione,
                             colonne: 1, righe: 1, bloccata: true });
        segnaModifica();
        disegna();
        avviso('Casella ' + posizione + ' di pagina ' + postoDi(pagina) + ' bloccata' +
               (sopra ? ': «' + codiceDi(sopra) + '» e\' scorsa di una posizione' : '') +
               (cambiata ? '. La pagina e\' passata da ' + cambiata : '.'));
    }

    /* il numero di una casella cambia significato quando cambiano le colonne: qui si ricalcola
       per un numero solo (rifaiPosizioni lo fa per una lista) */
    function rifaiUna(posizione, gv, gn) {
        if (!gv || !gn || gv.colonne === gn.colonne || !posizione) return posizione;
        var i = posizione - 1;
        return Math.floor(i / gv.colonne) * gn.colonne + (i % gv.colonne) + 1;
    }

    function liberaCasella(idPagina, posizione) {
        if (!piano || piano.puoScrivere !== true) return;
        var b = bloccoIn(idPagina, posizione);
        if (!b) return;
        piano.blocchi = piano.blocchi.filter(function (x) { return x !== b; });
        var pag = paginaDi(idPagina);
        /* j327 - LA RICHIESTA DI MICHELE: «se io ho 6 referenze impaginate in una griglia 2x3 e
           aggiungo il blocco su una casella giustamente lui mi mette una 2x4, ma se io tolgo il
           blocco allora la griglia deve tornare una 2x3». Bloccare e sbloccare sono la stessa
           operazione nei due versi, e la griglia deve seguire in entrambi. */
        var scalate = chiudiIBuchi(pag);
        var tornata = riadattaGiu(pag);
        segnaModifica();
        disegna();
        avviso('Casella ' + posizione + (pag ? ' di pagina ' + postoDi(pag) : '') + ' liberata' +
               (scalate ? ': ' + scalate + (scalate === 1 ? ' referenza e\' scalata indietro'
                                                          : ' referenze sono scalate indietro') : '') +
               (tornata ? '. La pagina e\' tornata da ' + tornata : '.'));
    }

    /* ---------- LA MATITA: LA SCHEDA DELL'EDIT AVANZATO (j286) ----------
       La scheda non si rifa': e' quella che c'e' nell'editor da j200/j206, con descrizione, foto,
       loghi, prezzi, azioni e propagazioni. Il timone la apre sul box vero della referenza
       (v.idElemento, che il piano porta da sempre) attraverso l'unico gancio esposto dalla vista.

       PERCHE' SERVE UN GANCIO: tutto lo script di Dettaglio.cshtml sta dentro un involucro
       `(function () { ... })()`, e timone.js viene caricato dopo. Da qui apri() non si vede
       nemmeno. Quindi in fondo a quell'involucro c'e' UNA riga in piu' - additiva, non cambia
       niente di quello che c'era - che espone window.correggo4.schedaBox.

       PERMESSI: non li decide il timone. Li decide la scheda, che li ha giusti dal primo giorno -
       il Marketing salva e annulla, l'Agenzia conferma - e il server rifiuta comunque quello che
       non si puo' fare. Il Category il timone non lo vede nemmeno (403).

       PRIMA SI SALVA IL TIMONE: scelta di Michele (29/09). La scheda scrive in banca dati appena
       si preme il suo bottone, mentre gli spostamenti del timone restano nel browser fino al
       SALVA. Mescolare le due cose vuol dire che al primo ricaricamento della pagina uno si
       ritrova la correzione salvata e gli spostamenti persi, senza capire perche'. */
    function apriSchedaBox(v) {
        if (!v || !v.idElemento) return;

        var gancio = window.correggo4 && window.correggo4.schedaBox;
        if (!gancio || typeof gancio.apri !== 'function') {
            messaggio('Scheda non disponibile',
                'Questa pagina non espone la scheda dell\'Edit avanzato. Va ricaricata; se il ' +
                'problema resta, la vista del volantino e' + '\' piu\' vecchia del timone.');
            return;
        }

        /* I20-1186: su un gruppo del timone la scheda si apre in modalita' timone, sul box di chi tiene
           la casella e con le referenze di tutto il gruppo. Non scrive niente sul server: SALVA della
           scheda mette la correzione nella bozza del timone, che parte col SALVA del timone. Per
           questo qui non serve salvare prima il timone: le due cose stanno nella stessa bozza. */
        if (eGruppoDelTimone(v)) {
            var capo = capoDi(v);
            var esitoGruppo = gancio.apri(capo.idElemento || v.idElemento, {
                gruppo: boxDelGruppo(v),
                codici: codiceDi(v),
                modifica: modificaDelGruppo(v),
                modificabile: !!(piano && piano.puoScrivere === true),
                salva: function (modifica) {
                    scriviModificaDelGruppo(v, modifica);
                    segnaModifica();
                }
            });
            if (esitoGruppo === 'fuori_policy') {
                messaggio('Non e\' fra i tuoi prodotti',
                    '«' + codiceDi(v) + '» non e\' fra i prodotti che puoi correggere.');
                return;
            }
            if (esitoGruppo !== 'ok') {
                messaggio('Scheda non disponibile',
                    'Non si e\' trovato il prodotto di «' + codiceDi(v) + '» in questa pagina: ' +
                    'puo\' capitare se il volantino e\' stato riesportato dopo l\'apertura del timone.');
                return;
            }
            soloLaReferenza(capo.idElemento ? capo : v);
            return;
        }

        if (modifiche > 0) {
            messaggio('Prima salva il timone',
                'Hai ' + modifiche + (modifiche === 1 ? ' modifica' : ' modifiche') + ' non ancora ' +
                'salvate nel timone. La correzione della scheda invece si salva subito: se le due ' +
                'cose si mescolano, al primo ricaricamento della pagina ti ritrovi la correzione ' +
                'salvata e gli spostamenti persi. Salva il timone e poi riapri la matita.',
                'SALVA IL TIMONE', function () { salva(); });
            return;
        }

        var esito = gancio.apri(v.idElemento);
        if (esito === 'fuori_policy') {
            messaggio('Non e\' fra i tuoi prodotti',
                '«' + codiceDi(v) + '» non e\' fra i prodotti che puoi correggere.');
            return;
        }
        if (esito !== 'ok') {
            messaggio('Scheda non disponibile',
                'Non si e\' trovato il prodotto di «' + codiceDi(v) + '» in questa pagina: ' +
                'puo\' capitare se il volantino e\' stato riesportato dopo l\'apertura del timone.');
            return;
        }
        soloLaReferenza(v);
    }

    /* ---------- NEL RITAGLIO SI VEDE SOLO LA REFERENZA (j288) ----------
       Michele, 29/09: «no così non va bene.. il focus deve essere solo sulla referenza.. qui si
       vedono 3 referenze.. così si fa casino».

       Com'e' fatto il ritaglio della scheda: la pagina intera viene rimpicciolita quel tanto che
       basta perche' il prodotto ci stia TUTTO dentro il riquadro, e poi spostata per centrarlo.
       Ma il riquadro e il prodotto hanno forme diverse: quello che resta ai lati (o sopra e sotto)
       si riempie con la pagina vera, cioe' con i prodotti vicini. Piu' il riquadro e' grande
       rispetto al prodotto, piu' vicini si vedono - e col rimpicciolimento di j287 il riquadro e'
       diventato un terzo piu' grande, quindi da uno o due se ne vedevano tre.

       Qui NON si rifa' il ritaglio: si coprono i lati. Quattro pannelli grigi, tutti attorno al
       rettangolo del prodotto, e quel rettangolo si calcola con lo stesso conto che fa l'editor
       (la scala e' il minimo fra larghezza e altezza disponibili). Cosi' dentro resta tutto quello
       che c'era - la foto, e anche le ombre rosse e verdi che segnano i pezzi corretti - e fuori
       non si vede piu' niente.

       Tutto vive sotto body.tim_on: appena il timone si chiude, i pannelli spariscono da soli e
       la scheda dell'editor torna esattamente come prima. */
    function soloLaReferenza(v) {
        var cont = document.getElementById('mRitaglio');
        if (!cont || !v) return;

        var vecchi = cont.querySelectorAll('.tim_copri');
        for (var k = 0; k < vecchi.length; k++) vecchi[k].remove();

        var vw = Number(v.w), vh = Number(v.h);
        cont.style.width = '';
        cont.style.height = '';
        var lc = cont.clientWidth, hc = cont.clientHeight;
        if (!vw || !vh || !lc || !hc) return;

        // il riquadro dove l'editor ha messo il prodotto: stesso conto suo
        var s = Math.min(lc / vw, hc / vh);
        var lp = vw * s, ap = vh * s;

        /* PRIMA COSA, ed e' quella che risolve: il riquadro si restringe alla FORMA DEL PRODOTTO.
           Cosi' non resta piu' spazio da riempire con la pagina, i vicini non ci entrano
           nemmeno, e quello che si risparmia in altezza lo guadagna l'elenco dei loghi che sta
           sotto - che era il problema di j287. Il riquadro non cresce mai: si restringe e basta. */
        var orig = (piano.pagine || []).filter(function (p) { return p.numero === v.paginaOrigine; })[0];
        var pagW = orig ? Number(orig.larghezza) : 0, pagH = orig ? Number(orig.altezza) : 0;
        var im = document.getElementById('mRitaglioImg');
        if (pagW && pagH && im && im.getAttribute('src')) {
            cont.style.width = lp + 'px';
            cont.style.height = ap + 'px';
            // rifatto il riquadro, la pagina va rimessa a posto con lo stesso conto dell'editor,
            // ma senza piu' il centramento: adesso il prodotto riempie il riquadro esatto
            im.style.width = (pagW * s) + 'px';
            im.style.height = (pagH * s) + 'px';
            im.style.left = (-Number(v.x) * s) + 'px';
            im.style.top = (-Number(v.y) * s) + 'px';
            lc = cont.clientWidth; hc = cont.clientHeight;
        }

        /* SECONDA COSA, la cintura di sicurezza: se per un arrotondamento o per un bordo il
           riquadro resta un filo piu' grande del prodotto, ai lati si vedrebbe una striscia del
           vicino. I quattro pannelli la coprono. Quando il conto e' esatto sono di misura zero e
           non vengono nemmeno creati. */
        var x0 = Math.max(0, (lc - lp) / 2), y0 = Math.max(0, (hc - ap) / 2);

        // i pannelli si appendono dentro il riquadro: se non e' posizionato, lo si posiziona -
        // controllando com'e' davvero invece di dare per scontato com'e' scritto nel foglio di stile
        if (window.getComputedStyle(cont).position === 'static') cont.style.position = 'relative';

        function copri(sin, su, lar, alt) {
            if (lar <= 0.5 || alt <= 0.5) return;
            var d = document.createElement('div');
            d.className = 'tim_copri';
            d.style.left = sin + 'px';
            d.style.top = su + 'px';
            d.style.width = lar + 'px';
            d.style.height = alt + 'px';
            cont.appendChild(d);
        }
        copri(0, 0, lc, y0);                          // sopra
        copri(0, y0 + ap, lc, hc - (y0 + ap));        // sotto
        copri(0, y0, x0, ap);                         // a sinistra
        copri(x0 + lp, y0, lc - (x0 + lp), ap);       // a destra
    }

    function paginaDi(idPagina) {
        return (piano.pagine || []).filter(function (p) { return p.id === idPagina; })[0] || null;
    }

    function vociInPagina(idPagina) {
        return (piano.voci || []).filter(function (v) {
            return v.stato === 0 && v.idPagina === idPagina;
        });
    }

    /* Prova a sistemare tutte le voci di una pagina dentro la griglia "gn", partendo dalle
       posizioni che hanno nella griglia "gv" e dando a "v" la misura nuova.
       Restituisce { posizioni, sospesi } oppure null se nemmeno la referenza allargata ci sta. */
    function provaSistemare(v, col, rig, gv, gn, dentro, bl) {
        function coord(p, g) { var i = p - 1; return { r: Math.floor(i / g.colonne), c: i % g.colonne }; }
        function numero(r, c, g) { return r * g.colonne + c + 1; }

        var mappa = new Array(gn.posti);
        for (var k = 0; k < mappa.length; k++) mappa[k] = 0;

        function ciSta(r0, c0, cc, rr) {
            if (c0 < 0 || r0 < 0 || c0 + cc > gn.colonne || r0 + rr > gn.righe) return false;
            for (var r = r0; r < r0 + rr; r++)
                for (var c = c0; c < c0 + cc; c++)
                    if (mappa[r * gn.colonne + c]) return false;
            return true;
        }
        function scrivi(id, r0, c0, cc, rr) {
            for (var r = r0; r < r0 + rr; r++)
                for (var c = c0; c < c0 + cc; c++) mappa[r * gn.colonne + c] = id;
        }

        var posizioni = {};

        /* 0) LE CASELLE BLOCCATE PRIME DI TUTTO (j280). Non si spostano mai da sole: tengono la
           loro riga e la loro colonna, e il numero si ricalcola nella griglia nuova. Se una non
           ci sta piu', questa griglia non va bene e si restituisce null: meglio scartarla che
           spostare il divieto sotto il naso dell'utente. */
        (bl || []).forEach(function (b) {
            if (posizioni === null || !b.posizione) return;
            var pb = coord(b.posizione, gv);
            if (!ciSta(pb.r, pb.c, 1, 1)) { posizioni = null; return; }
            scrivi(b.id, pb.r, pb.c, 1, 1);
            posizioni[b.id] = numero(pb.r, pb.c, gn);
        });
        if (posizioni === null) return null;

        // 1) la referenza allargata: resta dov'e', con la misura nuova.
        //    v puo' essere null: vuol dire che non si sta ridimensionando niente, si sta solo
        //    provando a far stare la pagina in un'altra griglia.
        if (v) {
            if (!v.posizione) return null;
            var pv = coord(v.posizione, gv);
            if (!ciSta(pv.r, pv.c, col, rig)) return null;
            scrivi(v.id, pv.r, pv.c, col, rig);
            posizioni[v.id] = numero(pv.r, pv.c, gn);
        }

        // 2) chi non e' toccato resta dov'e'
        var scacciati = [];
        dentro.forEach(function (x) {
            if ((v && x.id === v.id) || !x.posizione) return;
            var q = coord(x.posizione, gv);
            var cc = Math.max(1, x.colonne || 1), rr = Math.max(1, x.righe || 1);
            if (ciSta(q.r, q.c, cc, rr)) {
                scrivi(x.id, q.r, q.c, cc, rr);
                posizioni[x.id] = numero(q.r, q.c, gn);
            } else {
                scacciati.push(x);
            }
        });

        // 3) gli scacciati vanno nella prima casella libera dove ci stanno, nell'ordine che avevano
        var sospesi = [];
        scacciati.sort(function (a, b) { return (a.posizione || 0) - (b.posizione || 0); });
        scacciati.forEach(function (x) {
            var cc = Math.max(1, x.colonne || 1), rr = Math.max(1, x.righe || 1);
            for (var r = 0; r <= gn.righe - rr; r++) {
                for (var c = 0; c <= gn.colonne - cc; c++) {
                    if (ciSta(r, c, cc, rr)) {
                        scrivi(x.id, r, c, cc, rr);
                        posizioni[x.id] = numero(r, c, gn);
                        return;
                    }
                }
            }
            sospesi.push(x);
        });

        return { posizioni: posizioni, sospesi: sospesi };
    }

    function allarga(v, dcol, drig) {
        if (!piano || piano.puoScrivere !== true || !v || v.stato !== 0) return;
        var pagina = paginaDi(v.idPagina);
        if (!pagina) return;
        var g = grigliaDi(pagina);
        if (!g) { messaggio('Prima la griglia', 'Per allargare una referenza la pagina deve avere una griglia.'); return; }

        var col = Math.max(1, (v.colonne || 1) + dcol);
        var rig = Math.max(1, (v.righe || 1) + drig);
        if (col === (v.colonne || 1) && rig === (v.righe || 1)) return;

        var dentro = vociInPagina(pagina.id);
        // j280: le caselle bloccate occupano posto anche loro, sia nel conto dell'area sia in
        // quello di quanta griglia serve
        var bl = blocchiDi(pagina.id);

        /* IST-623: PRIMA LE CASELLE LIBERE ACCANTO. Allargando, la referenza cresceva solo a destra (e
           in basso) dalla sua casella in alto a sinistra: nell'ultima colonna di una 3x3, con le caselle
           a sinistra libere, la pagina passava alla 4x4 e restavano tre caselle vuote. Adesso si prova,
           nella griglia di adesso e senza muovere nessun altro, prima a crescere da dove cresceva
           sempre, poi dalla parte opposta (la casella della referenza torna indietro di quanto cresce).
           Solo se nessuna delle due va, si fa come prima: si spingono le vicine o si cambia griglia. */
        var crescendo = col >= (v.colonne || 1) && rig >= (v.righe || 1);
        var accanto = null;
        if (crescendo && v.posizione) {
            var i0 = v.posizione - 1, c0 = i0 % g.colonne, r0 = Math.floor(i0 / g.colonne);
            [[0, 0], [col - (v.colonne || 1), rig - (v.righe || 1)]].some(function (indietro) {
                var c = c0 - indietro[0], r = r0 - indietro[1];
                if (c < 0 || r < 0) return false;
                var e = provaSistemare({ id: v.id, posizione: r * g.colonne + c + 1 }, col, rig, g, g, dentro, bl);
                if (!e || e.sospesi.length) return false;
                var fermi = dentro.concat(bl).every(function (x) {
                    return x.id === v.id || !x.posizione || e.posizioni[x.id] === x.posizione;
                });
                if (fermi) accanto = e;
                return fermi;
            });
        }

        /* j326: anche qui il conto era sbagliato nello stesso modo - sommava tutte le voci della
           pagina, compagni di gruppo compresi. Allargare una referenza su una pagina con dei
           gruppi faceva saltare la griglia molto piu' in alto del necessario, esattamente come
           bloccare una casella. Adesso il conto e' uno solo: postiCheServono, con la referenza
           che si sta allargando contata con la misura NUOVA. */
        var area = postiCheServono(dentro, bl, 0, { id: v.id, colonne: col, righe: rig });

        /* Quanto serve DAVVERO, guardando le referenze una per una - non la griglia di adesso.
           Michele (28/09): «se uno allarga di troppo e poi rimpicciolisce, rimetti subito la
           griglia di prima». Se qui si usasse la griglia attuale come pavimento, una volta
           cresciuta non si potrebbe piu' tornare indietro. */
        var serveCol = 1, serveRig = 1;
        dentro.concat(bl).forEach(function (x) {
            if (!x.posizione) return;
            var cc = x.id === v.id ? col : Math.max(1, x.colonne || 1);
            var rr = x.id === v.id ? rig : Math.max(1, x.righe || 1);
            var q = x.posizione - 1;
            serveCol = Math.max(serveCol, (q % g.colonne) + cc);
            serveRig = Math.max(serveRig, Math.floor(q / g.colonne) + rr);
        });

        /* Piu' in giu' della griglia "di base" non si scende da soli: quella e' la griglia che ha
           scelto l'utente, o quella indovinata dall'impaginato all'apertura. Si sale se serve, si
           torna fin li' e ci si ferma. */
        // IST-673: la griglia di base si cerca fra tutte, potrebbe essere fuori dall'elenco dell'area
        var base = grigliaPerNome(pagina.grigliaBase);
        var pavimento = base ? base.posti : 0;

        // le griglie che potrebbero bastare, dalla piu' piccola alla piu' grande
        var candidate = (piano.griglieAmmesse || []).filter(function (x) {
            return x.colonne >= serveCol && x.righe >= serveRig && x.posti >= area && x.posti >= pavimento;
        });
        // se non ne basta nessuna col pavimento, si lascia perdere il pavimento
        if (!candidate.length) {
            candidate = (piano.griglieAmmesse || []).filter(function (x) {
                return x.colonne >= serveCol && x.righe >= serveRig && x.posti >= area;
            });
        }

        var scelta = accanto ? g : null, esito = accanto;
        for (var k = 0; !accanto && k < candidate.length; k++) {
            var e = provaSistemare(v, col, rig, g, candidate[k], dentro, bl);
            if (!e) continue;
            if (!scelta || e.sospesi.length < esito.sospesi.length) { scelta = candidate[k]; esito = e; }
            if (e.sospesi.length === 0) break;
        }

        if (!scelta) {
            messaggio('Non ci sta',
                'Allargando «' + codiceDi(v) + '» a ' + col + ' per ' + rig +
                ' non si riesce a sistemare la pagina con nessuna delle griglie a sistema. ' +
                'Va prima tolto qualcosa da questa pagina.');
            return;
        }

        // si applica: prima la griglia (che cambia il significato dei numeri), poi le posizioni
        var cambiata = scelta.nome !== g.nome ? g.nome + ' a ' + scelta.nome : null;
        pagina.griglia = scelta.nome;
        pagina.colonne = scelta.colonne;
        pagina.righe = scelta.righe;
        pagina.capienza = scelta.posti;

        var quantiMossi = 0;
        dentro.concat(bl).forEach(function (x) {
            var p = esito.posizioni[x.id];
            if (p === undefined) return;
            if (x.id !== v.id && x.posizione !== p && !x.bloccata) quantiMossi++;
            x.posizione = p;
        });
        v.colonne = col;
        v.righe = rig;

        esito.sospesi.forEach(function (x) {
            x.stato = 3; x.idPagina = null; x.posizione = null; x.colonne = 1; x.righe = 1;
            seguiIlCapo(x);      // j291: se va in sospeso un capogruppo, ci va tutto il gruppo
        });

        /* j328 - STRINGENDO SI TORNA INDIETRO. Michele, 02/10: «stessa cosa deve fare quando io
           allargo un box di una posizione per esempio e poi decido di restringerlo».

           Cos'era: allargando, la pagina passava per esempio da 2x3 a 2x4 e la referenza che non
           ci stava piu' veniva spinta nell'ultima casella. Restringendo, la referenza allargata
           tornava di una casella sola - e basta: la griglia restava 2x4 e quella spinta via
           restava in fondo. La cercava poi l'utente.

           Qui si fa lo stesso giro di j327, quello del blocco: prima si CHIUDONO I BUCHI (chi era
           stato scacciato scala indietro), poi la griglia TORNA GIU' fino alla piu' piccola che
           basta, mai sotto quella scelta dall'utente.

           Il pezzo sopra - provaSistemare e la ricerca con il pavimento - non si tocca: serve
           quando si ALLARGA, perche' sa anche mandare in sospeso chi non ci sta piu'. Questi due
           servono quando si STRINGE. Le due cose non si pestano i piedi: con la referenza
           allargata non ci sono buchi da chiudere (le caselle che copre risultano occupate, j328)
           e riadattaGiu non sale mai. */
        // IST-623: i buchi si chiudono solo stringendo; allargando, le caselle vuote che c'erano gia'
        // restano dove sono, e nessuna referenza che non c'entra scala indietro
        var scalate = crescendo ? 0 : chiudiIBuchi(pagina);
        var tornata = riadattaGiu(pagina);

        segnaModifica();
        disegna();

        var dice = '«' + codiceDi(v) + '» adesso occupa ' + col + (col === 1 ? ' casella' : ' caselle') +
                   ' in larghezza e ' + rig + (rig === 1 ? ' in altezza' : ' in altezza') + '.';
        if (cambiata) dice += ' La pagina ' + postoDi(pagina) + ' e\' passata da ' + cambiata + '.';
        if (tornata) dice += ' La pagina ' + postoDi(pagina) + ' e\' tornata da ' + tornata + '.';
        if (quantiMossi) dice += ' ' + quantiMossi + (quantiMossi === 1 ? ' referenza si e\' spostata' : ' referenze si sono spostate') + '.';
        if (scalate) dice += ' ' + scalate + (scalate === 1 ? ' e\' scalata indietro' : ' sono scalate indietro') + '.';
        if (esito.sospesi.length) dice += ' ' + esito.sospesi.length + ' non ci stava piu\': e\' finita in sospeso.';
        avviso(dice);
    }

    document.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('.tim_casella .maniglia button') : null;
        if (!b || b.disabled) return;
        e.stopPropagation();
        var v = vocePerId(Number(b.dataset.voce));
        if (!v) return;
        if (b.dataset.largo) allarga(v, Number(b.dataset.largo), 0);
        else if (b.dataset.alto) allarga(v, 0, Number(b.dataset.alto));
    });

    /* ---------- IST-623: IL BORDO DA TRASCINARE (solo Coop) ----------
       Sulla referenza allargata, una striscia sul bordo verso la vicina. Trascinandola le due caselle
       si spostano a vista, senza ridisegnare: ridisegnando la striscia sotto il mouse sparirebbe e il
       trascinamento si fermerebbe (come per la barra, vedi aggiornaBarra). Al rilascio il bordo entra
       nella bozza, come ogni altra modifica, e si ridisegna tutto. */
    function bordiSpostabili() {
        return !!(piano && piano.bordiSpostabili === true);
    }

    function vociInCasella(pagina) {
        return (piano.voci || []).filter(function (v) {
            return v.stato === 0 && v.idPagina === pagina.id && !!v.posizione;
        });
    }

    /* i quattro bordi: x = laterali (referenza larga almeno 2), y = sopra e sotto (alta almeno 2) */
    var LATI_BORDO = [
        { asse: 'x', lato: -1, nome: 'sinistro', campo: 'bordoSinistro', campoVicina: 'bordoDestro' },
        { asse: 'x', lato: 1, nome: 'destro', campo: 'bordoDestro', campoVicina: 'bordoSinistro' },
        { asse: 'y', lato: -1, nome: 'sopra', campo: 'bordoSopra', campoVicina: 'bordoSotto' },
        { asse: 'y', lato: 1, nome: 'sotto', campo: 'bordoSotto', campoVicina: 'bordoSopra' }
    ];

    function disegnaManiglieBordo(foglio, pagina, dentro) {
        if (!bordiSpostabili() || piano.puoScrivere !== true) return;
        bordiOrdinati(pagina, dentro).forEach(function (v) {
            var c = foglio.querySelector('.tim_casella[data-voce="' + v.id + '"]');
            if (!c) return;
            LATI_BORDO.forEach(function (l) {
                if (((l.asse === 'x' ? v.colonne : v.righe) || 1) < 2) return;
                var n = vicinaDelBordo(pagina, dentro, v, l.asse, l.lato);
                if (!n) return;
                var m = document.createElement('div');
                m.className = 'bordo_trascina ' + l.nome;
                m.draggable = false;
                m.dataset.voce = v.id;
                m.dataset.lato = l.nome;
                m.title = 'Trascina per spostare il bordo verso «' + codiceDi(n) + '», a scatti di un quarto di casella';
                c.appendChild(m);
            });
        });
    }

    var bordoInCorso = null;

    // la casella sotto e' trascinabile: premendo sulla striscia non deve partire il suo trascinamento
    document.addEventListener('mousedown', function (e) {
        if (e.target && e.target.closest && e.target.closest('.tim_casella .bordo_trascina')) e.preventDefault();
    }, true);
    document.addEventListener('click', function (e) {
        if (e.target && e.target.closest && e.target.closest('.tim_casella .bordo_trascina')) e.stopPropagation();
    }, true);

    document.addEventListener('pointerdown', function (e) {
        var h = e.target && e.target.closest ? e.target.closest('.tim_casella .bordo_trascina') : null;
        if (!h || bordoInCorso || !piano || piano.puoScrivere !== true || !bordiSpostabili()) return;
        var v = vocePerId(Number(h.dataset.voce));
        var pagina = v ? (piano.pagine || []).filter(function (p) { return p.id === v.idPagina; })[0] : null;
        var foglio = h.closest('.foglio');
        if (!v || !pagina || !foglio) return;
        var r = riquadro(boxDellImpaginato(piano, pagina.numero), pagina);
        var l = LATI_BORDO.filter(function (x) { return x.nome === h.dataset.lato; })[0];
        var dentro = vociInCasella(pagina);
        var vicina = l ? vicinaDelBordo(pagina, dentro, v, l.asse, l.lato) : null;
        if (!r || !vicina) return;
        e.preventDefault();
        e.stopPropagation();
        var sp = spostamentiBordi(pagina, dentro);
        var chiave = (l.asse === 'x' ? 'x' : 'y') + (l.lato < 0 ? '1' : '2');
        var partenza = sp[v.id] ? sp[v.id][chiave] : 0;
        bordoInCorso = {
            maniglia: h, voce: v, vicina: vicina, lato: l.lato, asse: l.asse, chiave: chiave,
            pagina: pagina, dentro: dentro, r: r, foglio: foglio,
            campo: l.campo, campoVicina: l.campoVicina,
            cellaPx: l.asse === 'x'
                ? r.w / Number(pagina.colonne) / Number(pagina.larghezza) * (foglio.clientWidth || 1)
                : r.h / Number(pagina.righe) / Number(pagina.altezza) * (foglio.clientHeight || 1),
            p0: l.asse === 'x' ? e.clientX : e.clientY, partenza: partenza, valore: partenza, grezzo: partenza,
            opposta: { x1: 'x2', x2: 'x1', y1: 'y2', y2: 'y1' }[chiave], prove: {}
        };
        // fin dove puo' arrivare il bordo, nei due versi: l'ultimo quarto che la regola tiene
        bordoInCorso.minimo = partenza;
        while (bordoInCorso.minimo - PASSO_BORDO >= -10 && provaBordo(bordoInCorso, bordoInCorso.minimo - PASSO_BORDO))
            bordoInCorso.minimo -= PASSO_BORDO;
        bordoInCorso.massimo = partenza;
        while (bordoInCorso.massimo + PASSO_BORDO <= 10 && provaBordo(bordoInCorso, bordoInCorso.massimo + PASSO_BORDO))
            bordoInCorso.massimo += PASSO_BORDO;
        try { h.setPointerCapture(e.pointerId); } catch (x) { }
        h.classList.add('attivo');
    });

    /* gli spostamenti della pagina con il bordo a <valore> (un quarto esatto), se la regola lo tiene li';
       null se no. Si prova su una copia delle voci, e il risultato si tiene per non rifare i conti. */
    function provaBordo(b, valore) {
        if (Object.prototype.hasOwnProperty.call(b.prove, valore)) return b.prove[valore];
        var copia = b.dentro.map(function (x) {
            var y = { id: x.id, posizione: x.posizione, colonne: x.colonne, righe: x.righe,
                      bordoSinistro: x.bordoSinistro, bordoDestro: x.bordoDestro,
                      bordoSopra: x.bordoSopra, bordoSotto: x.bordoSotto };
            if (x.id === b.voce.id) y[b.campo] = valore;
            if (x.id === b.vicina.id) y[b.campoVicina] = 0;
            return y;
        });
        var sp = spostamentiBordi(b.pagina, copia);
        var ottenuto = sp[b.voce.id] ? sp[b.voce.id][b.chiave] : 0;
        return (b.prove[valore] = ottenuto === valore ? sp : null);
    }

    /* il bordo segue il mouse senza scatti, dentro i limiti della regola; si aggancia al quarto solo al
       rilascio (fineBordo). Le due caselle si disegnano con gli spostamenti del quarto piu' vicino, e il
       bordo che hanno in comune dove sta davvero il mouse. */
    document.addEventListener('pointermove', function (e) {
        var b = bordoInCorso;
        if (!b) return;
        var grezzo = b.partenza + ((b.asse === 'x' ? e.clientX : e.clientY) - b.p0) / (b.cellaPx || 1);
        grezzo = Math.max(b.minimo, Math.min(b.massimo, grezzo));
        if (grezzo === b.grezzo) return;
        b.grezzo = grezzo;
        var sp = provaBordo(b, arrotondaBordo(grezzo));
        if (!sp) return;
        var dw = Number(b.pagina.larghezza), dh = Number(b.pagina.altezza);
        [b.voce, b.vicina].forEach(function (x) {
            var s0 = sp[x.id] || { x1: 0, x2: 0, y1: 0, y2: 0 };
            var s1 = { x1: s0.x1, x2: s0.x2, y1: s0.y1, y2: s0.y2 };
            s1[x.id === b.voce.id ? b.chiave : b.opposta] = grezzo;
            var el = b.foglio.querySelector('.tim_casella[data-voce="' + x.id + '"]');
            var q = rettangoloConBordi(rettangoloDi(b.r, b.pagina, x.posizione, x.colonne, x.righe), b.r, b.pagina, s1);
            if (!el || !q || !dw || !dh) return;
            el.style.left = (q.x / dw * 100) + '%';
            el.style.width = (q.w / dw * 100) + '%';
            el.style.top = (q.y / dh * 100) + '%';
            el.style.height = (q.h / dh * 100) + '%';
        });
    });

    function fineBordo(annullato) {
        var b = bordoInCorso;
        if (!b) return;
        bordoInCorso = null;
        b.maniglia.classList.remove('attivo');
        // l'aggancio: il quarto di casella piu' vicino a dove e' stato lasciato (dentro i limiti, quindi valido)
        b.valore = arrotondaBordo(b.grezzo);
        if (annullato || b.valore === b.partenza || !provaBordo(b, b.valore)) { disegna(); return; }
        b.voce[b.campo] = b.valore;
        b.vicina[b.campoVicina] = 0;
        segnaModifica();
        disegna();
        avviso(b.valore === 0
            ? 'Il bordo fra «' + codiceDi(b.voce) + '» e «' + codiceDi(b.vicina) + '» e\' tornato sulla casella.'
            : 'Il bordo fra «' + codiceDi(b.voce) + '» e «' + codiceDi(b.vicina) + '» e\' stato spostato: ' +
              'le caselle e i posti della pagina restano quelli.');
    }
    document.addEventListener('pointerup', function () { fineBordo(false); });
    document.addEventListener('pointercancel', function () { fineBordo(true); });

    /* ---------- la bozza: SALVA e ANNULLA (j256) ----------
       Fino a j255 la griglia si scriveva subito in banca dati. Michele, provando, si e' ritrovato
       le sue prove addosso riaprendo il timone pur non avendo mai salvato: aveva ragione lui, e
       la specifica lo dice chiaro (10bis). Da qui in avanti tutto quello che si fa resta nel
       browser, e in banca dati ci va solo premendo SALVA. */
    var bSalva = document.getElementById('tim_salva');
    var bAnnulla = document.getElementById('tim_annulla');
    var etSporco = document.getElementById('tim_sporco');

    /* IST-623: ANNULLA E RIFAI UN PASSO (solo Coop). La bozza sta tutta nel browser, quindi ogni passo
       e' una fotografia della bozza: segnaModifica, che arriva dopo ogni modifica, mette da parte com'era
       prima. Annulla rimette l'ultima fotografia, Rifai quella annullata; una modifica nuova butta via
       le annullate. SALVA, ANNULLA LE MODIFICHE e la riapertura ricominciano da capo (rifaiBozza).
       Niente va al server. */
    var MAX_PASSI = 200;
    var bIndietro = document.getElementById('tim_indietro');
    var bAvanti = document.getElementById('tim_avanti');
    var storia = [], futuro = [], fotoCorrente = null;

    function segnaModifica() {
        // IST-623: un bordo che non vale piu' torna sulla casella, prima della fotografia
        sistemaBordi(fotoCorrente);
        if (fotoCorrente !== null) {
            storia.push(fotoCorrente);
            if (storia.length > MAX_PASSI) storia.shift();
        }
        futuro = [];
        fotoCorrente = piano ? JSON.stringify(piano) : null;
        modifiche++;
        aggiornaBozza();
    }

    function rimettiFoto(foto) {
        fotoCorrente = foto;
        piano = JSON.parse(foto);
        sistemaBlocchi();
        aggiornaBozza();
        disegna();
    }

    function annullaPasso() {
        if (!piano || !storia.length || bordoInCorso) return;
        futuro.push(fotoCorrente);
        modifiche = Math.max(0, modifiche - 1);
        rimettiFoto(storia.pop());
    }

    function rifaiPasso() {
        if (!piano || !futuro.length || bordoInCorso) return;
        storia.push(fotoCorrente);
        modifiche++;
        rimettiFoto(futuro.pop());
    }

    bIndietro.addEventListener('click', annullaPasso);
    bAvanti.addEventListener('click', rifaiPasso);
    document.addEventListener('keydown', function (e) {
        if (!aperto || !piano || piano.puoScrivere !== true || !bordiSpostabili()) return;
        if (!(e.ctrlKey || e.metaKey) || e.altKey || String(e.key || '').toLowerCase() !== 'z') return;
        var t = e.target;
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))) return;
        e.preventDefault();
        if (e.shiftKey) rifaiPasso(); else annullaPasso();
    });

    /* IST-623: il bordo spostato vale finche' la referenza allargata resta dov'e', con la sua misura e la
       griglia della pagina, e finche' la regola lo tiene (bordiValidi). Se no torna sulla casella. Il
       confronto e' con la bozza di prima dell'ultima modifica. */
    function sistemaBordi(primaJson) {
        if (!piano || !piano.voci) return;
        var prima = null;
        if (primaJson) { try { prima = JSON.parse(primaJson); } catch (x) { prima = null; } }
        var vecchie = {}, griglieVecchie = {}, pagPerId = {};
        if (prima) {
            (prima.voci || []).forEach(function (v) { vecchie[v.id] = v; });
            (prima.pagine || []).forEach(function (p) { griglieVecchie[p.id] = p.griglia; });
        }
        (piano.pagine || []).forEach(function (p) { pagPerId[p.id] = p; });
        piano.voci.forEach(function (v) {
            if (!haBordi(v)) return;
            var o = vecchie[v.id], pg = pagPerId[v.idPagina];
            var via = !bordiSpostabili() || v.stato !== 0 || !v.posizione || !pg;
            if (!via && o) {
                var gv = griglieVecchie[v.idPagina];
                via = o.idPagina !== v.idPagina || o.posizione !== v.posizione
                    || (o.colonne || 1) !== (v.colonne || 1) || (o.righe || 1) !== (v.righe || 1)
                    || (!!gv && !!pg.griglia && gv !== pg.griglia);
            }
            if (via) { v.bordoSinistro = 0; v.bordoDestro = 0; v.bordoSopra = 0; v.bordoSotto = 0; }
        });
        (piano.pagine || []).forEach(function (p) {
            var dentro = piano.voci.filter(function (v) { return v.stato === 0 && v.idPagina === p.id && v.posizione; });
            if (!dentro.some(haBordi)) return;
            var b = bordiValidi(p, dentro);
            dentro.forEach(function (v) {
                v.bordoSinistro = b[v.id].s; v.bordoDestro = b[v.id].d;
                v.bordoSopra = b[v.id].su; v.bordoSotto = b[v.id].giu;
            });
        });
    }

    function aggiornaBozza() {
        var puo = piano && piano.esiste === true && piano.puoScrivere === true;
        bSalva.style.display = puo ? '' : 'none';
        bAnnulla.style.display = puo ? '' : 'none';
        bSalva.disabled = modifiche === 0;
        bAnnulla.disabled = modifiche === 0;
        etSporco.style.display = modifiche > 0 ? '' : 'none';
        etSporco.textContent = modifiche === 1 ? '1 modifica non salvata'
                                               : modifiche + ' modifiche non salvate';
        // IST-623: annulla e rifai un passo, solo dove i bordi si spostano (Coop)
        var passi = puo && piano.bordiSpostabili === true;
        bIndietro.style.display = passi ? '' : 'none';
        bAvanti.style.display = passi ? '' : 'none';
        bIndietro.disabled = storia.length === 0;
        bAvanti.disabled = futuro.length === 0;
    }

    /* La bozza riparte dall'ultima risposta del server: e' una copia, non lo stesso oggetto,
       altrimenti lavorando si sporcherebbe anche quello che si vuole poter rimettere. */
    function rifaiBozza() {
        piano = salvato ? JSON.parse(salvato) : null;
        sistemaBlocchi();
        modifiche = 0;
        // IST-623: la storia di annulla e rifai riparte da qui
        storia = [];
        futuro = [];
        fotoCorrente = piano ? JSON.stringify(piano) : null;
        aggiornaBozza();
    }

    function salva() {
        if (!piano || modifiche === 0) return;
        bSalva.disabled = true;
        var corpo = {
            revisione: piano.revisione,
            pagine: (piano.pagine || []).map(function (p) {
                // IST-617: una pagina aggiunta e non ancora salvata ha l'id negativo, e porta il suo numero
                return { id: p.id, griglia: p.griglia, ordine: p.ordine, attiva: p.attiva, bloccata: p.bloccata,
                         numero: p.numero, aggiunta: p.aggiunta === true };
            }),
            voci: (piano.voci || []).map(function (v) {
                return { id: v.id, idPagina: v.idPagina, posizione: v.posizione, stato: v.stato,
                         idGruppo: v.idGruppo,
                         // j275: quante caselle occupa
                         colonne: Math.max(1, v.colonne || 1), righe: Math.max(1, v.righe || 1),
                         // IST-623: i bordi spostati della referenza allargata, in caselle (solo Coop)
                         bordoSinistro: Number(v.bordoSinistro) || 0, bordoDestro: Number(v.bordoDestro) || 0,
                         bordoSopra: Number(v.bordoSopra) || 0, bordoSotto: Number(v.bordoSotto) || 0,
                         // I20-1186: la correzione del gruppo, null se non c'e'
                         modificaGruppo: v.modificaGruppo || null };
            }),
            // j280: le caselle bloccate. Si manda sempre la lista intera - anche vuota - perche'
            // per il server la lista che arriva e' la verita' e sostituisce quella salvata.
            blocchi: (piano.blocchi || []).filter(function (b) { return b.idPagina && b.posizione; })
                .map(function (b) { return { idPagina: b.idPagina, posizione: b.posizione }; })
        };
        manda(C4_BASE + 'Timone/' + ID_VOL + '/Salva', corpo).then(function (r) {
            if (!r.ok) {
                aggiornaBozza();
                messaggio('Non si e\' potuto salvare', r.messaggio || '');
                return;
            }
            salvato = JSON.stringify(r.dati);
            rifaiBozza();
            disegna();
            /* j317: dopo un salvataggio il lavoro che aspetta l'Agenzia e' cambiato, quindi il
               pulsante FATTO si rifa' guardare dal server. Attenzione, ed e' voluto: se a salvare
               e' stata l'AGENZIA, il piano e' di nuovo piu' nuovo dell'ultimo «fatto» e il
               pulsante tornera' acceso. E' giusto cosi': vuol dire che l'impaginato non e' ancora
               allineato a quello che c'e' scritto adesso nel piano. */
            mostraFatto();
            /* j308: adesso l'editor sotto e' vecchio di un salvataggio. Le pagine che questo
               salvataggio ha cambiato aspettano l'Agenzia (j307) e vanno oscurate: l'elenco pero'
               sta nello stato dell'editor, che non se ne accorge da solo. Glielo si chiede.
               Senza questa chiamata il velo compare solo ricaricando la pagina a mano, ed e'
               esattamente quello che e' successo a Michele appena uscito dal timone. */
            var rs = window.correggo4 && window.correggo4.ricaricaStato;
            if (typeof rs === 'function') rs();
            avvisaSospesi();
        }).catch(function () {
            aggiornaBozza();
            messaggio('Salvataggio', 'Server non raggiungibile: non e\' stato salvato niente.');
        });
    }

    /* IST-619: IL SALVA NON SI FERMA PIU' PER GLI ELEMENTI IN SOSPESO. Il cliente: «far sempre
       salvare le modifiche. Nel caso in cui rimangano degli elementi in sospeso mettere un pop up
       che dice qualcosa tipo "hai dei prodotti in sospeso!" ... in modo che non rimangano li' ma
       che ognuno scelga se eliminarli, metterli a volantino o fuori volantino».
       Quindi a salvataggio RIUSCITO, se nel piano salvato ci sono referenze in sospeso, si dice
       quante sono e cosa farne. Non e' una domanda e non annulla niente: il piano e' gia' salvato.
       Ha un elemento suo, e non tim_messaggio, perche' ogni ridisegno toglie tim_messaggio
       (pulisci) e subito dopo il SALVA i ridisegni arrivano da soli: l'editor ricarica il suo
       stato e i fogli cambiano. Se ne va con «Ho capito», al prossimo SALVA o chiudendo il timone.
       Con «Salva ed esci» compare sopra l'editor, a timone chiuso: e' proprio il momento in cui
       serve. */
    function quanteSospese() {
        return ((piano && piano.voci) || []).filter(function (v) { return v.stato === 3; }).length;
    }

    function togliAvvisoSospesi() {
        var d = document.getElementById('tim_avviso_sospesi');
        if (d) d.remove();
    }

    function avvisaSospesi() {
        togliAvvisoSospesi();
        var n = quanteSospese();
        if (n === 0) return;
        var d = document.createElement('div');
        d.id = 'tim_avviso_sospesi';
        d.innerHTML = '<h3>Hai dei prodotti in sospeso!</h3><div>' + esc(
            'Il menabò avanzato e\' stato salvato. ' +
            (n === 1 ? 'Resta 1 prodotto negli Elementi sospesi: decidi se rimetterlo in pagina, ' +
                       'mandarlo fuori volantino o eliminarlo.'
                     : 'Restano ' + n + ' prodotti negli Elementi sospesi: decidi per ognuno se ' +
                       'rimetterlo in pagina, mandarlo fuori volantino o eliminarlo.')) + '</div>';
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = 'Ho capito';
        b.addEventListener('click', togliAvvisoSospesi);
        d.appendChild(b);
        document.body.appendChild(d);
    }

    function annulla() {
        if (modifiche === 0) return;
        // non serve chiamare il server: la bozza era solo nostra
        rifaiBozza();
        disegna();
    }

    bSalva.addEventListener('click', salva);
    bAnnulla.addEventListener('click', annulla);
    /* TOLTO DA QUI (j263, 28/09) - il bottone «rimetti com'era all'inizio».
       Michele guardando la barra: «qui ci sono troppi pulsanti, si fa casino». Restano i tre che
       servono davvero tutti i giorni: ANNULLA LE MODIFICHE, SALVA, CHIUDI.

       Quello che faceva: rifaceva la fotografia dal volantino impaginato, buttando via griglie,
       spostamenti e anche i salvataggi gia' fatti. Era il bottone "di emergenza", quello che si
       usa una volta ogni tanto - ed e' proprio per questo che non merita di stare in mezzo agli
       altri tre.

       La rotta del server POST /Timone/{id}/RimettiComeEra NON e' stata cancellata: e' segnata
       DEPRECATA in TimoneController e funziona ancora. Se un domani serve, il posto giusto per
       rimetterla e' un menu «altro» o la pagina Gestisci promo, non questa barra. */

    /* Ricarico della pagina, tasto indietro, chiusura della scheda, ESCI: se c'e' qualcosa di non
       salvato il browser deve fermarsi e chiedere conferma (Michele, 28/09: senno' uno ricarica
       e perde tutto quello che ha fatto).

       Due cose da sapere, e sono del browser, non nostre:
       - il testo dell'avviso lo decide il browser e non si puo' cambiare ("Vuoi ricaricare il
         sito? Le modifiche apportate potrebbero non essere salvate" o simile). Si puo' solo
         decidere SE farlo comparire;
       - il browser lo mostra solo se prima si e' fatto almeno un clic nella pagina. Nel nostro
         caso e' sempre cosi': per avere modifiche bisogna per forza aver cliccato qualcosa.

       La condizione e' solo "ci sono modifiche": non si guarda piu' se il timone e' aperto,
       perche' uno puo' avere la bozza sporca e il pannello chiuso davanti agli occhi. */
    function avvisaSeSporco(e) {
        if (modifiche <= 0) return undefined;
        e.preventDefault();
        e.returnValue = '';      // serve ai browser vecchi
        return '';               // e a qualcun altro ancora
    }
    window.addEventListener('beforeunload', avvisaSeSporco);

    /* ---------- la finestra del Marketing: TOLTA DA QUI (j255, 28/09) ----------
       Qui c'era il bottone «APRI LA FINESTRA AL MARKETING» / «CHIUDI LA FINESTRA DEL MARKETING»
       con la finestrella per scegliere la data (j253). Michele l'ha fatto togliere lo stesso
       giorno: avere lo stesso comando in due posti rendeva tutto confusionario, e soprattutto
       la finestra vale per TUTTA LA PROMO mentre il bottone stava dentro un singolo volantino,
       il che traeva in inganno.

       La finestra adesso si apre e si chiude SOLO da «Gestisci promo», card «Finestra per
       timone», dove le promo si vedono una alla volta e si capisce bene su cosa si sta agendo.

       Quello che resta qui: nella riga di stato della barra si continua a leggere «finestra
       Marketing aperta fino al …», e chi non puo' scrivere vede il cartellino «sola lettura».
       Si vede, ma non si tocca.

       Le due rotte del server (POST /Timone/{id}/Finestra/Apri e /Chiudi) non sono state
       cancellate, sono segnate DEPRECATE in TimoneController: rimetterle in piedi vorrebbe dire
       solo rimettere qui un bottone che le chiami. */

    /* ---------- aprire e chiudere ---------- */
    function apri() {
        aperto = true;
        aggiornaZoom();
        document.body.classList.add('tim_on');
        bottone.classList.add('acceso');
        barra.classList.add('visibile');
        pannelli.forEach(function (p) { p.classList.add('visibile'); });
        carica();
    }

    function chiudi() {
        if (modifiche > 0) {
            domanda('Ci sono modifiche non salvate',
                modifiche + (modifiche === 1 ? ' modifica non e\' ancora stata salvata. ' : ' modifiche non sono ancora state salvate. ') +
                'Uscendo cosi\' si perdono.',
                [{ testo: 'Salva ed esci', chiaro: true, fai: function () { salva(); chiudiDavvero(); } },
                 { testo: 'Esci senza salvare', fai: function () { rifaiBozza(); chiudiDavvero(); } },
                 { testo: 'Torna indietro', fai: function () { } }]);
            return;
        }
        chiudiDavvero();
    }

    function chiudiDavvero() {
        chiudiScelta();
        chiudiPagine();
        chiudiCestino();
        /* j288: si rimette il ritaglio della scheda come lo vuole l'editor - via i pannelli e via
           la misura che gli avevamo dato noi. La prossima volta che la scheda si apre dall'editor
           normale, ritaglia() rifa' tutto suo. */
        document.querySelectorAll('#mRitaglio .tim_copri').forEach(function (d) { d.remove(); });
        var rit = document.getElementById('mRitaglio');
        if (rit) { rit.style.width = ''; rit.style.height = ''; }
        sbircia(false);
        aperto = false;
        document.body.classList.remove('tim_on');
        bottone.classList.remove('acceso');
        barra.classList.remove('visibile');
        pannelli.forEach(function (p) { p.classList.remove('visibile'); });
        chiudiReport();
        pulisci();
        // IST-617: via i fogli delle pagine aggiunte (se se ne guardava uno si torna a una pagina del
        // volantino) e torna il pannello delle pagine dell'editor
        sistemaFogliAggiunti();
        disegnaPannelloPagine();
        // IST-626: le coppie tornano quelle dell'editor, per numero di pagina
        if (affiancate()) {
            var fv = foglioVisibile();
            var cv = fv ? document.querySelector('.pannello_pagine .cella[data-pagina="' + fv.dataset.numero + '"]') : null;
            if (cv) cv.click();
        }
        numeroBarra = null;
        // IST-619: l'avviso dei prodotti in sospeso se ne va col timone
        togliAvvisoSospesi();
        // IST-627: e la ricerca riparte vuota alla prossima apertura
        azzeraRicerca();
    }

    function carica() {
        chiedi(C4_BASE + 'Timone/' + ID_VOL + '/Piano').then(function (j) {
            if (!j.ok) { messaggio('Timone', j.messaggio || 'Il timone non e\' disponibile.'); return; }
            salvato = JSON.stringify(j.dati);
            rifaiBozza();

            var sl = barra.querySelector('.sola_lettura');
            if (sl) sl.remove();

            // j312: il report c'e' solo se c'e' un piano, e solo per l'Agenzia
            bReport.style.display = (piano.esiste === true && piano.puoGestireFinestra === true)
                ? '' : 'none';
            /* j324: i FILTRI, alle stesse condizioni del report piu' una: la finestra del
               Marketing deve essere CHIUSA. A finestra aperta il Marketing sta ancora spostando
               roba, e un pacchetto esportato adesso fra cinque minuti racconta un'altra storia. */
            bFiltri.style.display = (piano.esiste === true && piano.puoGestireFinestra === true
                                     && piano.finestraAperta !== true) ? '' : 'none';
            // j317: FATTO si accende solo quando c'e' davvero del lavoro che aspetta l'Agenzia.
            // La regola la decide il server (daSistemare), qui si guarda e basta.
            mostraFatto();

            if (!piano.esiste) {
                pulisci();
                document.getElementById('tim_stato').textContent = 'non ancora aperto';
                if (piano.puoAprire) {
                    messaggio('Il timone non e\' ancora stato aperto',
                        'Aprendolo si fotografa il volantino com\'e\' adesso: pagine e referenze entrano ' +
                        'nel piano, e da li\' il Marketing puo\' spostarle. Il volantino non viene toccato.',
                        'Apri il timone', function () {
                            manda(C4_BASE + 'Timone/' + ID_VOL + '/Apri').then(function (r) {
                                if (!r.ok) { messaggio('Non si e\' potuto aprire', r.messaggio || ''); return; }
                                salvato = JSON.stringify(r.dati);
                                rifaiBozza();
                                disegna();
                            });
                        });
                } else {
                    messaggio('Il timone non e\' ancora stato aperto',
                        'Lo apre l\'Agenzia. Fino ad allora qui non c\'e\' niente da spostare.');
                }
                disegnaPannelli();
                disegnaPannelloPagine();
                return;
            }

            /* IST-626: con le pagine affiancate si riparte dalla coppia del piano, a pannello chiuso
               (si riapre con la linguetta, sopra l'impaginato) */
            if (affiancate()) {
                document.body.classList.add('tim_pp_chiuso');
                mostraCoppia(numeroPaginaVisibile());
            }
            disegna();
            if (!piano.puoScrivere) {
                var s = document.createElement('span');
                s.className = 'sola_lettura';
                s.textContent = 'sola lettura — ' + (piano.motivoSolaLettura || '');
                s.title = s.textContent;   // I20-1189: intero al passaggio del mouse, se e' accorciato
                barra.querySelector('.destra').insertBefore(s, document.getElementById('tim_chiudi'));
            }
        }).catch(function () {
            messaggio('Timone', 'Server non raggiungibile.');
        });
    }


    /* ======================================================================================
       IL REPORT DELLE MODIFICHE, PER L'AGENZIA (j312).

       Michele, 29/09: «ora per semplificare la vita all'agenzia farei una cosa. Farei un tasto
       visibile solo per l'agenzia dove c'e' un report con tutti gli spostamenti, le modifiche
       sulle referenze.. insomma tutto quello che e' stato salvato dopo la fine della finestra del
       marketing. Magari un Visual che uno puo' esportare poi anche in PDF in modo che se lo
       posssano leggere come vogliono. Partendo da pagina 1 a finire con l'ultima pagina. Anche la
       roba messa in vol o eliminate. Mi raccomando deve essere super chiara la spiegazione».

       COSA LEGGE: il PIANO SALVATO, non la bozza che si ha sotto le mani. Si parte da `salvato`,
       che e' l'ultima risposta del server, per due motivi: il report deve dire quello che il
       Marketing ha consegnato, e l'Agenzia che apre il timone e sposta due cose per provare non
       si deve trovare le sue prove dentro il foglio da stampare.

       COSA CONFRONTA: l'impaginato di partenza (pagina_origine e posizione_origine, scritte nella
       fotografia di quando il timone e' stato aperto) con il piano di adesso. Non c'e' una
       cronologia dei salvataggi in banca dati: se una referenza va e torna, il report tace, ed e'
       giusto - all'Agenzia serve sapere cosa rifare, non tutti i passaggi. Questo e' scritto anche
       dentro il foglio, nel riquadro «come si legge».

       IL PDF: lo fa la stampa del browser, non noi. Si mette addosso al body la classe
       tim_stampa_report (il foglio di stile nasconde tutto il resto), si chiama window.print() e
       si toglie la classe. Cosi' quello che esce e' identico a quello che si vede, non c'e' niente
       da mantenere sul server e chi vuole se lo salva, se lo manda o se lo stampa come gli pare.

       LE FOTO e LE DESCRIZIONI arrivano dalle schede di Istanta, le stesse che usano le caselle.
       La descrizione va chiesta PER CODICE: l'etichetta della voce e' quella del box, e dentro un
       gruppo e' la stessa per tutte - senza questo due prodotti diversi comparirebbero col nome
       dello stesso (152346-1 Kinderini e 237740-1 Nutella hanno lo stesso box, e sul foglio si
       leggevano entrambi «NUTELLA BISCUITS»). Il foglio si disegna subito col «no foto» e si
       ridisegna da se' quando le schede arrivano: aspettare Istanta a schermo bianco, con venti
       box, si vede.
       ====================================================================================== */

/* ------------------------------------------------------------------ i pezzi di testo, in chiaro */
function rpEsc(t) {
    return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/* IST-624: gli sconti stampati nel box, come li scrive il server nel piano (ScontiDelBox): uno
   («-20%») o due nei box a doppio sconto («NON SOCI -30%», «SOCI -50%»). Li usano la scheda della
   casella e la preview DOPO del report; un box senza sconto non ne ha nessuno. */
function rpSconti(v) {
    return ((v && v.sconti) || []).filter(function (s) { return s && String(s.testo || '').trim(); })
        .map(function (s) { return (s.etichetta ? s.etichetta + ' ' : '') + String(s.testo).trim(); });
}

/* La descrizione arriva con le etichette dentro (<DESCRIZIONE_TITOLO>...</DESCRIZIONE_TITOLO>):
   sul report si vuole la frase, non il tracciato. L'a capo forzato diventa uno spazio (I20-1183). */
function rpPulisci(t) {
    return String(t || '').replace(ACAPO_FORZATO, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function rpData(iso, conOra) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    function z(n) { return (n < 10 ? '0' : '') + n; }
    var s = z(d.getDate()) + '/' + z(d.getMonth() + 1) + '/' + d.getFullYear();
    return conOra ? s + ' alle ' + z(d.getHours()) + ':' + z(d.getMinutes()) : s;
}

function rpPlurale(n, uno, molti) { return n === 1 ? uno : molti; }

/* ---------------------------------------------------------------- IST-617: le pagine del piano
   Dove le pagine si gestiscono (Coop) le pagine attive vanno nell'ordine del piano e una pagina
   tolta non c'e'; altrove si va per numero, come sempre. */
function rpPagineInOrdine(piano) {
    var tutte = (piano && piano.pagine) || [];
    if (!piano || piano.gestionePagine !== true)
        return tutte.slice().sort(function (a, b) { return a.numero - b.numero; });
    return tutte.filter(function (x) { return x.attiva !== false; }).sort(function (a, b) {
        return ((a.ordine || a.numero) - (b.ordine || b.numero)) || (a.numero - b.numero);
    });
}

// il posto di una pagina nel volantino del piano (per gli altri clienti il suo numero), 0 se tolta
function rpPostoDi(piano, pagina) {
    if (!piano || piano.gestionePagine !== true) return pagina.numero;
    return rpPagineInOrdine(piano).indexOf(pagina) + 1;
}

/* La sequenza crescente piu' lunga dei numeri, come insieme: sono le pagine che hanno tenuto il loro
   ordine. Le altre sono quelle SPOSTATE. Togliendo o aggiungendo una pagina le altre scalano da
   sole, anche in InDesign: non si dicono spostate. */
function rpSequenzaPiuLunga(numeri) {
    var lung = [], prec = [], fine = -1, ferme = {};
    numeri.forEach(function (n, i) {
        lung[i] = 1; prec[i] = -1;
        for (var j = 0; j < i; j++)
            if (numeri[j] < n && lung[j] + 1 > lung[i]) { lung[i] = lung[j] + 1; prec[i] = j; }
        if (fine < 0 || lung[i] > lung[fine]) fine = i;
    });
    for (var k = fine; k >= 0; k = prec[k]) ferme[numeri[k]] = true;
    return ferme;
}

/* Cosa e' successo alle pagine, per il report e per l'Agenzia: { tipo, pagina, posto, testo }.
   tipo 'agg' = aggiunta, 'spo' = spostata, 'tol' = tolta. Le pagine si chiamano col numero
   dell'impaginato, che e' quello del documento InDesign; il posto e' quello del volantino nuovo. */
function rpModifichePagine(piano) {
    var fuori = [];
    if (!piano || piano.gestionePagine !== true) return fuori;
    var ordine = rpPagineInOrdine(piano);
    var ferme = rpSequenzaPiuLunga(ordine.filter(function (x) { return !x.aggiunta; })
                                          .map(function (x) { return x.numero; }));
    function chi(x) {
        return x.aggiunta ? 'la pagina aggiunta che diventa la ' + (ordine.indexOf(x) + 1) : 'la pagina ' + x.numero;
    }
    function dove(i) {
        return i > 0 ? 'dopo ' + chi(ordine[i - 1]) : 'all\'inizio del volantino';
    }
    ordine.forEach(function (x, i) {
        if (x.aggiunta)
            fuori.push({ tipo: 'agg', pagina: x, posto: i + 1,
                         testo: 'Pagina nuova ' + dove(i) + ': nel volantino nuovo &egrave; la ' + (i + 1) + '.' });
        else if (!ferme[x.numero])
            fuori.push({ tipo: 'spo', pagina: x, posto: i + 1,
                         testo: 'La pagina ' + x.numero + ' va ' + dove(i) + ': nel volantino nuovo &egrave; la ' + (i + 1) + '.' });
    });
    ((piano.pagine) || []).filter(function (x) { return x.attiva === false && !x.aggiunta; })
        .sort(function (a, b) { return a.numero - b.numero; })
        .forEach(function (x) {
            fuori.push({ tipo: 'tol', pagina: x, posto: 0, testo: 'La pagina ' + x.numero + ' va tolta dal volantino.' });
        });
    return fuori;
}

/* ---------------------------------------------------------------- il confronto, cuore del report
   Restituisce, per ogni voce, cosa le e' successo fra l'impaginato di partenza e adesso.
   Non inventa niente: ogni campo viene da una colonna del database. */
/* ---------- IST-623: IL BORDO SPOSTATO FRA DUE REFERENZE AFFIANCATE (solo Coop) ----------
   Aurora (Marketing Coop) voleva due prodotti a meta' riga ciascuno in una riga da tre caselle: a
   caselle intere si arriva a 1+1, con un buco che i Category corrono a riempire, oppure a 2+1. Da qui,
   su una referenza ALLARGATA ad almeno due caselle in larghezza, il bordo verso la referenza che le sta
   accanto alle stesse righe si trascina a scatti di un quarto di casella e la vicina si allarga o si
   stringe di altrettanto. Le caselle, la numerazione e i posti non cambiano: il bordo e' disegnato
   sopra le caselle (bordoSinistro e bordoDestro della voce, in caselle, positivo = verso destra).
   Nessuna delle due diventa piu' stretta di mezza casella.
   IN VERTICALE vale la stessa regola girata: su una referenza ALTA almeno due righe il bordo sopra o
   sotto (bordoSopra, bordoSotto, positivo = verso il basso) si sposta verso la vicina che comincia e
   finisce alle stesse colonne. Il codice e' uno solo: il verticale e' l'orizzontale sulla griglia
   trasposta (bordiTrasposti). E' LA STESSA REGOLA di BordiValidi in
   Servizi/ServizioTimone.Bordi.cs: se cambia qui, va cambiata anche la', altrimenti il menabo' mostra
   una cosa e il Report Correggo ne manda un'altra. */
var PASSO_BORDO = 0.25, LARGHEZZA_MINIMA_BORDO = 0.5;

function arrotondaBordo(x) {
    x = Number(x) || 0;
    if (x > 10 || x < -10) return 0;
    var q = Math.round(Math.abs(x) / PASSO_BORDO) * PASSO_BORDO;
    return x < 0 ? -q : q;
}

/* la referenza subito a sinistra (lato -1) o a destra (lato +1), se comincia e finisce alle stesse righe */
function bordoVicina(col, voci, v, lato) {
    var c0 = (v.posizione - 1) % col, r0 = Math.floor((v.posizione - 1) / col);
    var c = lato > 0 ? c0 + (v.colonne || 1) : c0 - 1;
    if (c < 0 || c >= col) return null;
    for (var i = 0; i < voci.length; i++) {
        var x = voci[i];
        if (x.id === v.id) continue;
        var xc = (x.posizione - 1) % col, xr = Math.floor((x.posizione - 1) / col);
        if (xr !== r0 || (x.righe || 1) !== (v.righe || 1)) continue;
        if (lato > 0 ? xc === c : xc + (x.colonne || 1) - 1 === c) return x;
    }
    return null;
}

function bordiOrdinati(pagina, voci) {
    var col = Number(pagina && pagina.colonne) || 0, posti = col * (Number(pagina && pagina.righe) || 0);
    return (voci || []).filter(function (v) { return v.posizione >= 1 && v.posizione <= posti; })
        .slice().sort(function (a, b) { return (a.posizione - b.posizione) || (a.id - b.id); });
}

function bordiSpostamentiDa(col, ord, validi) {
    var sp = {};
    ord.forEach(function (v) { sp[v.id] = { x1: 0, x2: 0 }; });
    ord.forEach(function (v) {
        var b = validi[v.id] || { s: 0, d: 0 }, n;
        if (b.s !== 0 && (n = bordoVicina(col, ord, v, -1))) { sp[v.id].x1 = b.s; sp[n.id].x2 = b.s; }
        if (b.d !== 0 && (n = bordoVicina(col, ord, v, +1))) { sp[v.id].x2 = b.d; sp[n.id].x1 = b.d; }
    });
    return sp;
}

function haBordi(v) {
    return !!(v.bordoSinistro || v.bordoDestro || v.bordoSopra || v.bordoSotto);
}

/* la pagina e le voci girate: la casella (riga r, colonna c) diventa (riga c, colonna r), larghezza e
   altezza si scambiano, il bordo sopra fa da sinistro e quello sotto da destro */
function bordiTrasposti(pagina, voci) {
    var col = Number(pagina && pagina.colonne) || 0, rig = Number(pagina && pagina.righe) || 0;
    return {
        pagina: { colonne: rig, righe: col },
        voci: (voci || []).map(function (v) {
            var i = (v.posizione || 0) - 1, ok = col > 0 && i >= 0 && i < col * rig;
            return { id: v.id, posizione: ok ? (i % col) * rig + Math.floor(i / col) + 1 : 0,
                     colonne: v.righe || 1, righe: v.colonne || 1,
                     bordoSinistro: v.bordoSopra, bordoDestro: v.bordoSotto };
        })
    };
}

/* la vicina di v dal lato -1 o +1 sull'asse x (sinistra/destra) o y (sopra/sotto) */
function vicinaDelBordo(pagina, voci, v, asse, lato) {
    if (asse === 'x') return bordoVicina(Number(pagina.colonne) || 1, bordiOrdinati(pagina, voci), v, lato);
    var t = bordiTrasposti(pagina, voci), ord = bordiOrdinati(t.pagina, t.voci);
    var tv = ord.filter(function (x) { return x.id === v.id; })[0];
    var n = tv ? bordoVicina(Number(t.pagina.colonne) || 1, ord, tv, lato) : null;
    return n ? (voci || []).filter(function (x) { return x.id === n.id; })[0] || null : null;
}

/* i bordi che valgono, voce per voce: { s: sinistro, d: destro, su: sopra, giu: sotto } */
function bordiValidi(pagina, voci) {
    var o = bordiInRiga(pagina, voci), t = bordiTrasposti(pagina, voci), g = bordiInRiga(t.pagina, t.voci), out = {};
    (voci || []).forEach(function (v) { out[v.id] = { s: o[v.id].s, d: o[v.id].d, su: g[v.id].s, giu: g[v.id].d }; });
    return out;
}

/* i bordi laterali che valgono, voce per voce: { s: sinistro, d: destro }. Tutto il resto torna a zero. */
function bordiInRiga(pagina, voci) {
    var validi = {};
    (voci || []).forEach(function (v) { validi[v.id] = { s: 0, d: 0 }; });
    var col = Number(pagina && pagina.colonne) || 0;
    if (col < 2) return validi;
    var ord = bordiOrdinati(pagina, voci);
    ord.forEach(function (v) {
        if ((v.colonne || 1) < 2) return;
        var s = arrotondaBordo(v.bordoSinistro), d = arrotondaBordo(v.bordoDestro), n;
        if (s !== 0) { n = bordoVicina(col, ord, v, -1); if (n && validi[n.id].d === 0) validi[v.id].s = s; }
        if (d !== 0) { n = bordoVicina(col, ord, v, +1); if (n && validi[n.id].s === 0) validi[v.id].d = d; }
    });
    // mezza casella almeno, per tutti: chi stringe troppo torna sulla casella, e si riguarda
    for (var giro = 0; giro < (voci || []).length + 1; giro++) {
        var sp = bordiSpostamentiDa(col, ord, validi), stretta = null;
        for (var i = 0; i < ord.length && !stretta; i++) {
            var w = ord[i];
            if ((w.colonne || 1) - sp[w.id].x1 + sp[w.id].x2 < LARGHEZZA_MINIMA_BORDO) stretta = w;
        }
        if (!stretta) break;
        var sx = bordoVicina(col, ord, stretta, -1), dx = bordoVicina(col, ord, stretta, +1);
        validi[stretta.id] = { s: 0, d: 0 };
        if (sx) validi[sx.id].d = 0;
        if (dx) validi[dx.id].s = 0;
    }
    return validi;
}

/* di quanto si spostano, in caselle, i quattro bordi di ogni referenza della pagina: { x1, x2, y1, y2 } */
function spostamentiBordi(pagina, voci) {
    var o = spostamentiInRiga(pagina, voci), t = bordiTrasposti(pagina, voci), g = spostamentiInRiga(t.pagina, t.voci), out = {};
    (voci || []).forEach(function (v) {
        var a = o[v.id], b = g[v.id];
        if (!a && !b) return;
        out[v.id] = { x1: a ? a.x1 : 0, x2: a ? a.x2 : 0, y1: b ? b.x1 : 0, y2: b ? b.x2 : 0 };
    });
    return out;
}

/* lo spostamento dei due bordi laterali: { x1, x2 } */
function spostamentiInRiga(pagina, voci) {
    var col = Number(pagina && pagina.colonne) || 0;
    if (col < 2) return {};
    return bordiSpostamentiDa(col, bordiOrdinati(pagina, voci), bordiInRiga(pagina, voci));
}

/* il rettangolo delle caselle (rettangoloDi) con i bordi spostati: un quarto di casella e' un quarto
   della larghezza (o dell'altezza) di una casella della griglia */
function rettangoloConBordi(q, r, pagina, sp) {
    if (!q || !r || !sp || !Number(pagina.colonne) || !Number(pagina.righe)) return q;
    var x1 = sp.x1 || 0, x2 = sp.x2 || 0, y1 = sp.y1 || 0, y2 = sp.y2 || 0;
    if (!x1 && !x2 && !y1 && !y2) return q;
    var cw = r.w / Number(pagina.colonne), ch = r.h / Number(pagina.righe);
    return { x: q.x + x1 * cw, y: q.y + y1 * ch, w: q.w + (x2 - x1) * cw, h: q.h + (y2 - y1) * ch };
}

function rpConfronta(piano) {
    var voci = piano.voci || [];
    var pagine = piano.pagine || [];
    var numeroDi = {}, pagPerId = {};
    pagine.forEach(function (p) { numeroDi[p.id] = p.numero; pagPerId[p.id] = p; });

    // il gruppo DI PARTENZA: chi stava nello stesso box dell'impaginato
    var compagniDiBox = {};
    voci.forEach(function (v) {
        if (!v.idElemento) return;
        var k = String(v.idElemento);
        (compagniDiBox[k] = compagniDiBox[k] || []).push(v);
    });
    // il gruppo DI ADESSO
    var gruppoOra = {};
    voci.forEach(function (v) {
        if (!v.idGruppo) return;
        var k = String(v.idGruppo);
        (gruppoOra[k] = gruppoOra[k] || []).push(v);
    });
    // IST-623: i bordi spostati, pagina per pagina (anche la vicina, che non ha niente di scritto)
    var bordiDi = {};
    pagine.forEach(function (p) {
        var dentro = voci.filter(function (v) { return v.stato === 0 && v.idPagina === p.id && v.posizione; });
        if (!dentro.some(haBordi)) return;
        var sp = spostamentiBordi(p, dentro);
        Object.keys(sp).forEach(function (k) { bordiDi[k] = sp[k]; });
    });
    // chi tiene la casella di ogni gruppo di adesso
    var capoDelGruppo = {};
    Object.keys(gruppoOra).forEach(function (k) {
        var c = null;
        gruppoOra[k].forEach(function (v) { if (v.posizione && !c) c = v; });
        capoDelGruppo[k] = c || gruppoOra[k][0];
    });

    return voci.map(function (v) {
        var r = {
            voce: v,
            codice: v.codice,
            descrizione: rpPulisci(v.etichetta),
            prezzo: v.prezzo || '',
            meccanica: v.meccanica || '',
            paginaPrima: v.paginaOrigine || null,
            ordinePrima: v.posizioneOrigine || null,
            paginaOra: null,
            casellaOra: null,
            conChi: [],            // con chi condivide la casella adesso
            stavaCon: [],          // con chi stava nel box di partenza
            tipi: [],              // le etichette colorate
            note: []
        };

        // DOVE STA ADESSO. Dentro un gruppo la casella e' una: se questa voce non la tiene,
        // il suo posto e' quello del capo-casella del suo gruppo.
        var tiene = v;
        if (v.idGruppo && !v.posizione) tiene = capoDelGruppo[String(v.idGruppo)] || v;
        if (v.stato === 0) {
            r.paginaOra = tiene.idPagina ? numeroDi[tiene.idPagina] : null;
            r.casellaOra = tiene.posizione || null;
        }
        if (v.idGruppo) {
            (gruppoOra[String(v.idGruppo)] || []).forEach(function (x) {
                if (x.id !== v.id) r.conChi.push(x.codice);
            });
        }
        if (v.idElemento) {
            (compagniDiBox[String(v.idElemento)] || []).forEach(function (x) {
                if (x.id !== v.id) r.stavaCon.push(x.codice);
            });
        }

        // CHE COS'E' SUCCESSO
        if (v.stato === 2) {
            r.tipi.push('eli');
        } else if (v.stato === 1) {
            r.tipi.push('fuo');
        } else if (v.stato === 3) {
            r.tipi.push('sos');
        } else {
            if (r.paginaPrima && r.paginaOra && r.paginaOra !== r.paginaPrima) r.tipi.push('pag');
            else if (r.ordinePrima && r.casellaOra && r.casellaOra !== r.ordinePrima) r.tipi.push('spo');
        }
        // il gruppo: si guarda il box di partenza, non id_gruppo, che e' quello di adesso
        var eraInGruppo = r.stavaCon.length > 0;
        var eInGruppo = r.conChi.length > 0;
        if (eraInGruppo && !eInGruppo) r.tipi.push('sta');
        else if (!eraInGruppo && eInGruppo) r.tipi.push('uni');
        else if (eraInGruppo && eInGruppo) {
            // stesso box prima, gruppo adesso: e' cambiata la compagnia?
            var prima = r.stavaCon.slice().sort().join('|');
            var ora = r.conChi.slice().sort().join('|');
            if (prima !== ora) r.tipi.push('cam');
        }
        var col = v.colonne || 1, rig = v.righe || 1;
        if (v.stato === 0 && (col > 1 || rig > 1)) r.tipi.push('lar');
        // IST-623: il bordo con la referenza accanto spostato
        var sb = bordiDi[String(tiene.id)];
        if (v.stato === 0 && sb && (sb.x1 || sb.x2 || sb.y1 || sb.y2)) r.tipi.push('bor');
        // I20-1186: la correzione del gruppo fatta dalla «Modifica referenza», sul capogruppo
        if (v.stato === 0 && v.modificaGruppo) r.tipi.push('mod');

        return r;
    });
}

var RP_ETICHETTE = {
    spo: ['spo', 'SPOSTATA'],
    pag: ['pag', 'CAMBIATA DI PAGINA'],
    fuo: ['fuo', 'TOLTA DAL VOLANTINO'],
    eli: ['eli', 'ELIMINATA'],
    sos: ['eli', 'IN SOSPESO'],
    sta: ['gru', 'SCIOLTA DAL GRUPPO'],
    uni: ['gru', 'UNITA A UN GRUPPO'],
    cam: ['gru', 'GRUPPO CAMBIATO'],
    lar: ['lar', 'ALLARGATA'],
    bor: ['lar', 'BORDO SPOSTATO'],
    mod: ['mod', 'GRUPPO MODIFICATO']
};

/* I20-1186: la correzione del gruppo in chiaro, una riga per cosa da rifare. L'Agenzia la riporta a
   mano, come le correzioni dell'Edit avanzato: qui deve leggere esattamente cosa cambiare. */
var RP_FOTO_STATO = { 1: 'primaria (P)', 2: 'secondaria (S)', 3: 'non selezionata' };
function rpModifica(m) {
    if (!m) return '';
    var righe = [];
    var o = m.offerta || {};
    (o.campi || []).forEach(function (c) {
        righe.push(rpEsc(c.field) + ': <b>' + rpEsc(c.valore === '' ? '(vuoto)' : c.valore) + '</b>');
    });
    (o.azioni || []).forEach(function (a) {
        var campi = (a.campi || []).map(function (c) { return rpEsc(c.field) + ' ' + rpEsc(c.valore); }).join(', ');
        righe.push('azione <b>' + rpEsc(a.titolo || ('n° ' + a.id)) + '</b>' + (campi ? ' (' + campi + ')' : ''));
    });
    var d = m.descrizione || {};
    if (d.testo) righe.push('descrizione: <b>' + rpEsc(rpPulisci(d.testo)) + '</b>');
    (d.foto || []).forEach(function (f) {
        righe.push('foto di ' + rpEsc(f.codice) + ': ' + (RP_FOTO_STATO[f.stato] || '') +
                   (f.guidId ? ' &middot; foto ' + rpEsc(f.guidId) : ' &middot; senza foto'));
    });
    (d.loghi || []).forEach(function (l) {
        righe.push((l.stato === 4 ? 'logo da <b>aggiungere</b>: ' : 'logo da <b>togliere</b>: ') +
                   rpEsc(l.sigla || l.nome || l.guidId));
    });
    if (!righe.length) return '';
    return '<div class="rp_mod"><b>Modifica del gruppo, da riportare a mano:</b><br>' + righe.join('<br>') + '</div>';
}

/* --------------------------------------------------------------------------- il foglio, in HTML
   fotoDi(codice) -> l'indirizzo della miniatura, oppure '' se a sistema non c'e' una foto.
   La passa chi chiama, perche' nel prodotto le foto arrivano dalle schede di Istanta e nella
   preview da una cartella. */
function rpCostruisci(piano, opzioni) {
    var o = opzioni || {};
    /* infoRef(codice, voce) -> { foto: indirizzo o '', descrizione: testo o '' }.
       La da' chi chiama: nel prodotto viene dalle schede di Istanta, nella preview da una
       cartella. La DESCRIZIONE e' per codice e non per voce di proposito: dentro un gruppo
       l'etichetta della voce e' quella del box, uguale per tutte le referenze che ci stavano -
       senza questo, due prodotti diversi comparirebbero col nome dello stesso. */
    var infoRef = o.infoRef || function () { return {}; };
    var nofoto = o.nofoto || '';
    var chiStampa = o.chiStampa || '';
    /* I20-1189: anteprima(numero) -> l'HTML della preview di quella pagina, com'era e col piano.
       La da' chi chiama, che conosce la pagina vera e la geometria della griglia. Senza, il report
       esce senza preview. A schermo (conBarra) ci sono anche il filtro e VEDI PREVIEW. */
    var anteprima = o.anteprima || null;
    var aSchermo = o.conBarra !== false;
    /* I20-1189: correzioni(numero) -> l'HTML delle correzioni dell'editor su quella pagina (note,
       timbri, Edit avanzato), '' se non ce ne sono. correzioniErrore: perche' non sono arrivate. */
    var correzioni = o.correzioni || function () { return ''; };
    var righe = rpConfronta(piano);
    /* IST-617: le pagine nell'ordine del piano, poi quelle del volantino tolte (per gli altri clienti
       per numero, come sempre). Una pagina aggiunta e poi tolta non c'e': per l'impaginato non e'
       cambiato niente. */
    var gp = piano.gestionePagine === true;
    var modPagine = rpModifichePagine(piano);
    var modDi = {};
    modPagine.forEach(function (m) { modDi[m.pagina.id] = m; });
    var pagine = rpPagineInOrdine(piano).concat(modPagine.filter(function (m) { return m.tipo === 'tol'; })
                                                     .map(function (m) { return m.pagina; }));
    var blocchi = piano.blocchi || [];
    var numeroDi = {};
    pagine.forEach(function (p) { numeroDi[p.id] = p.numero; });
    // come si chiama, in una riga del report, la pagina dove sta adesso una referenza
    var aggiuntaDi = {};
    pagine.forEach(function (p) { if (p.aggiunta) aggiuntaDi[p.numero] = p; });
    function nomePaginaOra(numero) {
        var a = aggiuntaDi[numero];
        return a ? 'pagina aggiunta (la ' + rpPostoDi(piano, a) + ' del volantino nuovo)' : 'pagina ' + numero;
    }
    function titoloPagina(p) {
        return p.aggiunta ? 'PAGINA AGGIUNTA' : 'PAGINA ' + p.numero;
    }
    function flagPagina(p) {
        var m = modDi[p.id];
        if (!gp) return '';
        if (m && m.tipo === 'agg') return '<span class="flag">NEL VOLANTINO NUOVO &Egrave; LA ' + m.posto + '</span>';
        if (m && m.tipo === 'tol') return '<span class="flag">DA TOGLIERE</span>';
        if (m && m.tipo === 'spo') return '<span class="flag">SPOSTATA: DIVENTA LA ' + m.posto + '</span>';
        var posto = rpPostoDi(piano, p);
        return posto && posto !== p.numero ? '<span class="flag">NEL VOLANTINO NUOVO &Egrave; LA ' + posto + '</span>' : '';
    }

    function ha(r, t) { return r.tipi.indexOf(t) >= 0; }
    var toccate = righe.filter(function (r) { return r.tipi.length > 0; });

    /* I20-1189: UNA PAGINA VA NEL REPORT SOLO SE E' CAMBIATA. Cambiata = c'e' arrivata o ne e'
       partita una referenza, una referenza ha un'etichetta (spostata, raggruppata, allargata,
       gruppo modificato...) o c'e' una casella tenuta per la grafica. Le altre si elencano in una
       riga: «le 0 referenze stanno dove stavano» non serviva a nessuno (screenshot della issue). */
    function statoPagina(p) {
        var dentro = righe.filter(function (r) { return r.paginaOra === p.numero; });
        var arrivate = dentro.filter(function (r) { return r.tipi.length > 0; });
        var partite = righe.filter(function (r) {
            return r.paginaPrima === p.numero && r.paginaOra !== p.numero;
        });
        var bloccateQui = blocchi.filter(function (b) { return numeroDi[b.idPagina] === p.numero; });
        // I20-1189: anche una pagina con sole correzioni dell'editor va nel report
        var corr = correzioni(p.numero) || '';
        var stato = { dentro: dentro, arrivate: arrivate, partite: partite, bloccateQui: bloccateQui, corr: corr,
                 cambiata: arrivate.length > 0 || partite.length > 0 || bloccateQui.length > 0 || corr !== '' };
        // IST-617: anche una pagina aggiunta, tolta o spostata e' cambiata
        if (modDi[p.id]) stato.cambiata = true;
        return stato;
    }
    var cambiate = pagine.filter(function (p) { return statoPagina(p).cambiata; });
    var ferme = pagine.filter(function (p) { return !statoPagina(p).cambiata; });
    var conta = {
        spo: righe.filter(function (r) { return ha(r, 'spo'); }).length,
        pag: righe.filter(function (r) { return ha(r, 'pag'); }).length,
        fuo: righe.filter(function (r) { return ha(r, 'fuo'); }).length,
        eli: righe.filter(function (r) { return ha(r, 'eli'); }).length,
        gru: righe.filter(function (r) { return ha(r, 'sta') || ha(r, 'uni') || ha(r, 'cam'); }).length,
        lar: righe.filter(function (r) { return ha(r, 'lar'); }).length,
        mod: righe.filter(function (r) { return ha(r, 'mod'); }).length,
        blo: blocchi.length,
        fermi: righe.length - toccate.length
    };

    var h = [];
    // la striscia bordeaux coi pulsanti: nella finestra dell'ESPORTA PDF non ci va, quel documento
    // e' fatto per essere stampato e non ha niente da premere
    if (o.conBarra !== false) h.push('<div class="rp_barra">' +
           '<b>REPORT DELLE MODIFICHE</b>' +
           '<span>il timone del Marketing, pagina per pagina</span>' +
           '<span class="destra">' +
           '<button type="button" id="rp_esporta">ESPORTA PDF</button>' +
           '<button type="button" class="vuoto" id="rp_stampa">STAMPA</button>' +
           '<button type="button" class="vuoto" id="rp_chiudi">CHIUDI</button>' +
           '</span></div>');
    h.push('<div class="rp_foglio">');

    // ---- intestazione
    h.push('<div class="rp_testa">' +
           '<h1>Report delle modifiche del timone</h1>' +
           '<div class="vol">' + rpEsc(piano.titolo || '') +
           ' &ndash; versione n&deg; ' + rpEsc(piano.versione) +
           (piano.promo ? ' &middot; promo ' + rpEsc(piano.promo) : '') + '</div>' +
           '<div class="riga">Piano del timone n&deg; ' + rpEsc(piano.id) +
           ' &middot; salvataggi fatti finora: ' + rpEsc(piano.revisione) +
           (piano.dataSalvataggio
               ? ' &middot; ultimo salvataggio ' + rpEsc(rpData(piano.dataSalvataggio, true)) +
                 (piano.chiHaSalvato ? ' da ' + rpEsc(piano.chiHaSalvato) : '')
               : ' &middot; mai salvato') +
           '</div>' +
           '<div class="riga">Foglio stampato il ' + rpEsc(rpData(new Date().toISOString(), true)) +
           (chiStampa ? ' da ' + rpEsc(chiStampa) : '') + '</div>' +
           '</div>');

    // ---- come si legge
    h.push('<div class="rp_come"><h2>COME SI LEGGE QUESTO FOGLIO</h2><ol>' +
           '<li>Si mettono a confronto <b>due cose sole</b>: il volantino <b>com\'era impaginato</b> ' +
           'quando l\'Agenzia ha aperto il timone, e <b>com\'&egrave; adesso</b> nel piano che il ' +
           'Marketing ha salvato.</li>' +
           '<li>Si va <b>in ordine, dalla pagina 1 all\'ultima</b>, ma <b>solo le pagine su cui ' +
           '&egrave; cambiato qualcosa</b>: le altre sono elencate in una riga, sotto le etichette. ' +
           'Sotto ogni pagina ci sono solo le referenze su cui &egrave; stato fatto qualcosa; di ' +
           'quelle rimaste al loro posto si dice soltanto quante sono.</li>' +
           '<li><b>VEDI PREVIEW</b>, in fondo a ogni pagina, mette a confronto <b>PRIMA</b>, la ' +
           'pagina com\'&egrave; arrivata su Correggo, e <b>DOPO</b>, lo schema del piano salvato: ' +
           'le caselle della griglia con foto, codici e prezzi, le caselle tenute e, colorate come ' +
           'le etichette, le referenze cambiate. Lo schema non &egrave; il volantino nuovo: &egrave; ' +
           'quello che l\'Agenzia deve impaginare. <b>MOSTRA PREVIEW COMPLETA</b>, in fondo al ' +
           'report, fa vedere le preview di <b>tutte le pagine</b>, anche quelle senza modifiche ' +
           '(segnate cos&igrave;), una dopo l\'altra; nel foglio stampato e nel PDF sono ' +
           '<b>in coda</b>, una per foglio.</li>' +
           '<li>A schermo le <b>etichette sopra le pagine fanno da filtro</b>: togliendo la spunta ' +
           'si nascondono le referenze che non le hanno, e le pagine rimaste vuote. La stampa e il ' +
           'PDF contengono sempre tutto.</li>' +
           '<li>Sotto ogni pagina, in <b>CORREZIONI NELL\'EDITOR</b>, ci sono le note, i timbri e ' +
           'gli Edit avanzato di quella pagina, come nel report dell\'editor. Si confermano ' +
           'nell\'editor, non qui. Una pagina che ha solo correzioni compare comunque.</li>' +
           '<li>In fondo al foglio ci sono le cose che non stanno su una pagina: le referenze ' +
           '<b>tolte dal volantino</b> e quelle <b>eliminate</b>. Le <b>caselle tenute per la ' +
           'grafica</b> sono sotto la loro pagina.</li>' +
           '<li>Se il Marketing ha spostato una referenza e poi l\'ha rimessa dov\'era, qui non ' +
           'compare: il foglio dice <b>come &egrave; adesso</b>, non tutti i passaggi.</li>' +
           '</ol>' +
           '<span class="att"><b>Attenzione ai numeri, sono due cose diverse.</b><br>' +
           '&laquo;<b>3&deg; in ordine di lettura</b>&raquo; &egrave; il posto di partenza: il terzo ' +
           'prodotto della pagina impaginata, contando dall\'alto a sinistra e andando per righe. ' +
           'Non &egrave; una casella, perch&eacute; l\'impaginato non ha una griglia.<br>' +
           '&laquo;<b>casella 3</b>&raquo; &egrave; il posto di arrivo: la casella della griglia ' +
           'scelta nel timone per quella pagina. Anche le caselle si contano per righe: prima riga ' +
           'da sinistra a destra, poi la seconda.</span></div>');

    // ---- i numeri
    function num(n, testo) {
        return '<div class="n' + (n ? '' : ' zero') + '"><b>' + n + '</b><span>' + testo + '</span></div>';
    }
    h.push('<div class="rp_numeri">' +
           num(conta.spo, 'spostate di casella, nella stessa pagina') +
           num(conta.pag, rpPlurale(conta.pag, 'finita su un\'altra pagina', 'finite su un\'altra pagina')) +
           num(conta.fuo, 'tolte dal volantino') +
           num(conta.eli, 'eliminate') +
           num(conta.gru, 'staccate o unite a un gruppo') +
           num(conta.lar, 'allargate su pi&ugrave; caselle') +
           num(conta.mod, rpPlurale(conta.mod, 'gruppo modificato', 'gruppi modificati')) +
           num(conta.blo, 'caselle tenute per la grafica') +
           num(conta.fermi, 'rimaste dove erano') +
           '</div>');

    // ---- legenda
    var leg = [
        ['spo', 'ha cambiato casella, ma &egrave; rimasta nella stessa pagina'],
        ['pag', 'adesso sta su un\'altra pagina del volantino'],
        ['fuo', 'non va stampata: resta nell\'elenco del timone, fuori dalle pagine'],
        ['eli', 'buttata via dal piano: per il Marketing non esiste pi&ugrave;'],
        ['sta', 'sull\'impaginato stava in un box insieme ad altre referenze, adesso ha una casella sua'],
        ['uni', 'adesso condivide la casella con altre referenze'],
        ['lar', 'occupa pi&ugrave; di una casella della griglia'],
        ['bor', 'il bordo con la referenza accanto &egrave; stato spostato: prende un pezzo di casella in pi&ugrave; ' +
                'o in meno, ma le caselle e i posti restano quelli'],
        ['mod', 'il Marketing ha corretto il gruppo (prezzi, descrizione, foto o loghi): ' +
                'le correzioni sono scritte sotto e vanno riportate a mano']
    ];
    h.push('<div class="rp_legenda"><h2>LE ETICHETTE COLORATE</h2>' +
           leg.map(function (x) {
               var e = RP_ETICHETTE[x[0]];
               return '<div><span class="bdg ' + e[0] + '">' + e[1] + '</span> ' + x[1] + '</div>';
           }).join('') +
           '<div><span class="bdg blo">CASELLA TENUTA</span> una casella vuota che il Marketing ha ' +
           'bloccato perch&eacute; l&igrave; ci va un elemento grafico</div>' +
           '<div><span class="bdg cor">CORREZIONI</span> le correzioni fatte nell\'editor sulla pagina: ' +
           'note, timbri, Edit avanzato</div></div>');

    // ---- I20-1189: le pagine senza modifiche, che non hanno una sezione
    h.push('<div class="rp_ferme">' + (ferme.length
        ? '<b>' + rpPlurale(ferme.length, 'Pagina senza modifiche', 'Pagine senza modifiche') +
          '</b>, non ' + rpPlurale(ferme.length, 'mostrata', 'mostrate') + ': ' +
          ferme.map(function (p) { return p.aggiunta ? 'aggiunta' : p.numero; }).join(', ') + '.'
        : 'Su <b>tutte le pagine</b> &egrave; cambiato qualcosa.') +
        (o.correzioniErrore ? '<br>Correzioni dell\'editor non disponibili: ' + rpEsc(o.correzioniErrore) : '') +
        '</div>');

    /* ---- IST-617: LE PAGINE aggiunte, tolte e spostate, prima di tutto il resto: cambiano i numeri
       di tutto il volantino. Si riportano DOPO aver confermato le correzioni del Report Correggo nel
       Plugin, che usano i numeri delle pagine di adesso. */
    if (modPagine.length) {
        h.push('<div class="rp_sez rp_pagine_mod"><h2 class="rp_pag">LE PAGINE DEL VOLANTINO' +
               '<span class="gri">aggiunte, tolte e spostate nel menab&ograve; avanzato</span></h2><div class="rp_pagina">' +
               '<div class="rp_nota"><b>Prima conferma le correzioni</b> nel Report Correggo del Plugin, poi ' +
               'sistema le pagine in InDesign: le correzioni usano i numeri delle pagine di adesso.</div>' +
               modPagine.map(function (m) {
                   return '<div class="rp_niente"><span class="flag">' +
                          (m.tipo === 'agg' ? 'AGGIUNTA' : m.tipo === 'tol' ? 'TOLTA' : 'SPOSTATA') + '</span> ' +
                          m.testo + '</div>';
               }).join('') + '</div></div>');
    }

    /* ---- I20-1189: IL FILTRO, solo a schermo. Una spunta per ogni etichetta che nel report c'e'
       davvero; si vede chi ha almeno un'etichetta accesa. Lo fa funzionare disegnaReport. */
    var presenti = [];
    righe.forEach(function (r) {
        r.tipi.forEach(function (t) { if (RP_ETICHETTE[t] && presenti.indexOf(t) < 0) presenti.push(t); });
    });
    if (blocchi.length) presenti.push('blo');
    if (pagine.some(function (p) { return (correzioni(p.numero) || '') !== ''; })) presenti.push('cor');
    if (aSchermo && presenti.length) {
        var ordine = Object.keys(RP_ETICHETTE).concat(['blo', 'cor']);
        presenti.sort(function (a, b) { return ordine.indexOf(a) - ordine.indexOf(b); });
        h.push('<div class="rp_filtro"><b>FILTRA</b>' + presenti.map(function (t) {
            var e = t === 'blo' ? ['blo', 'CASELLA TENUTA'] : t === 'cor' ? ['cor', 'CORREZIONI'] : RP_ETICHETTE[t];
            return '<label><input type="checkbox" data-filtro="' + t + '" checked>' +
                   '<span class="bdg ' + e[0] + '">' + e[1] + '</span></label>';
        }).join('') + '<button type="button" data-filtro-tutte>SELEZIONA TUTTE</button>' +
               '<button type="button" data-filtro-nessuna>DESELEZIONA TUTTE</button></div>');
    }

    // ---------------------------------------------------------------- una sezione per ogni pagina
    function cartoncino(r) {
        var info = infoRef(r.codice, r.voce) || {};
        var foto = info.foto || '';
        var descrizione = info.descrizione || r.descrizione;
        var s = '<div class="rp_riga" data-tipi="' + r.tipi.join(' ') + '"><div class="rp_foto">' +
                (foto ? '<img src="' + rpEsc(foto) + '" alt="">'
                      : '<img class="nofoto" src="' + rpEsc(nofoto) + '" alt="nessuna foto">') +
                '</div><div class="rp_corpo">';
        s += '<div>' + r.tipi.map(function (t) {
            var e = RP_ETICHETTE[t]; return e ? '<span class="bdg ' + e[0] + '">' + e[1] + '</span>' : '';
        }).join('') + '</div>';
        s += '<div class="rp_cod">' + rpEsc(r.codice) + '</div>';
        s += '<div class="rp_des">' + rpEsc(descrizione) + '</div>';
        var tec = [];
        if (r.prezzo) tec.push('prezzo sul volantino <b>' + rpEsc(r.prezzo) + '</b>');
        if (r.meccanica) tec.push('meccanica <b>' + rpEsc(r.meccanica) + '</b>');
        if (tec.length) s += '<div class="rp_tec">' + tec.join(' &middot; ') + '</div>';

        var prima = r.paginaPrima
            ? 'pagina ' + r.paginaPrima + (r.ordinePrima ? ' &middot; ' + r.ordinePrima + '&deg; in ordine di lettura' : '')
            : 'non era impaginata';
        var ora;
        if (r.tipi.indexOf('eli') >= 0) ora = 'eliminata dal piano';
        else if (r.tipi.indexOf('fuo') >= 0) ora = 'fuori dal volantino';
        else if (r.tipi.indexOf('sos') >= 0) ora = 'in sospeso, senza un posto';
        else if (r.paginaOra) ora = nomePaginaOra(r.paginaOra) + (r.casellaOra ? ' &middot; casella ' + r.casellaOra : '');
        else ora = 'senza posto';
        s += '<div class="rp_dove">' +
             '<span class="q"><u>DOV\'ERA</u>' + prima + '</span>' +
             '<span class="fre">&rarr;</span>' +
             '<span class="q"><u>ADESSO</u>' + ora + '</span></div>';

        var note = [];
        if (r.tipi.indexOf('sta') >= 0 && r.stavaCon.length)
            note.push('Sull\'impaginato stava in un box solo insieme a <b>' +
                      rpEsc(r.stavaCon.join(', ')) + '</b>: adesso ha una casella sua.');
        if (r.conChi.length)
            note.push('Adesso divide la casella con: <b>' + rpEsc(r.conChi.join(', ')) + '</b>' +
                      (r.voce.posizione ? ' (la casella la tiene questa referenza)' : '') + '.');
        var col = r.voce.colonne || 1, rig = r.voce.righe || 1;
        if (col > 1 || rig > 1)
            note.push('Occupa <b>' + (col * rig) + ' caselle</b> (' + col + ' in larghezza, ' +
                      rig + ' in altezza), a partire da quella indicata.');
        if (note.length) s += '<div class="rp_nota">' + note.join('<br>') + '</div>';
        s += rpModifica(r.voce.modificaGruppo);
        return s + '</div></div>';
    }

    cambiate.forEach(function (p) {
        var sp = statoPagina(p);
        var dentro = sp.dentro, arrivate = sp.arrivate, partite = sp.partite, bloccateQui = sp.bloccateQui;
        var fermi = dentro.length - arrivate.length;

        // quante caselle sono davvero occupate: un gruppo ne prende una, un allargamento piu' di una
        var occupate = 0;
        dentro.forEach(function (r) {
            if (r.voce.posizione) occupate += (r.voce.colonne || 1) * (r.voce.righe || 1);
        });
        var libere = Math.max(0, p.capienza - occupate - bloccateQui.length);
        var gri;
        if (p.griglia) {
            gri = 'griglia ' + p.griglia + ' = ' + p.capienza + ' caselle &middot; ' +
                  occupate + ' ' + rpPlurale(occupate, 'occupata', 'occupate') + ' &middot; ' +
                  libere + ' ' + rpPlurale(libere, 'libera', 'libere');
            if (bloccateQui.length)
                gri += ' &middot; ' + bloccateQui.length + ' ' +
                       rpPlurale(bloccateQui.length, 'tenuta', 'tenute') + ' per la grafica';
        } else {
            gri = 'nessuna griglia scelta: la pagina &egrave; ancora come era impaginata';
        }
        var flag = '';
        if (p.bloccata) flag += '<span class="flag">SEGNATA COME BLOCCATA</span>';
        // IST-617: dove le pagine si gestiscono lo dice flagPagina; altrove resta com'era
        if (!gp && !p.attiva) flag += '<span class="flag">SEGNATA COME SPENTA</span>';
        if (!gp && p.ordine && p.ordine !== p.numero) flag += '<span class="flag">ORDINE DI STAMPA: ' + p.ordine + '</span>';
        flag += flagPagina(p);

        // I20-1189: la sezione intera, cosi' il filtro la puo' nascondere quando resta vuota
        h.push('<div class="rp_sez" data-pagina="' + p.numero + '">');
        h.push('<h2 class="rp_pag">' + titoloPagina(p) + '<span class="gri">' + gri + '</span>' + flag + '</h2>');
        h.push('<div class="rp_pagina">');
        // Michele si accorgerebbe subito dello scarto: 19 referenze in 9 caselle sembra un errore
        // e invece e' il gruppo, che prende una casella sola. Va detto, non lasciato indovinare.
        if (p.griglia && dentro.length > occupate) {
            h.push('<div class="rp_niente">Su questa pagina ci sono <b>' + dentro.length +
                   ' referenze</b> in <b>' + occupate + ' ' +
                   rpPlurale(occupate, 'casella', 'caselle') + '</b>: le referenze raggruppate ' +
                   'stanno tutte in una casella sola.</div>');
        }
        if (!gp && (p.bloccata || !p.attiva)) {
            h.push('<div class="rp_niente">Nel piano questa pagina risulta <b>' +
                   (p.bloccata ? 'bloccata' : '') + (p.bloccata && !p.attiva ? ' e ' : '') +
                   (!p.attiva ? 'spenta' : '') + '</b>: non l\'ha fatto il timone, che oggi non ha ' +
                   'nessun pulsante per farlo; arriva dal piano com\'era quando &egrave; stato aperto.</div>');
        }
        if (sp.cambiata) {   // sempre vero: le pagine ferme non arrivano qui (I20-1189)
            arrivate.sort(function (a, b) { return (a.casellaOra || 99) - (b.casellaOra || 99); });
            arrivate.forEach(function (r) { h.push(cartoncino(r)); });
            if (partite.length) {
                h.push('<div class="rp_nota" style="margin-top:10px"><b>Queste referenze erano su questa ' +
                       'pagina e non ci sono pi&ugrave;:</b><br>' +
                       partite.map(function (r) {
                           // I20-1189: ogni riga con le sue etichette, per il filtro
                           var dove = r.tipi.indexOf('eli') >= 0 ? 'eliminata'
                               : r.tipi.indexOf('fuo') >= 0 ? 'tolta dal volantino'
                               : r.paginaOra ? 'spostata alla pagina ' + r.paginaOra +
                                 (r.casellaOra ? ', casella ' + r.casellaOra : '')
                               : 'senza posto';
                           var i2 = infoRef(r.codice, r.voce) || {};
                           return '<div class="rp_partita" data-tipi="' + r.tipi.join(' ') + '">&bull; ' +
                                  rpEsc(r.codice) + ' &mdash; ' +
                                  rpEsc(i2.descrizione || r.descrizione) +
                                  ' &rarr; <b>' + dove + '</b></div>';
                       }).join('') + '</div>');
            }
            if (bloccateQui.length) {
                h.push('<div class="rp_nota" data-tipi="blo"><span class="bdg blo">CASELLA TENUTA</span> ' +
                       rpPlurale(bloccateQui.length, 'la casella', 'le caselle') + ' ' +
                       bloccateQui.map(function (b) { return b.posizione; }).join(', ') +
                       ' ' + rpPlurale(bloccateQui.length, 'resta vuota', 'restano vuote') +
                       ': il Marketing ' + rpPlurale(bloccateQui.length, 'la', 'le') +
                       ' ha bloccata per un elemento grafico.</div>');
            }
            if (fermi > 0) {
                h.push('<div class="rp_niente">Le altre <b>' + fermi + '</b> ' +
                       rpPlurale(fermi, 'referenza', 'referenze') + ' di questa pagina ' +
                       rpPlurale(fermi, '&egrave;', 'sono') + ' rimaste dove ' +
                       rpPlurale(fermi, 'era', 'erano') + '.</div>');
            }
        }
        // I20-1189: le correzioni dell'editor su questa pagina, come nel report dell'editor
        if (sp.corr)
            h.push('<div class="rp_corr" data-tipi="cor"><div class="rp_corr_tit">CORREZIONI NELL\'EDITOR</div>' +
                   sp.corr + '</div>');
        if (anteprima && aSchermo)
            h.push('<button type="button" class="rp_vedi" data-anteprima="' + p.numero + '">VEDI PREVIEW</button>');
        h.push('</div></div>');
    });

    // ------------------------------------------------------------------ quello che non sta in pagina
    h.push('<div class="rp_fine">');
    var fuori = righe.filter(function (r) { return r.tipi.indexOf('fuo') >= 0; });
    h.push('<div class="rp_sez"><h2 class="rp_pag">TOLTE DAL VOLANTINO<span class="gri">non vanno stampate, ma restano ' +
           'nell\'elenco del timone e si possono rimettere dentro</span></h2><div class="rp_pagina">');
    if (!fuori.length) h.push('<div class="rp_niente">Nessuna referenza &egrave; stata tolta dal volantino.</div>');
    else fuori.forEach(function (r) { h.push(cartoncino(r)); });
    h.push('</div></div>');

    var eli = righe.filter(function (r) { return r.tipi.indexOf('eli') >= 0; });
    h.push('<div class="rp_sez"><h2 class="rp_pag">ELIMINATE<span class="gri">buttate via dal piano del Marketing</span></h2>' +
           '<div class="rp_pagina">');
    if (!eli.length) h.push('<div class="rp_niente">Nessuna referenza &egrave; stata eliminata.</div>');
    else eli.forEach(function (r) { h.push(cartoncino(r)); });
    h.push('</div></div>');

    h.push('<div class="rp_coda">Le referenze <b>in sospeso</b> non compaiono in questo foglio: il ' +
           'timone non si lascia salvare finch&eacute; ce n\'&egrave; anche una sola, quindi in un ' +
           'piano salvato non ce ne sono mai.<br>' +
           'Il foglio &egrave; fatto con i dati del piano salvato: se il Marketing salva di nuovo, ' +
           'basta riaprire il report per averlo aggiornato.</div>');
    h.push('</div>');   // rp_fine

    /* I20-1189: IN CODA, LE PREVIEW DI TUTTE LE PAGINE, prima a sinistra e dopo a destra, una per
       foglio: anche quelle senza modifiche, segnate cosi' (revisione del 03/11: «voglio vedere tutte
       quante le pagine»). Si stampano e vanno nel PDF; a schermo le apre MOSTRA PREVIEW COMPLETA. */
    if (anteprima && pagine.length) {
        // I20-1189: a schermo le apre MOSTRA PREVIEW COMPLETA (disegnaReport); il bottone non si stampa
        if (aSchermo)
            h.push('<button type="button" class="rp_vedi rp_vedi_tutte" data-anteprime-tutte>MOSTRA PREVIEW COMPLETA</button>');
        h.push('<div class="rp_solo_stampa">');
        pagine.forEach(function (p, i) {
            var ferma = cambiate.indexOf(p) < 0;
            h.push('<div class="rp_ante_blocco">' +
                   (i === 0 ? '<h2 class="rp_pag">PREVIEW DI TUTTE LE PAGINE</h2>' : '') +
                   '<h2 class="rp_pag">' + titoloPagina(p) + flagPagina(p) +
                   (ferma ? '<span class="flag">SENZA MODIFICHE</span>' : '') + '</h2><div class="rp_pagina">' +
                   anteprima(p.numero) + '</div></div>');
        });
        h.push('</div>');
    }
    h.push('</div>');   // rp_foglio
    return h.join('');
}

    /* la scheda della singola referenza: foto e descrizione, dalle schede di Istanta gia' in casa */
    function rpInfoRef(codice, v) {
        if (!v || !v.idElemento) return {};
        var s = schedePerBox[String(v.idElemento)];
        if (!s || s.stato !== 'ok') return {};
        var mia = null;
        (s.foto || []).forEach(function (x) {
            if (!mia && String(x.codice || '').trim() === String(codice).trim()) mia = x;
        });
        if (!mia) return {};
        return {
            foto: (mia.guidFoto || '').trim() ? miniaturaDi(mia.guidFoto, 220) : '',
            descrizione: rpPulisci(mia.descrizione)
        };
    }

    /* I20-1189: LA PREVIEW DI UNA PAGINA, per il report. A sinistra la pagina com'e' arrivata su
       Correggo (l'immagine dell'editor), a destra lo SCHEMA del piano salvato, disegnato con la
       stessa geometria del timone (riquadro, rettangoloDi, cellaDi): caselle della griglia, in ogni
       casella foto, codici e prezzo di chi la tiene, caselle tenute col divieto. Il bordo ha il
       colore della prima etichetta della referenza (del gruppo), grigio se non e' cambiata.
       Senza griglia le referenze restano al loro posto originale, come le disegna il timone.
       Lo schema non e' il volantino nuovo: e' quello che l'Agenzia deve impaginare. */
    var RP_COLORE = { spo: '#b8860b', pag: '#1f5fd0', sta: '#6b3fa0', uni: '#6b3fa0', cam: '#6b3fa0',
                      lar: '#1d7a4f', bor: '#1d7a4f', mod: '#0f6e8c' };
    /* IST-674: nella casella DOPO al massimo tre codici (il primario e due secondari), poi «…»: con
       tanti codici la casella diventava un muro di numeri. Tutti i codici restano nell'elenco sotto. */
    var RP_MAX_CODICI_CASELLA = 3;

    function rpAnteprima(p, numero) {
        var pagina = (p.pagine || []).filter(function (x) { return x.numero === numero; })[0];
        if (!pagina) return '';
        var pw = Number(pagina.larghezza), ph = Number(pagina.altezza);
        var forma = (pw && ph) ? 'aspect-ratio: ' + pw + ' / ' + ph + ';' : 'aspect-ratio: 0.7;';
        function pc(q) {
            return 'left:' + (q.x / pw * 100) + '%;top:' + (q.y / ph * 100) + '%;' +
                   'width:' + (q.w / pw * 100) + '%;height:' + (q.h / ph * 100) + '%;';
        }

        // com'era: la pagina vera, la stessa immagine dell'editor
        var img = document.querySelector('.foglio:not(.tim_aggiunta)[data-numero="' + numero + '"] img.pagina');
        var via = img && !pagina.aggiunta ? img.getAttribute('src') : '';
        var vecchia = '<div class="pg" style="' + forma + '">' +
            (via ? '<img src="' + rpEsc(via) + '" alt="pagina ' + numero + '">'
                 // IST-617: una pagina aggiunta nell'impaginato non c'era
                 : '<div class="vuota">' + (pagina.aggiunta ? 'Pagina aggiunta nel menab&ograve; avanzato: nell\'impaginato non c\'era'
                                                            : 'Immagine della pagina non disponibile') + '</div>') + '</div>';
        if (p.gestionePagine === true && pagina.attiva === false)
            return '<div class="rp_ante">' +
                '<div class="lato"><div class="tit">PRIMA <small>arrivata su Correggo</small></div>' + vecchia + '</div>' +
                '<div class="lato"><div class="tit">DOPO <small>pagina tolta</small></div><div class="pg" style="' + forma +
                '"><div class="vuota">Pagina tolta dal volantino</div></div></div></div>';

        // il piano: le etichette di ogni voce, per il colore del bordo
        var tipiDi = {};
        rpConfronta(p).forEach(function (r) { tipiDi[r.voce.id] = r.tipi; });
        var voci = (p.voci || []).filter(function (v) { return v.stato === 0 && v.idPagina === pagina.id; });
        var dentro = voci.filter(function (v) { return !!v.posizione; });
        var conGriglia = pagina.righe > 0 && pagina.colonne > 0;
        // la griglia sta nel riquadro dei box dell'impaginato della pagina, come nel timone (IST-622)
        var r = conGriglia ? riquadro(boxDellImpaginato(p, numero), pagina) : null;
        // IST-623: con i bordi spostati, come nel menabo'
        var bordiPagina = conGriglia ? spostamentiBordi(pagina, dentro) : {};
        var nuova = [];
        // IST-669: i prodotti della pagina, una voce per casella: primario e poi i secondari del gruppo
        var prodotti = [];
        if (pw && ph) {
            if (conGriglia && r) {
                for (var k = 1; k <= pagina.righe * pagina.colonne; k++) {
                    var c = cellaDi(r, pagina, k);
                    if (c) nuova.push('<div class="cl" style="' + pc(c) + '"></div>');
                }
            }
            dentro.forEach(function (v) {
                var q = conGriglia ? rettangoloConBordi(rettangoloDi(r, pagina, v.posizione, v.colonne, v.righe), r, pagina, bordiPagina[v.id])
                    : (v.paginaOrigine === numero ? { x: Number(v.x), y: Number(v.y), w: Number(v.w), h: Number(v.h) } : null);
                if (!q || !q.w || !q.h) return;
                var gruppo = v.idGruppo === null || v.idGruppo === undefined ? [v]
                    : (p.voci || []).filter(function (x) { return x.idGruppo === v.idGruppo; });
                var tipi = [];
                gruppo.forEach(function (x) {
                    (tipiDi[x.id] || []).forEach(function (t) { if (tipi.indexOf(t) < 0) tipi.push(t); });
                });
                var colore = '';
                tipi.forEach(function (t) { if (!colore && RP_COLORE[t]) colore = RP_COLORE[t]; });
                var info = rpInfoRef(v.codice, v) || {};
                // IST-669: il primario e' chi tiene la casella, gli altri del gruppo sono i secondari
                var secondari = gruppo.filter(function (x) { return x !== v; });
                // IST-674: il numerino e' il numero della casella; senza griglia l'ordine nell'elenco
                var numCasella = conGriglia ? (Number(v.posizione) || 0) : prodotti.length + 1;
                prodotti.push({ posizione: Number(v.posizione) || 0, numero: numCasella, voci: [v].concat(secondari) });
                var visibili = secondari.slice(0, RP_MAX_CODICI_CASELLA - 1);
                nuova.push('<div class="cs" style="' + pc(q) + (colore ? 'border-color:' + colore + ';' : '') + '">' +
                    '<span class="num">' + numCasella + '</span>' +
                    (info.foto ? '<img src="' + rpEsc(info.foto) + '" alt="">' : '') +
                    '<span class="cod">' + rpEsc(v.codice) + visibili.map(function (x) {
                        return ', <span class="sec">' + rpEsc(x.codice) + '</span>';
                    }).join('') + (secondari.length > visibili.length ? ', &hellip;' : '') + '</span>' +
                    (v.prezzo ? '<span class="pz">' + rpEsc(v.prezzo) + '</span>' : '') +
                    // IST-624: gli sconti del box sotto il prezzo, uno o due (NON SOCI e SOCI)
                    rpSconti(v).map(function (t) { return '<span class="sc">' + rpEsc(t) + '</span>'; }).join('') +
                    '</div>');
            });
            if (conGriglia && r) (p.blocchi || []).forEach(function (b) {
                if (b.idPagina !== pagina.id) return;
                var c = cellaDi(r, pagina, b.posizione);
                if (c) nuova.push('<div class="cs blo" style="' + pc(c) + '" title="casella tenuta per la grafica">&#8856;</div>');
            });
        }
        return '<div class="rp_ante">' +
            '<div class="lato"><div class="tit">PRIMA <small>arrivata su Correggo</small></div>' + vecchia + '</div>' +
            '<div class="lato"><div class="tit">DOPO <small>' +
            (conGriglia ? 'griglia ' + rpEsc(pagina.griglia) : 'senza griglia: referenze al loro posto') +
            '</small></div><div class="pg" style="' + forma + '">' + nuova.join('') + '</div></div></div>' +
            rpProdottiPagina(prodotti, conGriglia);
    }

    /* IST-669: SOTTO LA PREVIEW, I PRODOTTI DELLA PAGINA (a schermo e nel PDF): una riga per referenza
       con codice e descrizione, nell'ordine delle caselle (senza griglia nell'ordine del piano). In un
       gruppo prima il primario, che tiene la casella, col codice normale; poi i secondari col codice
       in blu, come nella casella DOPO. La descrizione e' quella del report: la scheda di Istanta per
       codice, altrimenti l'etichetta del timone, ma solo per il primario: l'etichetta e' quella del box
       e in un gruppo darebbe ai secondari il nome del primario. Pagina senza referenze: niente elenco.
       IST-674: ogni riga ha davanti il numerino della casella, lo stesso della casella DOPO, e qui ci
       sono tutti i codici, anche quelli che nella casella sono finiti nei «…».
       IST-674 (revisione del 30/12: «me li metti tutti uno sotto all'altro»): una riga per CASELLA, non
       per referenza. Un gruppo sta su una riga sola: tutti i codici con la virgola (primario normale,
       secondari in blu) e in fondo la descrizione del gruppo, cioe' l'etichetta del box; se il box
       non ne ha una (il server ci mette il codice) quella della scheda del primario. Oltre
       RP_CODICI_PER_RIGA codici il carattere dei codici scende in proporzione, fino a RP_CODICI_FONT_MIN:
       si calcola sul numero dei codici e non misurando, cosi' il PDF del server esce uguale allo schermo. */
    var RP_CODICI_PER_RIGA = 6, RP_CODICI_FONT = 10, RP_CODICI_FONT_MIN = 7;

    function rpFontCodici(quanti) {
        if (quanti <= RP_CODICI_PER_RIGA) return RP_CODICI_FONT;
        return Math.max(RP_CODICI_FONT_MIN, Math.floor(RP_CODICI_FONT * RP_CODICI_PER_RIGA / quanti * 10) / 10);
    }

    function rpDescrizioneGruppo(primario) {
        var etichetta = rpPulisci(primario.etichetta);
        if (etichetta && etichetta !== String(primario.codice || '').trim()) return etichetta;
        return (rpInfoRef(primario.codice, primario) || {}).descrizione || etichetta;
    }

    function rpProdottiPagina(prodotti, perPosizione) {
        if (!prodotti.length) return '';
        var ordinati = perPosizione
            ? prodotti.slice().sort(function (a, b) { return a.posizione - b.posizione; }) : prodotti;
        var righe = [];
        ordinati.forEach(function (c) {
            var primario = c.voci[0];
            var numero = '<div class="rp_prod"><span class="num">' + c.numero + '</span>';
            if (c.voci.length === 1) {
                var descrizione = (rpInfoRef(primario.codice, primario) || {}).descrizione || rpPulisci(primario.etichetta);
                righe.push(numero + '<span class="cod">' + rpEsc(primario.codice) + '</span>' +
                           rpEsc(descrizione || '') + '</div>');
                return;
            }
            righe.push(numero + '<span class="codici" style="font-size:' + rpFontCodici(c.voci.length) + 'px">' +
                       c.voci.map(function (x, i) {
                           return '<span class="cod' + (i > 0 ? ' sec' : '') + '">' + rpEsc(x.codice) + '</span>';
                       }).join(', ') + '</span>' + rpEsc(rpDescrizioneGruppo(primario) || '') + '</div>');
        });
        return '<div class="rp_prodotti"><div class="tit">PRODOTTI DELLA PAGINA</div>' +
               '<div class="righe">' + righe.join('') + '</div></div>';
    }

    /* I20-1189: LE CORREZIONI DELL'EDITOR per il report, divise per pagina. Si chiede lo stesso report
       della finestra REPORT dell'editor (/Storico/Report, «incorporato»: solo le voci, versione del
       piano, niente TOTALE ne' OK/VISTO), cosi' i due report dicono le stesse cose con le stesse
       parole. Arriva diviso da «PAG. N» (div.rp_pag) seguiti dalle loro voci (div.rp_voce): qui si
       rimettono sotto il numero di pagina. loading="lazy" si toglie: nel PDF un'immagine pigra puo'
       restare vuota. */
    var correzioniReport = null;    // { versione, stato: 'carico'|'ok'|'errore', perPagina: {}, errore }

    function chiediCorrezioni(p, poi) {
        if (correzioniReport && correzioniReport.versione === p.versione && correzioniReport.stato !== 'errore') {
            // I20-1191: se la richiesta e' in viaggio (REPORT COMPLETO e REPORT insieme) si aspetta lei
            if (correzioniReport.stato === 'ok') poi(); else correzioniReport.attesa.push(poi);
            return;
        }
        var mio = { versione: p.versione, stato: 'carico', perPagina: {}, attesa: [poi] };
        correzioniReport = mio;
        fetch(C4_BASE + 'Storico/Report/' + ID_VOL + '/' + p.versione + '?incorporato=true', { credentials: 'same-origin' })
            .then(function (r) { if (!r.ok || r.redirected) throw new Error(String(r.status)); return r.text(); })
            .then(function (html) {
                var c = document.createElement('div');
                c.innerHTML = html;
                var numero = null;
                Array.prototype.forEach.call(c.children, function (el) {
                    if (el.classList.contains('rp_pag')) {
                        var m = /(\d+)/.exec(el.textContent || '');
                        numero = m ? Number(m[1]) : null;
                    } else if (el.classList.contains('rp_voce') && numero !== null) {
                        el.querySelectorAll('img[loading]').forEach(function (i) { i.removeAttribute('loading'); });
                        // il box resta a parte: la miniatura si mette quando si disegna, con le schede che ci sono
                        (mio.perPagina[numero] = mio.perPagina[numero] || []).push({
                            idBox: el.dataset.box ? Number(el.dataset.box) : null, html: el.outerHTML
                        });
                    }
                });
                mio.stato = 'ok';
            })
            .catch(function (e) {
                mio.stato = 'errore';
                mio.errore = 'il server non ha risposto (' + ((e && e.message) || 'errore') + ').';
            })
            .then(function () { if (correzioniReport === mio) mio.attesa.forEach(function (cb) { cb(); }); });
    }

    /* I20-1189: la miniatura a sinistra di una correzione: la foto della referenza di quel box nel piano
       (chi tiene la casella, se nel box ci sono piu' codici), dalle schede di Istanta gia' in casa.
       Senza box (nota sulla pagina) o senza foto: il «no foto», come per le altre referenze. */
    function miniaturaCorrezione(p, idBox) {
        var voci = idBox ? (p.voci || []).filter(function (v) { return v.idElemento === idBox; }) : [];
        var v = voci.filter(function (x) { return !!x.posizione; })[0] || voci[0];
        var foto = v ? (rpInfoRef(v.codice, v) || {}).foto : '';
        return '<div class="rp_corr_foto">' +
               (foto ? '<img src="' + rpEsc(foto) + '" alt="">'
                     : '<img class="nofoto" src="' + rpEsc(VIA_NOFOTO) + '" alt="nessuna foto">') + '</div>';
    }

    function opzioniCorrezioni(p) {
        var c = correzioniReport;
        return {
            correzioni: function (n) {
                var lista = (c && c.stato === 'ok' && c.perPagina[n]) || [];
                return lista.map(function (x) {
                    // la miniatura entra come primo pezzo della voce, prima dell'etichetta
                    return x.html.replace(/^(<div[^>]*>)/, function (apertura) { return apertura + miniaturaCorrezione(p, x.idBox); });
                }).join('');
            },
            correzioniErrore: c && c.stato === 'errore' ? c.errore : ''
        };
    }

    var elReport = null;

    function pianoSalvato() { return salvato ? JSON.parse(salvato) : null; }

    function disegnaReport() {
        var p = pianoSalvato();
        if (!elReport || !p) return;
        var chi = document.querySelector('.barra_alta .utente');
        var oc = opzioniCorrezioni(p);
        elReport.innerHTML = rpCostruisci(p, {
            infoRef: rpInfoRef,
            nofoto: VIA_NOFOTO,
            chiStampa: chi ? (chi.textContent || '').trim() : '',
            anteprima: function (n) { return rpAnteprima(p, n); },
            correzioni: oc.correzioni,
            correzioniErrore: oc.correzioniErrore
        });
        elReport.querySelector('#rp_chiudi').addEventListener('click', chiudiReport);
        collegaFiltro();
        // I20-1189: VEDI PREVIEW apre la preview della sua pagina sopra il report
        elReport.querySelectorAll('[data-anteprima]').forEach(function (b) {
            b.addEventListener('click', function () { apriAnteprima(p, Number(b.dataset.anteprima)); });
        });
        // I20-1189: MOSTRA PREVIEW COMPLETA apre e richiude, qui sotto, le preview che vanno in stampa
        var bTutte = elReport.querySelector('[data-anteprime-tutte]');
        if (bTutte) bTutte.addEventListener('click', function () {
            var coda = elReport.querySelector('.rp_solo_stampa');
            var aperta = coda.classList.toggle('aperta');
            bTutte.textContent = aperta ? 'NASCONDI PREVIEW COMPLETA' : 'MOSTRA PREVIEW COMPLETA';
            if (aperta) coda.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        elReport.querySelector('#rp_stampa').addEventListener('click', function () {
            /* La classe la mette e la toglie il browser intorno alla stampa: senza il ritardo, su
               Chrome window.print() torna subito e la pagina resterebbe mezza nascosta mentre
               l'anteprima e' ancora aperta. */
            document.body.classList.add('tim_stampa_report');
            window.print();
            setTimeout(function () { document.body.classList.remove('tim_stampa_report'); }, 500);
        });
        elReport.querySelector('#rp_esporta').addEventListener('click', esportaPdf);
    }

    /* I20-1189: IL FILTRO PER ETICHETTE, solo a schermo. Ogni cartoncino, riga «non ci sono piu'» e
       nota delle caselle tenute porta le sue etichette in data-tipi: si nasconde (classe rp_via, che
       vale solo a schermo) se non ne ha nessuna accesa. Una pagina senza piu' niente di visibile si
       nasconde tutta. Il filtro si perde riaprendo il report: e' un modo di guardare, non un dato. */
    function collegaFiltro() {
        var barra = elReport.querySelector('.rp_filtro');
        if (!barra) return;
        function applica() {
            var accese = [];
            barra.querySelectorAll('[data-filtro]').forEach(function (cb) {
                cb.parentNode.classList.toggle('spento', !cb.checked);
                if (cb.checked) accese.push(cb.dataset.filtro);
            });
            elReport.querySelectorAll('[data-tipi]').forEach(function (el) {
                // senza etichette non c'e' niente da filtrare: resta sempre
                if (!el.dataset.tipi) { el.classList.remove('rp_via'); return; }
                var suoi = el.dataset.tipi.split(' ');
                var visibile = suoi.some(function (t) { return accese.indexOf(t) >= 0; });
                el.classList.toggle('rp_via', !visibile);
            });
            elReport.querySelectorAll('.rp_sez').forEach(function (s) {
                var conTipi = s.querySelectorAll('[data-tipi]');
                if (!conTipi.length) { s.classList.remove('rp_via'); return; }
                var qualcuno = false;
                conTipi.forEach(function (el) { if (!el.classList.contains('rp_via')) qualcuno = true; });
                s.classList.toggle('rp_via', !qualcuno);
            });
            // la nota «queste referenze erano su questa pagina» senza righe visibili si nasconde
            elReport.querySelectorAll('.rp_partita').forEach(function (el) {
                var nota = el.parentNode;
                var qualcuna = Array.prototype.some.call(nota.querySelectorAll('.rp_partita'),
                    function (x) { return !x.classList.contains('rp_via'); });
                nota.classList.toggle('rp_via', !qualcuna);
            });
        }
        barra.querySelectorAll('[data-filtro]').forEach(function (cb) { cb.addEventListener('change', applica); });
        barra.querySelector('[data-filtro-tutte]').addEventListener('click', function () {
            barra.querySelectorAll('[data-filtro]').forEach(function (cb) { cb.checked = true; });
            applica();
        });
        barra.querySelector('[data-filtro-nessuna]').addEventListener('click', function () {
            barra.querySelectorAll('[data-filtro]').forEach(function (cb) { cb.checked = false; });
            applica();
        });
    }

    function apriAnteprima(p, numero) {
        chiudiAnteprima();
        var v = document.createElement('div');
        v.className = 'rp_ante_velo';
        v.innerHTML = '<div class="fin"><div class="testa"><b>PREVIEW &ndash; PAGINA ' + numero + '</b>' +
                      '<button type="button">CHIUDI</button></div>' + rpAnteprima(p, numero) + '</div>';
        v.querySelector('button').addEventListener('click', chiudiAnteprima);
        v.addEventListener('click', function (ev) { if (ev.target === v) chiudiAnteprima(); });
        elReport.appendChild(v);
    }

    function chiudiAnteprima() {
        var v = elReport ? elReport.querySelector('.rp_ante_velo') : null;
        if (v) v.remove();
        return !!v;
    }

    /* ======================================================================================
       ESPORTA PDF: IL FILE VA DIRETTO NEI DOWNLOAD (j315).

       Michele, 29/09: «quando faccio esporta pdf deve andare direttamente nei download.. fine non
       devi fare nient'altro».

       COME: il browser disegna il report - e' lui che ha il piano e le foto - e lo manda al
       server, che lo passa al motore di stampa di Chrome e lo rimanda come ALLEGATO. Un allegato
       il browser lo scarica e basta: nessuna finestra, nessuna scelta da fare, il file finisce nei
       Download col nome giusto.

       LE FOTO VANNO DENTRO IL FOGLIO, come data:. Il motore sul server gira SENZA RETE di
       proposito (vedi Servizi/ServizioPdf.cs), e comunque non avrebbe la sessione dell'utente per
       chiedere /Foto/Miniatura, che e' protetto: mandando gli indirizzi, il PDF uscirebbe con
       tutti i buchi al posto delle foto. Quindi prima si scaricano qui - dal browser, che e'
       autenticato e le ha gia' in cache - e si infilano dentro l'HTML.

       IL TRABOCCHETTO DEGLI INDIRIZZI: dentro l'HTML gli indirizzi delle miniature sono scritti
       con &amp; (ci passano da rpEsc, che e' giusto che ci sia), ma per chiederli al server ci
       vuole la & vera. Chi lo dimentica scarica zero foto e non capisce perche'.

       SE QUALCOSA NON VA - il motore non c'e', il server risponde male, il foglio e' troppo
       grosso - non si resta con un pulsante muto: si dice cos'e' successo e si ricorda che con
       STAMPA si puo' sempre scegliere «Salva come PDF». */
    function nomeFilePdf(p) {
        var d = new Date();
        function z(n) { return (n < 10 ? '0' : '') + n; }
        var data = z(d.getDate()) + '-' + z(d.getMonth() + 1) + '-' + d.getFullYear();
        var titolo = String(p.titolo || 'volantino')
            // i caratteri che nei nomi dei file non si possono usare: via, sennò il browser
            // propone un nome tagliato a meta' o rifiuta il salvataggio
            .replace(/[\\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
        return 'Report timone - ' + titolo + ' - v' + (p.versione || 0) + ' - ' + data;
    }

    /* TASK-d127ca4e: LE IMMAGINI DEL PDF A 1600 PIXEL. Le preview in coda portano le pagine vere del
       volantino, alla risoluzione che serve all'editor per lo zoom: un volantino di 40 pagine
       superava i 26 MB che il server accetta (29/12, Coop, volantino 145: 28,6 MB, errore 500).
       Nel PDF una pagina sta in mezza A4, circa 9 cm: 1600 pixel sono gia' piu' di 400 punti per
       pollice. Si ridisegna solo l'immagine piu' larga di 1600 pixel, con le sue proporzioni, in
       JPEG a qualita' 0,8, su fondo bianco (un PNG trasparente in JPEG uscirebbe nero). Le
       miniature dei box (220 pixel) restano come sono; se qualcosa non va resta l'originale. */
    var PDF_LARGHEZZA_MASSIMA = 1600;
    var PDF_QUALITA_JPEG = 0.8;

    function riduciPerIlPdf(dataUrl) {
        return new Promise(function (risolvi) {
            var img = new Image();
            img.onload = function () {
                var w = img.naturalWidth, h = img.naturalHeight;
                if (!w || !h || w <= PDF_LARGHEZZA_MASSIMA) { risolvi(dataUrl); return; }
                var nuovaAltezza = Math.round(h * PDF_LARGHEZZA_MASSIMA / w);
                try {
                    var tela = document.createElement('canvas');
                    tela.width = PDF_LARGHEZZA_MASSIMA;
                    tela.height = nuovaAltezza;
                    var g = tela.getContext('2d');
                    g.fillStyle = '#fff';
                    g.fillRect(0, 0, PDF_LARGHEZZA_MASSIMA, nuovaAltezza);
                    g.drawImage(img, 0, 0, PDF_LARGHEZZA_MASSIMA, nuovaAltezza);
                    risolvi(tela.toDataURL('image/jpeg', PDF_QUALITA_JPEG));
                } catch (e) {
                    risolvi(dataUrl);
                }
            };
            img.onerror = function () { risolvi(dataUrl); };
            img.src = dataUrl;
        });
    }

    /* Le immagini dentro l'HTML: si scaricano e si rimettono come data:, ridotte a 1600 pixel
       (riduciPerIlPdf). Quella che non arriva si lascia com'e' - nel PDF sara' un buco, ma il resto
       del foglio si salva. */
    function foteDentro(html) {
        var vie = [];
        var re = /src="([^"]+)"/g, m;
        while ((m = re.exec(html)) !== null) {
            var u = m[1];
            if (u.indexOf('data:') === 0 || vie.indexOf(u) >= 0) continue;
            vie.push(u);
        }
        if (!vie.length) return Promise.resolve(html);
        return Promise.all(vie.map(function (u) {
            // la & vera, non &amp;: vedi il trabocchetto nel commento in cima
            var vero = u.replace(/&amp;/g, '&');
            return fetch(vero, { credentials: 'same-origin' }).then(function (r) {
                return r.ok ? r.blob() : null;
            }).then(function (b) {
                if (!b) return null;
                return new Promise(function (risolvi) {
                    var l = new FileReader();
                    l.onload = function () { risolvi(String(l.result)); };
                    l.onerror = function () { risolvi(null); };
                    l.readAsDataURL(b);
                });
            }).then(function (dato) {
                return dato ? riduciPerIlPdf(dato) : null;
            }).catch(function () { return null; });
        })).then(function (dati) {
            var fuori = html;
            vie.forEach(function (u, i) {
                if (!dati[i]) return;
                fuori = fuori.split('src="' + u + '"').join('src="' + dati[i] + '"');
            });
            return fuori;
        });
    }

    /* Il foglio di stile che serve solo al PDF: la misura della pagina e i margini. Sta qui e non
       dentro STILE_REPORT perche' una regola @page vale per qualunque stampa, e non c'e' motivo di
       imporla a chi stampa l'editor. */
    var STILE_PDF = '\n@page { size: A4; margin: 12mm 10mm 14mm; }\n' +
                    'body { margin: 0; background: #fff; }\n';

    function esportaPdf() {
        var p = pianoSalvato();
        if (!p || p.esiste !== true) return;
        var b = elReport ? elReport.querySelector('#rp_esporta') : null;
        function aspetta(si) {
            if (!b) return;
            b.disabled = si;
            b.textContent = si ? 'PREPARO IL PDF…' : 'ESPORTA PDF';
        }
        mandaPdf(p, aspetta, null);
    }

    /* Il report del piano p in PDF, nei Download. I20-1191: la usano ESPORTA PDF del report e il
       pulsante REPORT COMPLETO dell'editor. ripiego(documento), se c'e', si chiama quando il server
       non fa il PDF, col documento gia' pronto e le immagini dentro: REPORT COMPLETO lo manda alla
       stampa del browser. TASK-d127ca4e: per qualunque motivo, non solo il motore che manca
       (codice «motore_mancante»): dall'editor non c'e' un pulsante STAMPA a cui rimandare, e il
       29/12 il report troppo pesante finiva con un messaggio e basta. Non si ripiega solo quando la
       richiesta e' stata interrotta («annullato»): chi l'ha interrotta non vuole una stampa.
       ESPORTA PDF passa null: il report e' aperto e ha STAMPA, basta il messaggio col motivo. */
    function mandaPdf(p, aspetta, ripiego) {
        aspetta(true);

        var chi = document.querySelector('.barra_alta .utente');
        var nome = nomeFilePdf(p);
        var oc = opzioniCorrezioni(p);
        var foglio = rpCostruisci(p, {
            infoRef: rpInfoRef,
            nofoto: VIA_NOFOTO,
            chiStampa: chi ? (chi.textContent || '').trim() : '',
            conBarra: false,
            // I20-1189: le preview in coda, con le pagine vere dentro il PDF come le foto,
            // e le correzioni dell'editor sotto le pagine
            anteprima: function (n) { return rpAnteprima(p, n); },
            correzioni: oc.correzioni,
            correzioniErrore: oc.correzioniErrore
        });

        var documento = null;
        foteDentro(foglio).then(function (conFoto) {
            documento =
                '<!doctype html><html lang="it"><head><meta charset="utf-8">' +
                '<title>' + rpEsc(nome) + '</title>' +
                '<style>' + STILE_REPORT + STILE_PDF + '</style></head>' +
                '<body class="tim_stampa_report"><div id="tim_report">' + conFoto +
                '</div></body></html>';
            // TASK-d127ca4e: il report che il server rifiuterebbe per il peso non si spedisce:
            // si dice subito quanto pesa e qual e' il massimo, invece di caricare decine di MB
            // per sentirsi rispondere di no
            var corpo = JSON.stringify({ html: documento, nome: nome });
            var peso = new Blob([corpo]).size;
            if (peso > PDF_MASSIMO_BYTE) {
                var troppo = new Error('Il report è troppo pesante per essere trasformato in PDF dal server: pesa ' +
                                       megabyte(peso) + ' MB e il massimo è ' + megabyte(PDF_MASSIMO_BYTE) + ' MB.');
                troppo.codice = 'troppo_pesante';
                throw troppo;
            }
            return fetch(C4_BASE + 'Timone/' + ID_VOL + '/Pdf', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json', 'RequestVerificationToken': token() },
                body: corpo
            });
        }).then(function (r) {
            if (r.ok) return r.blob();
            // il server risponde nella busta di sempre: si prova a leggere il perche'
            return r.json().then(function (j) {
                var e = new Error((j && j.messaggio) || 'Il server non ha fatto il PDF.');
                e.codice = j && j.codice;
                throw e;
            }, function () {
                throw new Error('Il server non ha fatto il PDF (errore ' + r.status + ').');
            });
        }).then(function (blob) {
            /* Il file si fa scaricare da un collegamento finto con l'attributo download: e' il
               modo che lascia scegliere il nome. Il collegamento si butta subito, e l'indirizzo
               temporaneo si libera dopo un attimo - non prima, sennò su certi browser il
               salvataggio parte e trova il nulla. */
            var via = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = via;
            a.download = nome + '.pdf';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(function () { URL.revokeObjectURL(via); }, 8000);
            aspetta(false);
        }).catch(function (e) {
            aspetta(false);
            // il motivo senza il rimando a STAMPA che il server ci mette in fondo: lo si aggiunge
            // qui, giusto per chi lo legge (dall'editor STAMPA non c'e', c'e' APRI LA STAMPA)
            var motivo = String((e && e.message) || 'Non si e\' riusciti a fare il PDF.')
                .replace(/\s*Usa STAMPA e scegli «Salva come PDF»\.?\s*$/, '');
            if (ripiego && documento && !(e && e.codice === 'annullato')) {
                // senza motore non c'e' niente da spiegare: si va diritti alla stampa, come sempre
                if (e && e.codice === 'motore_mancante') { ripiego(documento); return; }
                messaggio('Report completo', motivo + ' Puoi salvarlo dalla stampa del browser scegliendo «Salva come PDF».',
                          'APRI LA STAMPA', function () { ripiego(documento); });
                return;
            }
            messaggio('Esporta PDF', motivo + ' Puoi sempre usare STAMPA e scegliere «Salva come PDF».');
        });
    }

    /* TASK-d127ca4e: il corpo piu' grande che la rotta del PDF accetta. Deve restare uguale a
       TimonePdfController.MassimoCorpo: lo controlla un test. */
    var PDF_MASSIMO_BYTE = 26 * 1024 * 1024;

    /* I MB come li legge una persona: 28,6 - e 26, non 26,0. */
    function megabyte(n) {
        return (n / (1024 * 1024)).toFixed(1).replace(/\.0$/, '').replace('.', ',');
    }

    /* I20-1191: quando il server non puo' fare il PDF, il report va alla stampa del browser, da cui
       si sceglie «Salva come PDF». Si stampa da un riquadro invisibile dentro la pagina e non da
       una finestra nuova, che il browser bloccherebbe (arriva dopo un'attesa, non subito dopo il
       clic). Le immagini sono gia' dentro il documento (foteDentro), ma si aspetta che siano
       disegnate: print() non le aspetta. */
    function stampaInRiquadro(documento) {
        var vecchio = document.getElementById('tim_riquadro_stampa');
        if (vecchio) vecchio.remove();
        var f = document.createElement('iframe');
        f.id = 'tim_riquadro_stampa';
        f.setAttribute('aria-hidden', 'true');
        f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
        document.body.appendChild(f);
        var d = f.contentWindow.document;
        d.open();
        d.write(documento);
        d.close();
        var scaduto = false;
        setTimeout(function () { scaduto = true; }, 6000);
        (function aspettaLeFoto() {
            var img = d.images, pronte = true;
            for (var i = 0; i < img.length; i++) if (!img[i].complete) { pronte = false; break; }
            if (!pronte && !scaduto) { setTimeout(aspettaLeFoto, 120); return; }
            try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { /* riquadro tolto nel frattempo */ }
        })();
    }

    /* I20-1191: REPORT COMPLETO, il pulsante accanto a MENABÒ AVANZATO. Fa il report del piano
       SALVATO senza aprire il menabò: legge il piano, chiede le schede di Istanta delle referenze
       e le correzioni dell'editor, e lo manda come ESPORTA PDF (pagine modificate, correzioni,
       preview di tutte le pagine in coda). Lo vedono Agenzia e Marketing. */
    var bReportCompleto = document.getElementById('tReportCompleto');

    function reportCompleto() {
        if (!bReportCompleto || bReportCompleto.disabled) return;
        function aspetta(si) {
            bReportCompleto.disabled = si;
            bReportCompleto.textContent = si ? 'PREPARO IL REPORT…' : 'REPORT COMPLETO';
        }
        aspetta(true);
        chiedi(C4_BASE + 'Timone/' + ID_VOL + '/Piano').then(function (j) {
            if (!j || !j.ok || !j.dati || j.dati.esiste !== true) {
                aspetta(false);
                messaggio('Report completo', (j && j.messaggio) ||
                          'Il menabò avanzato di questo volantino non e\' ancora stato aperto: non c\'e\' un report.');
                return;
            }
            var p = j.dati;
            var manca = {};
            (p.voci || []).forEach(function (v) {
                if (!v.idElemento) return;
                var s = schedePerBox[String(v.idElemento)];
                if (!s || s.stato === 'carico') manca[String(v.idElemento)] = true;
            });
            var daAspettare = Object.keys(manca).length + 1;   // + le correzioni
            function pronto() {
                if (--daAspettare > 0) return;
                mandaPdf(p, aspetta, stampaInRiquadro);
            }
            Object.keys(manca).forEach(function (k) { chiediSchedaBox(k, pronto); });
            chiediCorrezioni(p, pronto);
        }).catch(function () {
            aspetta(false);
            messaggio('Report completo', 'Server non raggiungibile: il report non si e\' potuto fare.');
        });
    }
    if (bReportCompleto) bReportCompleto.addEventListener('click', reportCompleto);

    /* DEPRECATA (j315, 29/09) - l'ESPORTA PDF di j313, che apriva una finestra nuova col report
       dentro e chiamava la stampa da li'.
       Cosa si e' scoperto: per Michele non era un export. «Non ci stiamo capendo.. quando faccio
       esporta pdf deve andare direttamente nei download.. fine». Aprire la finestra di stampa,
       anche col nome del file gia' giusto, vuol dire far scegliere qualcosa all'utente - e il
       punto era esattamente non fargli scegliere niente.
       Resta scritta qui perche' e' l'unica strada che funziona SENZA il motore sul server: se un
       domani /opt/chrome-pdf non ci fosse piu' (server nuovo, macchina rifatta), questa si
       riattacca al pulsante e il report si porta via comunque. Le due cose che ci vogliono e che
       si dimenticano: il <base>, sennò le foto non si trovano perche' il documento nuovo non ha
       un indirizzo suo, e l'attesa delle immagini, perche' window.print() non le aspetta.
       Oggi NESSUNO la chiama. */
    function esportaPdfInFinestra() {
        var p = pianoSalvato();
        if (!p || p.esiste !== true) return;
        var f = window.open('', '_blank');
        if (!f) {
            messaggio('Esporta PDF',
                'Il browser ha bloccato la finestra nuova. Consentila per questo indirizzo, ' +
                'oppure usa STAMPA e scegli «Salva come PDF».');
            return;
        }
        var chi = document.querySelector('.barra_alta .utente');
        var foglio = rpCostruisci(p, {
            infoRef: rpInfoRef,
            nofoto: VIA_NOFOTO,
            chiStampa: chi ? (chi.textContent || '').trim() : '',
            conBarra: false
        });
        var nome = nomeFilePdf(p);
        f.document.open();
        f.document.write(
            '<!doctype html><html lang="it"><head><meta charset="utf-8">' +
            '<base href="' + location.origin + C4_BASE + '">' +
            '<title>' + rpEsc(nome) + '</title>' +
            '<style>' + STILE_REPORT + '</style></head>' +
            '<body class="tim_stampa_report"><div id="tim_report">' +
            '<div class="rp_avviso">Si sta aprendo la finestra di stampa: scegli come ' +
            'destinazione <b>Salva come PDF</b> (su Windows anche <b>Microsoft Print to PDF</b>). ' +
            'Il file ti verr&agrave; proposto col nome <b>' + rpEsc(nome) + '.pdf</b>.<br>' +
            'Questo avviso non finisce nel PDF. Se la finestra non si e\' aperta, premi ' +
            'Ctrl+P (su Mac Cmd+P).</div>' +
            foglio + '</div></body></html>');
        f.document.close();

        var scaduto = false;
        setTimeout(function () { scaduto = true; }, 6000);
        (function aspettaLeFoto() {
            var img = f.document ? f.document.images : null;
            var pronte = true;
            if (img) {
                for (var i = 0; i < img.length; i++) if (!img[i].complete) { pronte = false; break; }
            }
            if (!pronte && !scaduto) { setTimeout(aspettaLeFoto, 120); return; }
            try { f.focus(); f.print(); } catch (e) { /* la finestra e' stata chiusa a mano */ }
        })();
    }

    /* RIMESSA IN PIEDI (j319, 01/10) - questa funzione era stata CANCELLATA PER SBAGLIO da me in
       j315, quando ho sostituito il blocco dell'ESPORTA PDF: il pezzo che ho rimpiazzato arrivava
       fino a «function chiudiReport», e si e' portato via anche apriReport, che stava in mezzo.
       COSA SUCCEDEVA, ed e' il motivo per cui va capito bene: il file restava sintatticamente
       valido (node --check non diceva niente) e i collaudi, che guardano se certe parole ci sono,
       passavano lo stesso. Ma al caricamento la riga
           bReport.addEventListener('click', apriReport);
       lanciava «apriReport is not defined» e TUTTO QUELLO CHE VIENE DOPO non girava piu' - compresa
       l'ultima riga del file, quella che toglie la classe «nascosto» al pulsante TIMONE.
       Risultato visto da Michele: «ho chiuso la finestra per il marketing, ma io agenzia non sto
       vedendo il timone», e il pulsante non c'era davvero, dalla sera di j315.
       Come si evita la prossima volta: non basta che il file compili e che le parole ci siano, va
       APERTA LA PAGINA VERA IN UN BROWSER e guardato che non ci siano errori. */
    function apriReport() {
        var p = pianoSalvato();
        if (!p || p.esiste !== true) return;
        if (!elReport) {
            elReport = document.createElement('div');
            elReport.id = 'tim_report';
            document.body.appendChild(elReport);
        }
        elReport.style.display = '';
        disegnaReport();

        // I20-1189: le correzioni dell'editor; quando arrivano il report si ridisegna
        chiediCorrezioni(p, function () {
            if (elReport && elReport.style.display !== 'none') disegnaReport();
        });

        // le schede che servono: solo i box delle referenze che finiranno sul foglio
        var manca = {};
        (p.voci || []).forEach(function (v) {
            if (!v.idElemento) return;
            var s = schedePerBox[String(v.idElemento)];
            if (!s || s.stato === 'carico') manca[String(v.idElemento)] = true;
        });
        var quanti = Object.keys(manca).length;
        if (!quanti) return;
        var arrivate = 0;
        Object.keys(manca).forEach(function (k) {
            chiediSchedaBox(k, function () {
                arrivate++;
                // si ridisegna una volta sola, alla fine: venti ridisegni di fila si vedono
                if (arrivate >= quanti && elReport && elReport.style.display !== 'none') disegnaReport();
            });
        });
    }

    function chiudiReport() {
        if (elReport) elReport.style.display = 'none';
    }

    /* ======================== I FILTRI PER IL PLUG-IN (j324) ========================
       Michele, 01/10: «dobbiamo esportare un json (lo puo' vedere solo l'agenzia non il
       marketing) dove riportiamo tutte le info del timone sui filtri del plug-in».

       Qui non c'e' niente da costruire: il pacchetto lo fa il server e arriva come file. Il
       browser fa tre cose sole - lo chiede, lo mette nei Download, e se il server dice no
       fa vedere il perche' a parole.

       PERCHE' UNA fetch E NON UN SEMPLICE COLLEGAMENTO: con un collegamento, quando il server
       risponde 403 o 423, il browser aprirebbe una pagina bianca con dentro il json della busta.
       Cosi' invece l'errore si legge nel riquadro di sempre.

       IL NOME DEL FILE lo decide il server e lo scrive nell'intestazione Content-Disposition:
       si legge da li', perche' il nome giusto e' quello - non uno ricostruito a mano che poi,
       il giorno che il server lo cambia, diventa diverso. Se l'intestazione non si leggesse,
       si ripiega su un nome fatto col titolo del volantino. */
    function nomeDaIntestazione(r, ripiego) {
        var cd = r.headers.get('Content-Disposition') || '';
        // filename*=UTF-8''... ha la precedenza, com'e' scritto nello standard
        var m = /filename\*=UTF-8''([^;]+)/i.exec(cd);
        if (m) { try { return decodeURIComponent(m[1]); } catch (e) { } }
        m = /filename="?([^";]+)"?/i.exec(cd);
        return m ? m[1] : ripiego;
    }

    function esportaFiltri() {
        var p = pianoSalvato();
        if (!p || p.esiste !== true) return;
        /* Si esporta il piano SALVATO, non la bozza: il server legge la banca dati e non sa
           niente di quello che hai davanti. Se ci sono modifiche in sospeso lo si dice, sennò
           l'operatore porta al plug-in un pacchetto che non contiene il suo ultimo lavoro e lo
           scopre un'ora dopo. */
        if (modifiche > 0) {
            messaggio('Esporta i filtri',
                      'Prima salva: il pacchetto si costruisce su quello che e\' stato salvato, ' +
                      'non su quello che hai davanti adesso.');
            return;
        }
        var ripiego = 'timone-' + (p.titolo || 'volantino') + '.zip';
        function aspetta(si) {
            bFiltri.disabled = si;
            bFiltri.textContent = si ? 'PREPARO…' : 'FILTRI';
        }
        aspetta(true);
        fetch(C4_BASE + 'Timone/' + ID_VOL + '/Esporta', { credentials: 'same-origin' })
            .then(function (r) {
                if (r.ok) return r.blob().then(function (b) {
                    return { blob: b, nome: nomeDaIntestazione(r, ripiego) };
                });
                return r.json().then(function (j) {
                    throw new Error((j && j.messaggio) || 'Il server non ha fatto il pacchetto.');
                }, function () {
                    throw new Error('Il server non ha fatto il pacchetto (errore ' + r.status + ').');
                });
            })
            .then(function (p) {
                var via = URL.createObjectURL(p.blob);
                var a = document.createElement('a');
                a.href = via;
                a.download = p.nome;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(function () { URL.revokeObjectURL(via); }, 8000);
                aspetta(false);
                messaggio('Filtri esportati',
                          'Il pacchetto e\' nei tuoi Download. Dentro c\'e\' il LEGGIMI.txt che ' +
                          'dice dove va copiato ogni file - leggilo, perche\' i gruppi e le ' +
                          'caselle i filtri non li sanno portare.');
            })
            .catch(function (e) {
                aspetta(false);
                messaggio('Esporta i filtri',
                          (e && e.message) || 'Non si e\' riusciti a scaricare il pacchetto.');
            });
    }

    var bReport = document.getElementById('tim_report_apri');
    bReport.addEventListener('click', apriReport);
    var bFiltri = document.getElementById('tim_filtri');
    bFiltri.addEventListener('click', esportaFiltri);

    /* ======================================================================================
       IL PULSANTE «FATTO» (j317).

       Michele, 01/10: «una volta che il marketing ha chiuso la finestra farei apparire una casella
       con scritto TIMONE che lampeggia. cosi' che l'agenzia possa capire subito che deve entrare
       nel volantino e fare prima le modifiche del marketing». E, alla domanda su cosa spegne la
       casella: «quando l'agenzia preme FATTO nel timone».

       Cosa fa: scrive sul piano la data del «fatto» e chi e' stato. NON tocca il piano - non
       sposta, non chiude, non esporta: e' un segnalibro fra due persone. Se il Marketing salva di
       nuovo dopo, la casella nella home torna ad accendersi da se', perche' il server confronta le
       due date (vedi VolantiniDaSistemareAsync in Servizi/ServizioTimone.cs).

       Si chiede conferma perche' e' un gesto che un'altra persona vede: all'Agenzia costa un clic,
       al Marketing costa sapere se qualcuno sta lavorando o no. */
    var bFatto = document.getElementById('tim_sistemato');

    function mostraFatto() {
        var puo = piano && piano.esiste === true && piano.puoGestireFinestra === true;
        bFatto.style.display = (puo && piano.daSistemare === true) ? '' : 'none';
    }

    bFatto.addEventListener('click', function () {
        if (!piano || piano.daSistemare !== true) return;
        /* La bozza non salvata non c'entra niente col «fatto», ma chi ha modifiche aperte e preme
           FATTO quasi sempre voleva premere SALVA: glielo si dice prima, non dopo. */
        if (modifiche > 0) {
            messaggio('Prima SALVA',
                'Hai ' + modifiche + ' ' +
                (modifiche === 1 ? 'modifica non salvata' : 'modifiche non salvate') +
                ' nel timone. Il «fatto» non le salva: salva prima, poi premi FATTO.');
            return;
        }
        messaggio('Hai finito con questo volantino?',
            'Premendo FATTO dici che hai riportato sull\'impaginato le modifiche che il Marketing ' +
            'ha chiesto col timone. L\'avviso «TIMONE» sparisce dalla home. Se il Marketing salva ' +
            'altre modifiche, l\'avviso torna da se\'.',
            'Sì, ho finito', function () {
                bFatto.disabled = true;
                manda(C4_BASE + 'Timone/' + ID_VOL + '/Sistemato').then(function (r) {
                    bFatto.disabled = false;
                    if (!r.ok) { messaggio('Non si e\' potuto', r.messaggio || ''); return; }
                    salvato = JSON.stringify(r.dati);
                    rifaiBozza();
                    mostraFatto();
                    avviso('Fatto: l\'avviso del timone e\' stato spento nella home.');
                }).catch(function () {
                    bFatto.disabled = false;
                    messaggio('Non si e\' potuto', 'Server non raggiungibile.');
                });
            });
    });

    document.getElementById('tim_chiudi').addEventListener('click', chiudi);
    document.getElementById('tim_prec').addEventListener('click', function () { vaiAccanto(-1); });
    document.getElementById('tim_succ').addEventListener('click', function () { vaiAccanto(1); });

    /* Scrivere il numero e premere Invio. Se la pagina non esiste il campo torna a quella di
       adesso, senza avvisi: si e' solo sbagliato a battere. */
    var campoPag = document.getElementById('tim_npag');
    function saltaAScritto() {
        var n = parseInt(campoPag.value, 10);
        // IST-617: si scrive il posto nel volantino del piano, come lo mostra il pannello
        var dest = gestionePagine() ? (pagineInOrdine()[n - 1] || null) : null;
        if (!n || n < 1 || n > quantePagine() || !vaiA(dest ? dest.numero : n)) campoPag.value = postoVisibile();
        campoPag.blur();
    }
    campoPag.addEventListener('keydown', function (e) {
        // l'Escape lo lascio al gestore generale; qui rimetto solo il numero di adesso
        if (e.key === 'Enter') { e.preventDefault(); saltaAScritto(); }
    });
    campoPag.addEventListener('blur', function () {
        campoPag.value = postoVisibile();
    });
    campoPag.addEventListener('focus', function () { campoPag.select(); });

    /* ---------- IST-627: LA RICERCA PER CODICE ----------
       Si scrive un codice e si preme Invio: il timone va alla pagina della referenza e ne evidenzia la
       casella. Vale il codice identico; se non c'e', da 3 caratteri in su, ogni codice che COMINCIA
       con quello che si e' scritto: «628» trova 6283624, «624» no (provato dall'utente: trovare le
       cifre in mezzo o in fondo confondeva). Con piu' risultati Invio passa al successivo («2 di 4»).
       UN RISULTATO PER POSTO, non per referenza: una referenza di un gruppo porta alla casella del
       gruppo, che tiene chi ha la posizione (capoDi); nei pannelli il gruppo e' una riga sola, quella
       del primo per numero (eIlCapo, come in disegnaPannelli). Due codici dello stesso gruppo che
       rispondono alla stessa ricerca sono quindi un risultato solo.
       L'evidenziazione sta nello stato «cercata» e non nel DOM, perche' disegna() rifa' tutte le
       caselle a ogni cambio di pagina e di zoom: disegnaCasella e disegnaPannelli la rimettono. */
    var cercata = null;     // { idVoce, lampoFino } della referenza trovata, o null
    var ultimaRicerca = { testo: '', indice: -1 };
    var campoCerca = document.getElementById('tim_cerca_cod');
    var esitoCerca = document.getElementById('tim_cerca_esito');

    function eCercata(v) {
        return !!(cercata && v && v.id === cercata.idVoce);
    }

    function normalizzaCodice(s) {
        return String(s === null || s === undefined ? '' : s).replace(/\s+/g, '').toLowerCase();
    }

    // la pagina del piano in cui sta una referenza in pagina, se e' attiva
    function paginaDellaVoce(v) {
        var p = (piano.pagine || []).filter(function (x) { return x.id === v.idPagina; })[0] || null;
        return p && p.attiva !== false ? p : null;
    }

    var NOMI_PANNELLO = { 3: 'negli elementi sospesi', 1: 'fuori volantino', 2: 'fra le referenze eliminate' };

    /* I posti in cui sta il codice cercato, in ordine di volantino: prima le pagine (per posto e per
       casella), poi i pannelli dei sospesi, del fuori volantino e delle eliminate. */
    function risultatiDi(testo) {
        var q = normalizzaCodice(testo);
        if (!q || !piano || !piano.esiste) return [];
        var voci = piano.voci || [];
        var trovate = voci.filter(function (v) { return normalizzaCodice(v.codice) === q; });
        if (!trovate.length && q.length >= 3)
            trovate = voci.filter(function (v) { return normalizzaCodice(v.codice).indexOf(q) === 0; });
        var visti = {}, fuori = [];
        trovate.forEach(function (v) {
            var r = null;
            if (v.stato === 0) {
                var capo = capoDi(v), pag = paginaDellaVoce(capo);
                if (pag) r = { voce: capo, codice: v.codice, pagina: pag, posto: postoDi(pag),
                               casella: capo.posizione || null, nelGruppo: quanteNelGruppo(v) > 1, ordine: 0 };
            } else if (NOMI_PANNELLO[v.stato]) {
                var primo = gruppoDi(v)[0] || v;
                r = { voce: primo, codice: v.codice, pannello: NOMI_PANNELLO[v.stato],
                      ordine: v.stato === 3 ? 1 : v.stato === 1 ? 2 : 3 };
            }
            if (!r || visti[r.voce.id]) return;
            visti[r.voce.id] = true;
            fuori.push(r);
        });
        return fuori.sort(function (a, b) {
            return a.ordine - b.ordine || (a.posto || 0) - (b.posto || 0) ||
                   (a.casella || 0) - (b.casella || 0) || a.voce.id - b.voce.id;
        });
    }

    function scriviEsito(testo, male) {
        esitoCerca.textContent = testo;
        esitoCerca.classList.toggle('no', !!male);
    }

    // toglie l'evidenziazione senza ridisegnare: la casella e la riga restano dove sono
    function spegniCercata() {
        cercata = null;
        document.querySelectorAll('.tim_casella.cercata, .tim_pan .voce.cercata').forEach(function (e) {
            e.classList.remove('cercata', 'lampo');
        });
    }

    function azzeraRicerca() {
        spegniCercata();
        ultimaRicerca = { testo: '', indice: -1 };
        if (campoCerca) campoCerca.value = '';
        if (esitoCerca) scriviEsito('', false);
    }

    // porta sullo schermo quello che si e' trovato: la casella al centro, la riga nel suo pannello
    function mostraCercata() {
        var e = document.querySelector('.tim_casella.cercata') || document.querySelector('.tim_pan .voce.cercata');
        if (e && e.scrollIntoView) e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
    }

    function cerca() {
        var testo = campoCerca.value.trim();
        if (!testo) { azzeraRicerca(); disegna(); return; }
        var ris = risultatiDi(testo);
        if (!ris.length) {
            spegniCercata();
            ultimaRicerca = { testo: testo, indice: -1 };
            scriviEsito('Codice non trovato', true);
            disegna();
            return;
        }
        // Invio sullo stesso testo: il risultato dopo, e dall'ultimo si ricomincia dal primo
        var i = testo === ultimaRicerca.testo ? (ultimaRicerca.indice + 1) % ris.length : 0;
        ultimaRicerca = { testo: testo, indice: i };
        var r = ris[i];
        cercata = { idVoce: r.voce.id, lampoFino: Date.now() + 1800 };
        var parziale = normalizzaCodice(r.codice) !== normalizzaCodice(testo);
        scriviEsito((parziale ? r.codice + ' · ' : '') +
            (r.pagina
                ? 'Pag. ' + r.posto + (r.casella ? ' · casella ' + r.casella : '') + (r.nelGruppo ? ' · nel gruppo' : '')
                : '\u00C8 ' + r.pannello) +
            (ris.length > 1 ? ' (' + (i + 1) + ' di ' + ris.length + ')' : ''), false);
        if (r.pagina && r.pagina.numero !== numeroPaginaVisibile() && vaiA(r.pagina.numero)) {
            // vaiA ridisegna dopo 40 ms: la casella c'e' solo dopo
            setTimeout(mostraCercata, 160);
        } else {
            disegna();
            mostraCercata();
        }
    }

    campoCerca.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); cerca(); return; }
        /* l'Escape qui svuota la ricerca e basta: senza fermarlo arriverebbe al gestore generale,
           che chiude il timone (lo stesso problema della ricerca del gruppo, I20-1197) */
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            azzeraRicerca();
            campoCerca.blur();
            disegna();
        }
    });
    // svuotando il campo se ne va anche l'evidenziazione (un testo diverso ricomincia da solo, in cerca)
    campoCerca.addEventListener('input', function () {
        if (!campoCerca.value.trim()) { azzeraRicerca(); disegna(); }
    });
    // il primo clic nel menabo' (pagina o pannelli) spegne l'evidenziazione; l'esito resta scritto
    document.addEventListener('mousedown', function (e) {
        if (!cercata || !e.target || !e.target.closest) return;
        if (e.target.closest('#tim_cerca')) return;
        if (e.target.closest('.foglio') || e.target.closest('.tim_pan')) spegniCercata();
    }, true);

    /* l'occhietto: si sbircia l'impaginato di prima e si torna. Non tocca la bozza. */
    var bOcchio = document.getElementById('tim_occhio');
    function sbircia(si) {
        document.body.classList.toggle('tim_sbircia', si);
        bOcchio.classList.toggle('acceso', si);
        bOcchio.title = si ? 'Torna al timone' : 'Guarda com\'era impaginato prima';
        var e = barra.querySelector('.sbirciando');
        if (si && !e) {
            e = document.createElement('span');
            e.className = 'sbirciando';
            e.textContent = 'stai guardando l\'impaginato di prima';
            barra.insertBefore(e, barra.querySelector('.destra'));
        } else if (!si && e) { e.remove(); }
    }
    bOcchio.addEventListener('click', function () {
        sbircia(!document.body.classList.contains('tim_sbircia'));
    });
    document.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape') return;
        // prima si chiudono le finestrelle, poi semmai il timone
        // j312: il report sta sopra tutto, quindi l'Escape tocca prima a lui
        // I20-1189: e dentro il report, prima alla preview aperta
        if (elReport && elReport.style.display !== 'none') { if (!chiudiAnteprima()) chiudiReport(); return; }
        if (document.getElementById('tim_cestino')) { chiudiCestino(); return; }
        // I20-1197: c'e' un campo di ricerca, e un Escape li' dentro chiudeva tutto il timone
        if (document.getElementById('tim_gruppo')) { chiudiGruppo(); return; }
        if (document.getElementById('tim_pagine')) { chiudiPagine(); return; }
        if (document.getElementById('tim_scelta')) { chiudiScelta(); return; }
        if (aperto) chiudi();
    });
    bottone.addEventListener('click', function () { aperto ? chiudi() : apri(); });

    // se si rimpicciolisce la finestra o si cambia zoom, le caselle si rifanno
    /* SI CAMBIA PAGINA: bisogna accorgersene comunque sia successo.
       Michele (28/09) ha cambiato pagina dal pannello delle miniature a destra e ha trovato la
       pagina nuova tutta scura e senza referenze: il timone non se n'era accorto. C'era un
       aggancio al clic sulle miniature, ma si e' perso in uno dei passaggi di oggi e soprattutto
       non copriva gli altri modi di cambiare pagina (la lettura affiancata, il libro in alto a
       destra, lo zoom).

       Adesso invece si guardano i fogli stessi: quando uno cambia il suo 'style' - ed e' quello
       che succede sempre, perche' cambiare pagina vuol dire accendere un foglio e spegnere
       l'altro - si ridisegna. Non si rischia di girare a vuoto: il disegno aggiunge figli ai
       fogli, non cambia il loro style. */
    var riDisegno = null;
    var osservatore = new MutationObserver(function () {
        if (!aperto) return;
        clearTimeout(riDisegno);
        riDisegno = setTimeout(disegna, 50);
    });
    document.querySelectorAll('.foglio').forEach(function (f) {
        osservatore.observe(f, { attributes: true, attributeFilter: ['style', 'class'] });
    });

    window.addEventListener('resize', function () { if (aperto) disegna(); });
    var zoom = document.getElementById('zoom');
    if (zoom) zoom.addEventListener('input', function () { if (aperto) setTimeout(disegna, 30); });

    /* ---------- LO ZOOM NELLA BARRA DEL TIMONE (j273) ----------
       Non e' uno zoom nuovo: gira la manopola di quello che c'e' gia' nell'editor. Si scrive il
       valore nella barretta #zoom e le si manda un evento 'input': da li' in poi fa tutto il
       codice dell'editor, che e' quello collaudato da mesi. Cosi' non c'e' un secondo modo di
       ingrandire che puo' andare fuori sincrono col primo.
       I bottoni «adatta» e il valore percentuale fanno lo stesso: «adatta» preme il bottone che
       c'e' gia' (#zoomFit), che calcola sullo spazio VERO rimasto - e col timone aperto l'area e'
       piu' stretta di 250px, quindi il conto viene giusto da solo. */
    var zBarra = document.getElementById('tim_zbarra');
    var zQuanto = document.getElementById('tim_zq');
    var zGruppo = document.getElementById('tim_zoom');

    function leggiZoom() {
        return zoom ? Number(zoom.value) || 48 : 48;
    }

    function aggiornaZoom() {
        if (!zoom) { zGruppo.style.display = 'none'; return; }
        zBarra.min = zoom.min || 20;
        zBarra.max = zoom.max || 200;
        zBarra.value = leggiZoom();
        zQuanto.textContent = leggiZoom() + '%';
    }

    function metteZoom(v) {
        if (!zoom) return;
        var min = Number(zoom.min) || 20, max = Number(zoom.max) || 200;
        v = Math.max(min, Math.min(max, Math.round(v)));
        zoom.value = v;
        // l'evento e' quello che ascolta gia' l'editor: da qui in poi fa tutto lui
        zoom.dispatchEvent(new Event('input', { bubbles: true }));
        aggiornaZoom();
    }

    zBarra.addEventListener('input', function () { metteZoom(Number(zBarra.value)); });
    document.getElementById('tim_zmeno').addEventListener('click', function () { metteZoom(leggiZoom() - 10); });
    document.getElementById('tim_zpiu').addEventListener('click', function () { metteZoom(leggiZoom() + 10); });
    document.getElementById('tim_zfit').addEventListener('click', function () {
        var f = document.getElementById('zoomFit');
        if (f) { f.click(); setTimeout(aggiornaZoom, 60); }
    });
    // se lo zoom viene cambiato da un'altra parte, la barretta del timone lo segue
    if (zoom) zoom.addEventListener('input', aggiornaZoom);

    /* ---------- IST-626: LE PAGINE AFFIANCATE NEL MENABO' ----------
       La scelta e' quella dell'editor (Dettaglio.cshtml, pulsante #vistaAffiancata): qui la si preme
       dalla barra, e quando cambia l'editor lo dice con 'c4:pagine-affiancate'. Col menabo' aperto si
       rifanno le coppie nell'ordine del piano; passando alle affiancate il pannello delle pagine del
       menabo' si chiude come quello dell'editor, e si riapre con la linguetta. */
    var bAffianca = document.getElementById('tim_affianca');
    function segnaAffianca() {
        var si = affiancate();
        bAffianca.classList.toggle('acceso', si);
        bAffianca.textContent = si ? 'affiancate' : 'singola';
        bAffianca.title = si ? 'Torna a una pagina alla volta'
                             : 'Pagine affiancate: due pagine insieme, come il volantino aperto';
    }
    bAffianca.addEventListener('click', function () {
        var b = document.getElementById('vistaAffiancata');
        if (b) b.click();
    });
    document.addEventListener('c4:pagine-affiancate', function (e) {
        segnaAffianca();
        if (!aperto || !piano || !piano.esiste) return;
        var n = numeroPaginaVisibile();
        if (e.detail && e.detail.affiancate) {
            document.body.classList.add('tim_pp_chiuso');
            mostraCoppia(n);
        } else {
            numeroBarra = null;
            vaiA(n);
        }
    });
    segnaAffianca();

    /* Con due pagine, la barra passa a quella su cui si preme il mouse. Si aggiornano solo la barra,
       il bordo e il pannello delle pagine: le caselle restano dove sono, cosi' il trascinamento che
       comincia con questo stesso clic va avanti. */
    var area0 = document.getElementById('area');
    if (area0) area0.addEventListener('mousedown', function (e) {
        if (!aperto || !piano || !piano.esiste || !affiancate()) return;
        var f = e.target && e.target.closest ? e.target.closest('.foglio') : null;
        if (!f) return;
        var n = parseInt(f.dataset.numero, 10);
        if (isNaN(n)) return;
        numeroBarra = n;
        // un giro dopo: prima l'editor sposta la miniatura scelta (anche lui ascolta questo clic)
        setTimeout(function () {
            var nb = numeroPaginaVisibile();
            fogliVisibili().forEach(function (x) {
                x.classList.toggle('tim_barra', parseInt(x.dataset.numero, 10) === nb);
            });
            aggiornaBarra();
            disegnaPannelloPagine();
        }, 0);
    }, true);

    /* Il bottone si vede solo a chi puo' usare il timone: Marketing e Agenzia. Al Category il
       server risponde 403 e il bottone resta nascosto: nessuna regola di ruolo scritta due volte. */
    chiedi(C4_BASE + 'Timone/' + ID_VOL + '/Piano').then(function (j) {
        if (j && j.ok) bottone.classList.remove('nascosto');
        // I20-1191: REPORT COMPLETO solo se il piano c'e' (per chi vede il menabò: Agenzia e Marketing)
        if (j && j.ok && j.dati && j.dati.esiste === true && bReportCompleto) bReportCompleto.classList.remove('nascosto');
    }).catch(function () { });
})();
