# CssFramework — ridimensionamento, overflow, collisioni e reflow

**A cosa serve questo gruppo: far entrare il contenuto del box nelle misure che la griglia gli ha
assegnato.**

Il box impaginato ha quasi sempre dimensioni diverse da quelle del modello. Questo gruppo
ridimensiona e sposta gli elementi di conseguenza, poi rimedia a quello che ne consegue — testo che
esce dai bordi, elementi che si toccano, descrizioni che si sovrappongono.

È il gruppo più pesante del file: **17 membri, 3.465 righe**, e quattro funzioni da sole ne fanno
2.500.

Panoramica del file: [README.md](README.md).

---

## I quattro atti

1. **Ridimensionare.** `applicaRidimensionamento` calcola di quanto il box è cambiato e applica le
   regole. **Non misura il box sui suoi bounds dichiarati**, ma sull'ingombro dei suoi elementi
   visibili, prendendo il più stretto fra i due: un box il cui riquadro è più grande del contenuto
   non deve ingrandire tutto in proporzione al vuoto.
   **Subito dopo, al fix, la regola `disattiva`** (I20-1026) toglie e rimette i loghi automatici
   per la forma nuova: dopo, perché un logo tolto o aggiunto prima cambierebbe la geometria da cui
   parte la scala. Vedi [sovrastrutture](sovrastrutture.md).
2. **Post-ridimensionare.** `applicaPostRidimensionamento` e `applicaPostRidimensionamenti` applicano
   le regole che devono girare **dopo** che le dimensioni si sono assestate. È qui che vive
   `calcolaValoreDimensione`, l'interprete delle espressioni.
3. **Rimediare.** `fixOverflowFromBox` riporta dentro chi è uscito, `fixCollisioneTracciaBase`
   allontana gli elementi dalla traccia del bordo, `finalFit` applica i fit richiesti.
4. **Il reflow della descrizione.** `reflowTextFrameAvoidConflicts`, 1.230 righe.

**Le posizioni si misurano dall'angolo della cella** (I20-1026). `applicaRidimensionamento` piazza
ogni elemento a `angolo di boxInGrigliaBounds + bounds relativi della mappa`, non dall'angolo del
gruppo. All'impaginazione i due coincidono. Al fix no, se l'operatore ha mosso il bordo alto o
quello sinistro: `fixRefImpaginata` rimette gli elementi dove erano, quindi il gruppo parte dal
vecchio angolo mentre la cella parte dal nuovo. Misurando dal gruppo la base finiva sopra la cella,
gli spostamenti lineari si fermavano sul bordo mentre la mappa registrava lo spostamento intero,
`fixOverflowFromBox` spostava la base in giù e l'angolo del gruppo con lei, e gli allineamenti
leggevano dalla mappa posizioni sotto il fondo: i campi si ammassavano. Lo spostamento lineare va
dove dice la mappa, che lo ha già sommato; se l'elemento uscisse dalla cella rientra, **e la mappa
con lui**, così le due non divergono. Un elemento senza regola su un asse non viene toccato.

---

## L'interprete delle espressioni

`calcolaValoreDimensione(espressione, asse, mappaBoxOriginale, box)` è il pezzo che vale la pena
conoscere, perché è **la sintassi che un cliente scrive nella configurazione**:

| forma | significato |
|---|---|
| `40` | quaranta millimetri |
| `20%` | il 20% della dimensione del box sull'asse richiesto |
| `sy_ombra` | la dimensione di quell'elemento |
| `sy_ombra[W]` / `sy_ombra[H]` | forzando l'asse, invece di usare quello richiesto |
| `sy_ombra[text]` | i bounds del **testo**, non del riquadro |
| `sy_ombra[presente]` | il termine vale solo se l'elemento c'è e non è stato eliminato |
| `sy_ombra[H][50%]` | metà dell'altezza dell'ombra |

I termini si sommano e si sottraggono — `+prezzo[W]-10` è legittimo. Le virgole diventano punti, gli
spazi si ignorano, e le sequenze `+-` o `--` si normalizzano.

È la stessa sintassi usata da `getEstensioniFoto`, vedi
[01-infrastruttura-e-mappa](01-infrastruttura-e-mappa.md).

---

## Variabili

| nome | cos'è |
|---|---|
| `etichetteSegnalate` | le etichette già segnalate in questo box, per non ripetere la stessa segnalazione |

**Ha una particolarità da conoscere.** Viene azzerata in `applicaRidimensionamento` e letta in
`fixOverflowFromBox`, ma **tutti e tre gli accessi sono senza `this.`**: lavorano su una globale
implicita, e il membro `etichetteSegnalate: []` dell'oggetto non viene mai usato.

Funziona, perché tutti sbagliano allo stesso modo. Ma il giorno che qualcuno scrivesse
`this.etichetteSegnalate` leggerebbe l'array vuoto del membro, e le segnalazioni sparirebbero in
silenzio. Vanno corretti tutti e tre insieme o nessuno.

Le costanti del reflow stanno dentro la funzione: `MIN_POINT_SIZE` 3, `MAX_MAIN_ITERS` 200,
`MAX_LOCAL_ITERS` 50, `EXPAND_STEP` 1. Tre sono guardie anti-ciclo, come quella di `refineRects`.

---

## Funzioni

- `applicaRidimensionamento(box, boxInGrigliaBounds, mappa, itemRef, DBallineamenti, DBDef)` →
  l'ingresso del ridimensionamento.
- `applicaPostRidimensionamento(...)` → le regole successive, per tutto il box.
- `applicaPostRidimensionamenti(elemento, ..., isItemLink)` → quelle di un singolo elemento; con
  `isItemLink` agisce sulla grafica dentro il riquadro invece che sul riquadro.
- `calcolaValoreDimensione(...)` → l'interprete descritto sopra.
- `fixOverflowFromBox(boxInGrigliaBounds, box, mappa)` → chi esce rientra. **Su una casella di testo
  prova prima a stringerla**, e solo se andrebbe in overflow la sposta. Dal I20-1026 **salta gli
  elementi invisibili**, per esempio quelli in noRender: non si segnalano (CSF-009) e
  non si rimpiccioliscono. Vedi [sovrastrutture](sovrastrutture.md). Uno spostamento oltre 1 mm
  non si segnala subito: si annota, e `controllaSpostamentiGrigliaPendenti` manda CSF-008 a fine box
  solo per chi ha ancora i bounds della correzione (I20-1042). Dal TASK-b4b2614f una regola di
  allineamento che posiziona l'elemento su quell'asse toglie l'annotazione
  (`scartaSpostamentiRicollocati`), anche se lo rimette nello stesso punto: nel BOX6 di Edro21
  `rect_etto` e `sy_etto`, rientrati sul bordo, erano ancorati proprio lì e si segnalavano lo stesso.
- `isTextFrame(item)` → il controllo di tipo usato lì.
- `fixCollisioneTracciaBase(box, gruppoElementi, impostazioni)` → allontana dalla traccia del bordo
  della base, di uno spessore più la distanza configurata. **Controlla che la base ci sia e sia
  valida**, come dal I20-1010 fanno anche `getObstacles` e `getSpazioImpaginazione` — vedi
  [sistemazioneFoto/01-spazio-libero](../sistemazioneFoto/01-spazio-libero.md).
- `righeDiTesto(item)` → i rettangoli delle singole righe, costruiti con
  `cssRegoleConflitti.rettangoloDiRiga`.
- `elementsTouching(item1, item2, useTextBounds, rettangoliMisurati)` → se due elementi si toccano.
  Con `useTextBounds` il confronto è **riga per riga**: il rettangolo unico ingloba tutte le righe,
  quindi una riga lunga presterebbe la sua larghezza alla fascia dove c'è solo una riga corta.
  `rettangoliMisurati` (facoltativo, TASK-3a27d4d9) è l'oggetto di una ricerca di conflitti in cui
  niente si sposta (`coppieInConflitto`, `conflittoAncoraPresente`): ogni elemento si misura una volta
  sola.
- `checkCollision(boundsA, boundsB)` → sovrapposizione fra due rettangoli, in forma diretta.
- `finalFit(mappa, fitRichiesti)` → applica in ordine i fit dichiarati per ogni etichetta:
  `FRAME_TO_CONTENT`, `CONTENT_TO_FRAME`, `PROPORTIONALLY`.
- `getBoundsLine`, `getSubstringBoundsAndWidth` → la geometria del testo su cui lavora il reflow.
  Dal TASK-0e68bed7 `getBoundsLine` misura la riga come i conflitti fra elementi
  (`cssRegoleConflitti.rettangoloDiRiga`: linea di base meno ascendente e più discendente) e restituisce
  null su ciò che non è una riga. Prima toglieva anche il corpo del carattere più grande, in punti, da
  misure in millimetri: nel BOX101 di Edro21 una riga a corpo 9 saliva di 9 mm invece di circa 3.
  `getSubstringBoundsAndWidth` restituisce null, non più 0, quando non c'è niente da misurare.
- `stringiTestoAlLimite` e `staccaTestoDaElemento` (TASK-0e68bed7) non toccano una casella ruotata, lei o
  un suo contenitore: riscriverne la cornice ne cambia forma e margine interno. Una casella ruotata che
  esce dal box rientra spostandosi, e oltre 1 mm può nascere una CSF-008. `getRealBounds` rimette la
  cornice solo se il fit l'ha cambiata.

---

## `reflowTextFrameAvoidConflicts`

Manda a capo la descrizione perché non si sovrapponga agli altri elementi del box. **Tre leve, in
quest'ordine:**

1. **inserire a capo** nei punti consentiti;
2. **espandere il frame** verso il basso o l'alto, secondo `expandVericalToFindSpace`;
3. come ultima risorsa, **ridurre il corpo del carattere** un punto alla volta, fino a un minimo
   di 3.

Tiene traccia degli a capo che inserisce lei, per poterli togliere se cambia strada. Contiene una
trentina di funzioni locali e quattro guardie anti-ciclo: 200 giri principali, 50 per conflitto
singolo, 50 nel fallback sul corpo e, dal TASK-0e68bed7, 200 passate del ciclo esterno, che prima
ripartiva senza limite finché una passata cambiava qualcosa.

Gira per **ogni lavorazione PoP** (`tipoLavorazione == 2`), di tutti i clienti. Dal TASK-0e68bed7:

- le righe si misurano con `getBoundsLine` corretta, quindi un elemento sopra la riga, oltre il suo
  ascendente, non la manda più a capo. Una riga che non si misura si salta;
- quando prova a portare la prima parola sulla riga sopra (`minimizeLinesByPullingWordsUp`) e il
  tentativo fallisce, il ripristino rimette anche lo spazio dopo la parola, che la pulizia degli spazi
  a inizio riga aveva tolto: prima le due parole restavano attaccate;
- un allineamento del paragrafo che non si legge lascia la parola dov'è. Prima `toString()` sul null
  interrompeva il reflow a metà.

Quando porta le parole sulla riga sopra unisce anche gli a capo scritti nel tracciato, non solo i
suoi.

**Gli elementi in noRender non si evitano** (TASK-27dc77d2). All'impaginazione il noRender del
record si applica dopo il fix foto (I20-1178), quindi durante il reflow quegli elementi erano ancora
visibili e la descrizione andava a capo per elementi che poi spariscono. Ora `componiBoxCss`, solo
nel PoP, fa girare il reflow dentro `conNoRenderNascosto` (indexNew.js): gli elementi in noRender, con
i contenitori dichiarati, sono nascosti durante il reflow e tornano visibili in un `finally`, prima del
fix foto, che li vede come prima; tornano visibili solo quelli che erano visibili. Il reflow, nella
cache degli elementi da evitare, salta chi non è visibile, lui o un contenitore
(`elementoVisibilePerSegnalazioniConflitti`): quindi anche gli elementi nascosti per altre vie (il
custom dell'agenzia, la schermata noRender) non si evitano più. Su una descrizione nascosta il reflow
non parte.

### Il difetto corretto in I20-1002

Nel preambolo chiamava `makeRegexFromGroupName(...)` **senza `this.`**. Quel nome è un membro
dell'oggetto, non una funzione globale, e in tutto il resto del file viene chiamato con `this.` in
una ventina di punti.

Ogni singola volta, quindi: `ReferenceError` prima di fare qualsiasi lavoro, catturato dal
`try/catch` che avvolge la funzione, `console.error` e `return false`. **Il reflow non è mai
avvenuto.**

L'unico chiamante è `indexNew.js:4942`, attivo solo per `tipoLavorazione == 2` — il PoP — e **ignora
il valore di ritorno**: nessuna assegnazione, nessun controllo. L'unica traccia era una riga in
console.

La correzione è una parola, ma fa partire per la prima volta un algoritmo che nessuno ha mai visto
girare. Gli effetti si vedranno alla prima impaginazione PoP, e sono evidenti a occhio.

**Il test `tests/plugin/cssFrameworkChiamateMembri.test.js`** impedisce che il difetto si ripeta:
legge il sorgente come testo — il file non si carica sotto Node — e fallisce se un membro viene
chiamato senza `this.`, indicando riga e nome.
