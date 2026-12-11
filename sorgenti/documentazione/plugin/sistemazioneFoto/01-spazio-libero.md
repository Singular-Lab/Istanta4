# Sistemazione foto — lo spazio libero e i rettangoli candidati

**A cosa serve questa parte: trovare dove c'è posto nel box.**

Prima che le foto vengano collocate, qualcuno deve dire quali porzioni del box sono libere. Questo
gruppo prende gli elementi già presenti — prezzo, descrizione, loghi, bolli — li tratta come
**ostacoli**, e produce un elenco di **rettangoli candidati** in cui le foto potrebbero stare.

È la prima metà di una coppia: qui si producono i candidati, [sceltaSpazio](sceltaSpazio.md) li
valuta e sceglie quale vince, e [02-sistemazione-foto](02-sistemazione-foto.md) ci mette le foto.

**Sta in due file.** Quello che legge il documento — gli ostacoli, il fit dei testi, la base — è in
`plugin/sistemazioneFoto/sistemazioneFoto.js`. Il calcolo dei rettangoli, che lavora solo su numeri,
è in `plugin/sistemazioneFoto/spazioLibero.js`, si carica sotto Node ed è verificato dai test. Fino a
I20-1009 stava tutto in `CssFramework.js`.

Panoramica del concetto: [README.md](README.md).

---

## Come funziona, in quattro passaggi

1. **`getObstacles(box)`** — scorre gli elementi del box e tiene solo quelli che sono davvero un
   ostacolo. Si ignorano `base*`, `immagine*`, `foto_secondaria*`, `etichetta*`, `foto_extra*`,
   `sfondo*`: le foto stesse, le loro etichette e gli sfondi. **Una foto non è un ostacolo per
   un'altra foto**, perché vengono collocate tutte insieme dal fixFoto. Le coordinate sono relative
   alla base, non al box.

2. **`generateCandidateRects(larghezza, altezza, ostacoli, tolleranza, paddingBox)`** — per ogni ostacolo
   genera fino a quattro rettangoli: tutto lo spazio sopra, sotto, a sinistra e a destra. Sono
   candidati **grossolani e sovrapposti**, che ignorano l'esistenza di tutti gli altri ostacoli.

3. **`refineRects(...)`** — il cuore. Confronta ogni candidato con tutti gli altri ostacoli e, dove
   ce n'è uno dentro, lo spezza con `intersectRect` nei pezzi che restano liberi. Ripete finché
   nessun candidato collide più. Poi toglie i duplicati, scarta i rettangoli più piccoli di **un
   quarto della base** per lato, ed elimina quelli interamente contenuti in un altro.

4. **`getSpazioImpaginazione(box)`** — l'unica porta d'ingresso: cerca la base, mette in fila i
   tre passi e restituisce `{candidate, obstacles}`. Senza base avvisa con `CSF-19` e restituisce
   uno spazio vuoto — vedi sotto. Per ogni box scrive in console una riga
   `refineRects <codice gruppo>: N ostacoli, N iterazioni, N rettangoli, N ms`, e avvisa
   l'operatore con `CSF-18` se il raffinamento è stato fermato dalla guardia.

Chi chiama passa poi **entrambi** a `fixFoto`. È sempre questa la coppia: `indexNew.js` e
`schedaRef.js` la chiamano su `SistemazioneFoto`, `custom.js` in radice e l'agenzia Edro21 su
`CssFramework`, che per loro tiene un rimando — vedi [README.md](README.md).

---

## Variabili

**Questa parte non ha nessuna variabile di modulo.** Sono tutte funzioni, e tutto lo stato è
locale: prende un box, restituisce rettangoli, non ricorda niente fra una chiamata e l'altra. È per
questo che il calcolo dei rettangoli si è potuto separare in un modulo puro senza riscriverlo.

### Le quattro manopole del cliente

Stanno in `custom.js`, non nella configurazione del server:

| opzione | dove si legge | cosa fa |
|---|---|---|
| `ignoreElementsFixFoto` | `getObstacles` | **aggiunge** elementi alla lista di quelli che non sono ostacoli |
| `exceptionElementsToIgnoreFixFoto` | `getObstacles` | eccezioni alla lista: un elemento che sarebbe ignorato torna a contare |
| `customPadding` | `getObstacles` | margine per etichetta, come `{label, padding:[top,left,bottom,right]}` |
| `paddingBox` | `calcolaSpazioLibero`, che lo passa a `generateCandidateRects` | margine applicato a **ogni candidato** |

**`paddingBox` di default è negativo — `[-2,-2,-2,-2]` — e non è un errore di segno.** Applicato come
`r.x -= paddingBox[1]` e `r.width += (paddingBox[1] + paddingBox[3])`, un valore negativo
**restringe** il candidato di 2 mm per lato: è un margine di sicurezza perché le foto non finiscano
a filo degli ostacoli. Chi lo mettesse positivo otterrebbe candidati più larghi degli spazi
realmente liberi, e foto sovrapposte a quello che c'è intorno.

### I numeri scritti nel codice

| valore | dove | cosa significa |
|---|---|---|
| `0.0001` | `removeDuplicateRects`, `removeRectsToSmall`, `intersectRect` | tolleranza sui confronti in virgola mobile |
| `boxWidth / 4`, `boxHeight / 4` | `refineRects` | sotto un quarto della base per lato non ci sta una foto utile |
| `obstacles.length + 1` | `refineRects` | la guardia del ciclo di raffinamento: il numero di giri oltre il quale la convergenza è impossibile — vedi sotto |
| `0` | `getSpazioImpaginazione` | la tolleranza passata agli altri due: il parametro esiste ma da qui è sempre zero |

**Il quarto della base è la soglia meno ovvia delle cinque**: decide quanti candidati sopravvivono,
e non è configurabile dal cliente. Se un box ha spazi liberi stretti ma utilizzabili, vengono
scartati senza che nessuno lo dica.

---

## Funzioni

### In `sistemazioneFoto.js`, la parte che legge il documento

- `getSpazioImpaginazione(box)` → l'ingresso.
- `calcolaSpazioLibero(box, base, obs)` → il resto di `getSpazioImpaginazione`, una volta che base
  e ostacoli ci sono: candidati grossolani e raffinamento.
- `trovaBase(box)` → il primo elemento la cui label comincia per `base`, o `null`. È l'unico punto
  che cerca la base: lo usano `getSpazioImpaginazione`, `getObstacles` e `fixFoto`.
- `segnalaBaseMancante(box)` → il messaggio `CSF-19`, all'operatore e nelle segnalazioni.
- `getObstacles(box)` → gli ostacoli, in coordinate relative alla base.
- `ripristinaFit(fitApplicati)`, `ripristinaOstacoli(obstacles)` → rimettono i frame alle misure
  di prima del fit. Un frame che non si lascia rimettere non ferma gli altri.
- `safeFitToContent(textFrame)` → chiamata da `getObstacles` su ogni casella di testo. Serve perché
  un campo di testo occupa il suo riquadro, non il testo che contiene: **senza il fit l'ostacolo
  sarebbe più grande del vero** e le foto verrebbero più piccole del necessario. Vedi sotto. La usa
  anche `CssFramework.getRealBounds`, attraverso il rimando.
- `codiceGruppoDelBox(box)` → il codice gruppo dal DNA del box, per i messaggi; `sconosciuto` se
  non si legge.

### In `spazioLibero.js`, il calcolo puro

- `generateCandidateRects(larghezza, altezza, ostacoli, tolleranza, paddingBox)` → i candidati
  grossolani. `paddingBox` arriva da `calcolaSpazioLibero`, che lo legge da `custom.js`; se non c'è
  vale il default `[-2,-2,-2,-2]`. Prima lo si leggeva qui dalla globale `customAgenzia`.
- `refineRects(..., esito)` → il raffinamento iterativo. Se gli si passa `esito`, lo riempie con
  `{ iterazioni, rettangoli, ostacoli, interrotto }`: `rettangoli` è il massimo raggiunto in un
  giro, `interrotto` è vero solo se il ciclo l'ha fermato la guardia e non la convergenza.
- `intersectRect(rect, obs, tolerance)` → cosa resta di un rettangolo tolto un ostacolo: fino a
  quattro pezzi. I pezzi laterali sono alti quanto la sola fascia dell'ostacolo, così non si
  sovrappongono a quelli sopra e sotto.
- `removeDuplicateRects`, `removeRectsToSmall`, `reduceResult` → le tre potature finali.

### Cosa porta con sé un candidato

Oltre a `x`, `y`, `width` e `height`, ogni candidato ha:

- `direction` → da quale lato dell'ostacolo è nato (`sopra`, `sotto`, `sinistra`, `destra`);
- `obstacleRefs` → l'elenco degli ostacoli già considerati. **Non è decorativo:** è quello che
  impedisce a `refineRects` di rispezzare un candidato sullo stesso ostacolo all'infinito.

### `safeFitToContent`, la funzione meno ovvia del gruppo

Fa tre cose diverse:

1. **Rimette il frame dove stava.** InDesign, con `FRAME_TO_CONTENT`, sposta anche il testo: qui si
   misura la baseline prima e dopo e si compensa, altrimenti ogni fit farebbe salire il testo.
2. **Stringe in orizzontale i frame di più righe**, sulla larghezza vera del testo riga per riga,
   tenendo conto di inset, indent e scala orizzontale, con un 3% di margine per starci larghi.
3. **Rifiuta di lavorare su un frame in overflow** e lo segnala (`CSF-001`, con `segnalaCsf001`): un
   fit su un testo che già non ci sta peggiorerebbe le cose. `CSF-000` se non si riesce a risalire
   al box.

**Una CSF-001 per casella** (TASK-15997dbb). Il fix foto (`sistemaFotoDelBox`,
`sistemaFotoAllImpaginazione`) e il reflow della descrizione PoP misurano le stesse caselle molte
volte, una per variante o per giro. Lì la CSF-001 è sospesa con `conCsf001Sospesa(operazione)`:
all'impaginazione una sola sospensione copre reflow e fix foto (`componiBoxCss`), e le sospensioni si
possono annidare. La casella si annota, e chiusa l'ultima sospensione, anche dopo un errore, si
segnala una volta sola, se è ancora valida e ancora in overflow. Un overflow
risolto, o di una variante scartata, non si segnala più. La stessa CSF-001 la usa `applyOverflowFix`
per una casella ruotata, che non allarga più: riscriverne la cornice la deformava.

`ripristinaFit` riscrive solo le misure cambiate, con la tolleranza di `ripristinaPosizioni`.

È l'unica di questa parte che non riguarda i rettangoli: se un domani il concetto si spezza ancora,
probabilmente appartiene alle utilità sul testo.

---

## La base mancante — I20-1010

Lo spazio per le foto si cerca **dentro la base** del box, l'elemento la cui label comincia per
`base`. Se manca — un box malformato, una base rinominata, un livello cancellato — non c'è niente da
calcolare. `getSpazioImpaginazione` e `getObstacles` la cercano **per prima cosa**, e se non la
trovano:

- avvisano con `Code CSF-19: Nel box <label> con codice gruppo <codice> manca la base…`, sia come
  messaggio all'operatore sia fra le segnalazioni;
- **non toccano niente**: nessun testo prende il fit;
- restituiscono uno spazio vuoto. `fixFoto`, con zero candidati, non sposta nessuna foto.

**Si ferma quel box, non l'operazione**: in un'impaginazione gli altri box vanno avanti. È una
scelta dell'operatore. Prima si rompeva con un `TypeError` su `null`, dentro `getObstacles`, dopo
aver già fatto il fit ai testi del box, e l'errore interrompeva tutto ciò che stava sopra.

## I fit si ripristinano sempre — I20-1010

`getObstacles` fa il fit dei testi sul loro contenuto (`safeFitToContent`), così l'ostacolo è il
testo e non il suo riquadro. Quel fit **va sempre disfatto**: i testi devono tornare alle misure che
avevano. Prima succedeva solo se tutto andava liscio fino in fondo a `fixFoto`. Ora:

- **`safeFitToContent`** salva le misure all'ingresso: se il fit, lo spostamento o il
  restringimento vanno storti, il frame torna com'era e l'errore prosegue;
- **`getObstacles`** ricorda ogni fit con le misure di prima, legato all'**id** dell'elemento. Se si
  interrompe per un errore rimette tutto e l'errore prosegue. Chi ha preso il fit ma non diventa
  ostacolo — un testo senza label, un ostacolo di misura nulla — torna subito com'era: prima restava
  ristretto per sempre;
- **`getSpazioImpaginazione`** rimette gli ostacoli se qualcosa va storto dopo `getObstacles`;
- **`fixFoto`** li rimette in un `finally`, qualunque cosa succeda, e **prima** di ogni controllo
  dei conflitti, anche nelle uscite anticipate («nessuna foto» e `CSF-12`), che prima non lo
  facevano: il controllo deve vedere i testi alle loro misure vere.

Il ripristino per **id** e non per label conta quando due elementi del box hanno la stessa label:
prima il secondo prendeva le misure originali del primo, e al ripristino gli finiva sopra.

Coperto da `tests/plugin/spazioFotoRobusto.test.js`.

## Il ciclo di `refineRects` finisce sempre — I20-1011

Il ciclo **converge sempre, in al più tanti giri quanti sono gli ostacoli più uno**:

- ogni pezzo nato da una spezzatura porta in `obstacleRefs` l'ostacolo che l'ha spezzato, e su
  quello non viene più spezzato;
- un rettangolo che a un giro non collide con niente non collide più, perché gli ostacoli non
  cambiano;
- quindi a ogni giro chi resta da spezzare ha un ostacolo in più nei suoi `obstacleRefs`, e gli
  ostacoli sono finiti.

La guardia è quel numero, `obstacles.length + 1`. Se scatta, la regola qui sopra è stata rotta da
un difetto: i candidati restituiti sono quelli parziali dell'ultimo giro, e
`getSpazioImpaginazione` lo dice in console col codice gruppo del box e all'operatore con `CSF-18`.

Fino a I20-1011 la guardia era a **mille giri**, e un secondo limite a **dieci milioni di
rettangoli** si controllava solo all'inizio di ogni giro. Non potevano scattare, e se l'avessero
fatto la funzione avrebbe restituito i candidati parziali come se fossero il risultato buono, senza
avvisare nessuno.

### Il rischio vero è il numero di rettangoli

Misurato su configurazioni casuali, base 100 × 80, sul codice vero sotto Node:

| ostacoli | giri massimi | rettangoli massimi in un giro | tempo massimo |
|---|---|---|---|
| 4 | 4 | 180 | 1 ms |
| 8 | 8 | 2.435 | 14 ms |
| 10 | 10 | 5.811 | 73 ms |
| 12 | 12 | 14.236 | 337 ms |
| 14 | 14 | 23.126 | 833 ms |

I giri non sono mai stati più degli ostacoli. **I rettangoli invece crescono in fretta**, e
`removeDuplicateRects` confronta ognuno con tutti gli altri: con molti ostacoli il costo sale, e in
UXP più che in Node. Quanti ostacoli abbia un box reale dipende da quanti suoi elementi non sono
foto, etichette o sfondi. La riga in console di `getSpazioImpaginazione` serve a misurarlo sui
volantini veri; **è un punto aperto**, non corretto.

Coperto da `tests/plugin/raffinamentoSpazio.test.js`, che carica `spazioLibero.js` così com'è: dal
I20-1009 non serve più sostituire il modulo `indesign`.

## Cosa è stato rimosso

`coloraResults(page, res)` disegnava i candidati sulla pagina come rettangoli pieni di «Rosso
prezzi», per guardare con gli occhi cosa l'algoritmo aveva calcolato. Non la chiamava nessuno —
l'unica chiamata, dentro `refineRects`, era commentata — ed è stata cancellata in I20-1002 su
decisione dell'operatore.
