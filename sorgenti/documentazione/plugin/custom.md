# custom.js

**Cosa è:** il file dell'agenzia, `plugin/Agenzie/<Cliente>/custom.js`. Dal I20-1064 il Plugin lo
legge direttamente da lì, senza copie in radice: lo indica la voce `custom` dell'ipconfig del
cliente, che a sua volta è indicato da `plugin/clienteAttivo.json` (vedi [ipconfig](ipconfig.md)).
Le correzioni si fanno nell'archivio, che è in git. La prima riga dice di quale cliente è.

## Cosa contiene

Due cose diverse.

**I dati della lavorazione corrente**: `area`, `canale`, `codiceFormato` e `tipoLavorazione`, che
scrive `setLavorazione()`, e `contesto_promo`, che `getRefCompiledInBox_Css` imposta a ogni box.

**Le funzioni di comportamento** che il cliente sovrascrive:

- `setLavorazione()` → legge dalla lavorazione corrente i dati che servono alle regole del cliente.
- `bindRefDataCompiled(...)` e `getRefCompiledInBox_Css(...)` → i campi della referenza già
  compilati per il box, pronti da scrivere in InDesign.
- `parseMeccanica_provvisorioCompiled(objRef, allEtichette, canale)` → traduce le etichette di una
  referenza nella **meccanica** del box. È la funzione più lunga del file, più di quattrocento righe, ed
  è il cuore di ciò che distingue un cliente dall'altro.
- Edro21, **stili della base** in `getRefCompiledInBox_Css`: per ogni formato speciale `base_A_…` per
  il canale SC e `base_P_…` per gli altri (SDB, BDP, Piacersi, B&F, Verso Natura, Parmigiano). Vale
  l'ultimo applicato. Dal I20-1046 c'è **Artisti della Qualità** (`base_A_ADQnaz` / `base_P_ADQnaz`),
  riconosciuto da `artistiDellaQualita(objItem)`: il campo `art_qual` è un testo non vuoto, lo stesso
  criterio del server, che allora aggiunge i loghi `Logo_ADQnaz` e `Margherita_ADQnaz`. Viene per
  ultimo, quindi vince su tutti gli altri; non vale per i box focus.
  Se la ref è anche del **Buono del Paese**, il logo (`foto_extra$Logo_BDP$…`) e lo sfondo
  (`sfondo$sfondo_bdp$…`), che il core ha già messo nel box, si **nascondono**
  (`elementoBuonoDelPaese`): starebbero sotto quelli di ADQ. Si fa nel custom e non nel server, per
  non toccare `AgenziaLib.dll`.
- `impaginazioneFotoExtraCustom(...)` → come vanno impaginate foto extra e loghi.
- `decodificaNomeFileConPromo(nomeFile, nomiPromo, codiciFormato)` e `decodificaNomeFile(fullPath)`
  → la scelta del kit dal nome del documento.

**Il fix foto non sta più nel custom.** Le tarature (margini degli ostacoli, del box e delle foto,
elementi da ignorare, distanziamento) dal TASK-9bf94d47 sono nella sezione `fixFoto` del
SourceFrameworkCss del cliente, letta da `CssFramework.getConfigurazioneFixFoto`. Il fix di Edro21
(`setCustomFixFoto`, che provava il box con la descrizione dov'è o spostata in basso a sinistra) dal
I20-1240 è la sequenza `fixFoto.sequenza` dello stesso file, con la fase `descrizioneInBasso`,
eseguita da `SistemazioneFoto.eseguiSequenza` — vedi [sistemazioneFoto](sistemazioneFoto/README.md)
e, per la scelta fra le disposizioni, [sceltaSpazio](sistemazioneFoto/sceltaSpazio.md).

## `callCustom`, l'interruttore

`callCustom: false` — come ha Edro21 oggi — dice a `pluginMiddleware` di **non** leggere da qui ma
dalla configurazione scaricata dal server. Questo file resta allora solo per ciò che il server non
sa ancora esprimere.

È la direzione in cui il progetto si muove, e spiega perché i `custom.js` delle agenzie hanno
dimensioni così diverse fra loro: Coopfi e Famila stanno sotto le 120 righe, Edro21 ne ha circa
1.100.

## Perché qui non ci sono ricollocazioni proposte

Il criterio «un file, un concetto» vale anche qui, ma il concetto **è** «tutto quello che questo
cliente fa di suo». Il movimento giusto non è spostare funzioni altrove: è **svuotare il file**
portando le tarature nella configurazione del server, che è esattamente ciò che `callCustom: false`
rende possibile.
