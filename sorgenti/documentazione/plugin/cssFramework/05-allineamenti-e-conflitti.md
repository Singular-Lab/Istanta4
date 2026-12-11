# CssFramework — allineamenti, ancoraggi, condizioni, conflitti, composizione

**A cosa serve questo gruppo: mettere ogni elemento del box dove la regola dice che deve stare.**

È il gruppo più numeroso — una trentina di membri, circa 3.100 righe — e contiene quattro cose
distinte che condividono lo stesso impianto: gli allineamenti, gli ancoraggi fra gruppi, le
condizioni che decidono se una regola si applica, e le segnalazioni all'operatore quando due
elementi finiscono uno sopra l'altro.

Panoramica del file: [README.md](README.md).

---

## Allineare

- `applicaAllineamentoCss(box, bounds, mappa, itemRef, bypassDownload, momento)` → l'ingresso,
  chiamato da `indexNew`. Scarica le regole se il semaforo è alzato e passa ad `allineamenti`.
- `allineamenti(box, bounds, mappa, itemRef, DBallineamenti, DBDefault)` → cerca le regole del box
  per meccanica, con la solita gerarchia a due livelli, e le applica gruppo per gruppo.
- `AllineamentoInternoGruppo(box, nomeGruppo, gruppoElementi, ordinamento, lettura, Spacing, mappa, itemRef)`
  → dispone gli elementi di un gruppo: **ordinamento per livello**, **direzione di lettura** —
  colonne o righe, in un verso o nell'altro, vedi `enumLetturaLivelli` in
  [01-infrastruttura-e-mappa](01-infrastruttura-e-mappa.md) — e **spaziatura**. I bounds in arrivo
  sono relativi al box e qui diventano assoluti.

  **È la funzione più grande del file**, 797 righe.

### Gruppi a slot (I20-1102)

Un gruppo può dichiarare `slot` al posto della disposizione a livelli: i suoi elementi vanno in
**riquadri disegnati nel modello del box**, in un ordine di riempimento che non deve partire da un
estremo (cosa che i livelli non sanno fare). Nasce per i loghi del PoP di Coop.

```json
"slot": { "cornici": ["slot_logo1", "slot_logo2", "slot_logo3"],
          "modalita": "posizioneEDimensione",
          "corniciDaRimuovere": ["slot_logo*"] }
```

- `cornici` → le etichette dei riquadri, **nell'ordine di riempimento**. Il primo elemento presente
  va nella prima, il secondo nella seconda, e così via; un riquadro che nel box manca si salta.
- `modalita` → `"posizione"`: il centro dell'elemento va sul centro del riquadro e l'elemento tiene
  la sua misura; `"posizioneEDimensione"`: prende anche la misura del riquadro. Poi vale il
  `finalFit` del gruppo, come sempre.
- `corniciDaRimuovere` → le etichette (anche con `*`) dei riquadri da **togliere dal box, pieni o
  vuoti**. Senza, si tolgono le `cornici`.
- Gli elementi e la loro **priorità** sono quelli dei livelli (`ordinamentoLivelli`), come in un gruppo
  a livelli; si prendono tutti quelli che corrispondono, una volta sola, e non quelli nascosti
  (`visible = false`).
- Gli elementi **in più degli slot** vanno in alto a destra nel box, uno sotto l'altro, e il bollino
  del box riceve un avviso `CSF-24` con il nome del gruppo.
- Se il box **non ha nessuno dei riquadri**, il gruppo si allinea a livelli con le sue ancore, come se
  `slot` non ci fosse: così lo stesso gruppo vale per le meccaniche con e senza slot.
- Ancore, spaziatura e direzione di lettura non si usano negli slot: la posizione la dà il riquadro.
  Il gruppo va messo in un `ordine` successivo a quello di chi sposta i riquadri.

Il piano (chi va dove, chi resta fuori) sta nel modulo puro `cssFramework/slot.js`; l'esecuzione sul
documento in `allineaASlot`, chiamata da `allineamenti` prima di `AllineamentoInternoGruppo`. Il campo
è `Allineamento.slot` (`SlotAllineamento`) in `Istanta/Models/ExternalSourceClass.cs`: senza, la
configurazione lo perderebbe. L'editor web del framework non lo mostra ancora.

## Ancorare

- `FollowAnchorGruppo(...)` → fa seguire un gruppo a un altro.
- `followGroup(gruppoSeguito, gruppoAllineamento, anchor, direction, useTextBounds, isItemLinkGruppo)`
  → lo spostamento vero su un asse.
- `followStaticAnchor(...)` → come sopra, ma il bersaglio è un punto fisso del box invece di un
  altro gruppo. Dal TASK-b4b2614f restituisce gli assi su cui la regola ha posizionato i suoi
  elementi (`{ x, y }`, aggancio compreso): `allineamenti` li usa per togliere le annotazioni CSF-008
  di quegli elementi prima del rientro in griglia della regola.

**La struttura di un'ancora**, documentata nel codice e per asse:

| campo | cosa dice |
|---|---|
| `nomiGruppiSeguiti` | chi si segue; può essere il nome di un gruppo o di una singola etichetta |
| `distance` | la distanza da mantenere, in millimetri |
| `distancePercentuale` | I20-1026: si somma a `distance` una percentuale della dimensione del gruppo seguito sull'asse (larghezza per x, altezza per y). Vedi [sovrastrutture](sovrastrutture.md) |
| `allineaAlLato` | il lato del bersaglio a cui ci si avvicina: `left`, `right`, `middle` |
| `allineaLato` | il proprio lato di riferimento, stessi valori |
| `stopOnCollision` | ci si ferma in anticipo se si va addosso a qualcosa |

**Più ancore nella stessa regola** (TASK-c228b38b):

- Le ancore di follow valide si applicano tutte, in sequenza. Un asse risulta posizionato se una
  qualsiasi di esse l'ha posizionato: prima un'ancora senza quell'asse lo faceva risultare libero.
  Dentro una singola ancora, `nomiGruppiSeguiti` usa il primo gruppo che trova.
- Un'ancora statica può dichiarare `elementi`, le etichette a cui si applica, anche con `*`, lette
  come i livelli: etichetta parsata, suffissi `[itemLink]`, `[exist]` e `[visibile]` ignorati.
  Senza elenco, o con l'elenco vuoto, vale per tutti gli elementi della regola, come prima.
- Delle ancore statiche senza elenco si applica solo la prima con le condizioni vere. Quelle con
  elenco si valutano tutte, in ordine, prima o dopo; su un asse un elemento già posizionato da
  un'ancora precedente della regola non si ritocca. Un Plugin che non conosce `elementi`, con
  l'ancora con elenco scritta dopo quella senza, si ferma alla prima: per questo l'ancora con elenco
  va dopo.
- Senza `applyToSingleLevels` gli elementi dell'ancora si spostano insieme, del minimo; con, ogni
  livello del suo minimo. Il minimo parte dal primo elemento che l'ancora sposta davvero.
- L'ancora allinea il riquadro dell'elemento, non il testo. La traccia della base
  (`evitaTracciaAllineamento`) viene dopo e ha sempre ragione: sull'asse di un'ancora con elenco
  sposta da soli gli elementi dell'elenco e da soli gli altri (`latiTracciaBase`, `elenchi`).
- La distanza di un'ancora statica è un testo: `"2"` sono millimetri, `"2.996%"` una percentuale
  della larghezza (x) o dell'altezza (y) del box.

- Un'ancora di follow può dichiarare sull'asse `soloVerso` (TASK-15145953): `0` sposta il gruppo solo
  verso l'inizio dell'asse (sinistra o alto), `1` solo verso la fine (destra o basso). Se lo
  spostamento finale, collisioni comprese, va nell'altro verso, l'ancora non sposta. Così, con due
  ancore sullo stesso asse, vale la più lontana: nella `descrizioneInBasso` del BOX104 di Edro21 prima
  si segue il testo di `LBL_quantitativi` a −0,5, poi `rect_prezzi` a −1 con `soloVerso: 0`. L'ancora
  col verso va scritta per ultima: un Plugin che non la conosce si ferma alla posizione di sempre.
- `evitaTracciaAllineamento.stringiTesti` (TASK-15145953): prima di spostare il gruppo per la traccia
  della base, le caselle di testo che la superano a sinistra o a destra si stringono fino al limite,
  ma solo se il loro testo finisce già dentro (`bordoDelTesto`, gli a capo non cambiano) e senza
  overflow; il gruppo si sposta solo del resto. Senza, il gruppo si sposta tutto, come prima.

Esempio, Campi_DX dei box del format nuovo di Edro21: l'ancora Y senza elenco impila tutto dal
fondo, poi un'ancora X a distanza `"0"` per singolo livello con l'elenco dei campi tranne
`rect_prezzi` porta il loro bordo destro sul lato destro del box.

## Condizionare

- `checkCondition(mappa, itemRef, condizione, box)` → se una regola si applica a questo box.
  Le condizioni previste comprendono `elementiDaTrovare` — basta che ne manchi uno e la condizione è
  falsa — `elementiDaNonTrovare`, e `touchCondition`, che usa `elementsTouching` per chiedere se
  un'etichetta ne tocca un'altra.
  Dal I20-1026 ci sono anche `refCondition`, sui dati della ref, e `formaBoxCondition`, sulla forma
  del box (largo, alto, standard): vedi [sovrastrutture](sovrastrutture.md).
- `checkSetCondition(...)` e `checkAllConditions(...)` → la applicano a insiemi di condizioni.

## Segnalare i conflitti

Dodici membri con il suffisso `*SegnalazioniConflitti*`. Il meccanismo ha **due tempi**:

1. `preparaSegnalazioniConflitti(box, DBallineamenti, DBDefault)` raccoglie le regole del box e le
   mette in sospeso in `segnalazioniConflittiPendenti`;
2. `controllaSegnalazioniConflittiPendenti(box)` guarda alla fine se gli elementi che non dovevano
   toccarsi si toccano, e segnala.

Due tempi perché **durante la lavorazione i conflitti sono transitori**: un elemento è sopra un
altro finché non viene spostato. Per la stessa ragione `indexNew` alza
`sospendiControlloSegnalazioniConflitti` attorno al fix foto.

**La lettura delle regole non è qui:** vive in [cssRegoleConflitti](regoleConflitti.md), fuori
da InDesign e con i suoi test.

## Comporre

- `applicaComposizioneBox(...)` → esegue sul documento il piano calcolato da
  [cssComposizioneBox](composizioneBox.md): duplicazioni e ordine di sovrapposizione.
- `riapplicaComposizioneBox(...)` → lo rifà dopo che le cose si sono mosse.
- `riportaDentroAlBox(...)` ed `elementoDentroAlBox(...)` → il rientro degli elementi derivati.
- `applicaOperazioniDopoFixFoto(box, bounds)` → il momento `dopoFixFoto` di
  [cssSequenzaOperazioni](sequenzaOperazioni.md).

## Evitare la traccia della base

Una regola di allineamento con `evitaTracciaAllineamento.evitaTracciaBase` vero passa, dopo le
ancore, da `fixCollisioneTracciaBase`: il gruppo allineato viene spostato dentro il bordo della base
di `spessore della traccia` (secondo l'allineamento del tratto) più `distance` in mm, misurando il
testo se `useTextBounds` è vero. **Se la base non ha traccia (`strokeWeight` 0) non fa niente**:
accenderla su una regola è innocuo finché lo stile della base non ha un bordo, come `base_P_Parmigiano`
(I20-1026). Nei kit volantino di Edro21 ce l'hanno i `Loghi_*` (distanza 1) e i gruppi principali
`Campi_DX` / `Campi_SX` (distanza 0, testo adiacente al bordo).

## Variabili

| nome | cos'è |
|---|---|
| `segnalazioniConflittiPendenti` | le regole preparate per il box in lavorazione, in attesa del controllo finale |
| `sospendiControlloSegnalazioniConflitti` | quando è vero il controllo non scatta; lo alza `indexNew` attorno al fix foto |

## Funzioni di servizio

- `makeRegexFromGroupName(nome)` → trasforma `sy_ombra*` in `/^sy_ombra.*$/`. Toglie i suffissi
  `[itemLink]` e `[exist]` e protegge i caratteri speciali tranne l'asterisco. **È la funzione la
  cui chiamata senza `this.` teneva ferma `reflowTextFrameAvoidConflicts`**, vedi
  [04-ridimensionamento-e-overflow](04-ridimensionamento-e-overflow.md).
- `parseGroupSpec(nome)` → separa il suffisso `[exist]`, che vuol dire «vale solo se c'è».
- `getRealBounds(item)` → i bounds veri: su una casella di testo quelli del **testo**, non del
  riquadro. Su un elemento cancellato (`isValid === false`) restituisce `undefined`, come un gruppo
  senza figli misurabili.

---

## Cosa è stato rimosso e sistemato in I20-1002

**Cinque membri morti, 211 righe.** Nessuno di questi aveva un chiamante: in tutto il repository
comparivano una volta sola, la propria definizione.

| membro | righe | nota |
|---|---|---|
| `adaptField` | 140 | interpretava una stringa `css` con `move`, `resize`, `max-size*`, `align*`. L'interprete vivo è `calcolaValoreDimensione`, che ha una sintassi diversa |
| `getBoundsLineByIndex` | 48 | `getBoundsLine` invece è viva |
| `normalizzaRegolaSegnalazioniConflitti` | 4 | involucro rimasto a metà strada quando la logica è passata a `cssRegoleConflitti` con I20-974 |
| `splitSegnalazioniConflittiSpec` | 4 | idem |

**`etichetteSegnalate` ripulita.** Il membro c'era ma era inerte: tutti e tre gli accessi — l'azzeramento in `applicaRidimensionamento` e le due letture in `fixOverflowFromBox` — erano senza
`this.` e lavoravano su una globale implicita. Funzionava perché sbagliavano tutti allo stesso modo,
ma bastava che qualcuno scrivesse `this.etichetteSegnalate` per far sparire le segnalazioni in
silenzio. Ora il membro è quello vero e i tre accessi passano da `this.`.

**I `catch` silenziosi, resi espliciti dove serviva.** Erano ventuno, e non sono tutti uguali:

- in `getAllineamentiDB` il `console.error` **era commentato**. Se la copia di riserva in
  `allineamenti.json` non si scrive, il prossimo scaricamento fallito non ha su cosa ripiegare e
  l'operazione si annulla. Ora c'è un errore vero, `CSF-009`.
- i tre ripieghi sull'id — `getBoxKeySegnalazioniConflitti`, `getItemKeySegnalazioniConflitti`,
  `elementoVisibilePerSegnalazioniConflitti` — hanno un valore alternativo nella riga successiva:
  lì è scritto **dentro il `catch`** cosa succede, invece di un log che ripeterebbe la stessa cosa a
  ogni chiamata.
- i tredici dentro `reflowTextFrameAvoidConflicts` sono **fallback deliberati**: l'algoritmo
  interroga InDesign su proprietà che su certi oggetti non esistono e prova subito la strada
  alternativa. Un log lì significherebbe una riga in console per ogni carattere esaminato. C'è una
  nota in testa alla funzione che spiega la convenzione.

Resta vero che **in questo file un errore non fa rumore**, ed è il motivo per cui i due difetti
gravi di I20-1002 sono rimasti nascosti per anni. A prevenirne il ritorno c'è ora
`tests/plugin/cssFrameworkChiamateMembri.test.js`, che guarda il sorgente invece dei log.
