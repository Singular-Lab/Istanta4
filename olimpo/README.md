<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://coveralls.io/github/nestjs/nest?branch=master" target="_blank"><img src="https://coveralls.io/repos/github/nestjs/nest/badge.svg?branch=master#9" alt="Coverage" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ yarn install
```

Il progetto usa Yarn 4.18.1, versionato in `.yarn/releases`: basta un `yarn` qualsiasi (anche 1.x) per usarlo. Dipendenze e versioni sono fissate da `yarn.lock`.

## Security configuration

### Security perimeter

- Le pagine private `/olimpo/private*` e gli endpoint `/olimpo/impostazioni/*` sono riservati alla dashboard privata.
- Gli endpoint pubblici di consultazione media restano pubblici per scelta di progetto:
  `/olimpo/foto/*`, `/olimpo/materiali/getMaterialePDF`, `/olimpo/materiali/getThumbnailMaterialePdfs`,
  `/olimpo/materiali/getPagineMaterialePDF`, `/olimpo/materiali/getVideoOnDemand`,
  `/olimpo/veste/elementiPagina`, `/olimpo/veste/estrattoPagina`.
- Se un IP non e autorizzato per la dashboard privata, il browser viene reindirizzato alla pagina HTML
  `/olimpo/private-forbidden`.

### `.env` utili per restare sicuro

Questi sono i campi di configurazione rilevanti per la sicurezza della dashboard privata e delle integrazioni sensibili.

| Campo | Obbligatorio | Default | Consiglio |
| --- | --- | --- | --- |
| `PRIVATE_DASHBOARD_SECRET` | Consigliato fortemente | fallback su `FICO_SECRET` | Usa una secret dedicata, lunga e casuale, diversa da tutte le altre. |
| `FICO_SECRET` | Si | nessuno | Serve ancora ad altre parti del sistema; non riutilizzarla come secret condivisa pubblicamente. |
| `PRIVATE_DASHBOARD_ALLOWED_IPS` | No | vuoto | Usa una allowlist IP separata da virgole, ad esempio `127.0.0.1,::1,203.0.113.10`. |
| `OLIMPO_RETI_INTERNE` | No | loopback e reti private | Indirizzi o reti CIDR in più, separati da virgole, da trattare come rete interna: per esempio un reverse proxy con IP pubblico (`198.51.100.2` o `198.51.100.0/28`). Vedi sotto "Indirizzo del client dietro un proxy". |
| `PRIVATE_SESSION_TTL_HOURS` | No | `8` | Durata massima della sessione dashboard. In produzione usa valori contenuti. |
| `PRIVATE_SESSION_IDLE_MINUTES` | No | `30` | Timeout di inattivita. Riducilo se vuoi sessioni piu strette. |
| `PRIVATE_SESSION_MAX_ACTIVE` | No | `3` | Numero massimo di sessioni dashboard contemporanee consentite. |
| `PRIVATE_SESSION_BIND_USER_AGENT` | No | `true` | Lascia `true` per legare la sessione al browser che l ha aperta. |
| `PRIVATE_SESSION_BIND_IP` | No | `false` | Metti `true` solo se gli IP client sono stabili e prevedibili. |
| `PRIVATE_SESSION_SLIDING` | No | `true` | Se `true`, la sessione si rinnova mentre l utente e attivo. |
| `FORCE_SECURE_COOKIES` | No | `false` | In produzione con HTTPS metti `true` per forzare cookie `Secure`. |
| `CORS_ORIGINS` | Consigliato in produzione | solo `localhost` / `127.0.0.1` se vuoto | Inserisci solo gli origin frontend autorizzati, separati da virgole. |
| `NODE_ENV` | Consigliato | `development` implicito | In produzione imposta `production` per abilitare comportamento piu sicuro e HSTS. |

### Campi sensibili da proteggere

Anche se non sono parametri "dashboard", questi valori non devono mai essere esposti o committati:

- `DB_PASSWORD`
- `ISTANTA_AUTH_TOKEN`
- `FICO_SECRET`
- `PRIVATE_DASHBOARD_SECRET`

### Configurazione consigliata per produzione

```env
NODE_ENV=production

FICO_SECRET=metti-qui-una-secret-lunga-e-casuale-per-le-integrazioni
PRIVATE_DASHBOARD_SECRET=metti-qui-una-secret-diversa-e-dedicata-alla-dashboard

PRIVATE_DASHBOARD_ALLOWED_IPS=203.0.113.10,198.51.100.20

PRIVATE_SESSION_TTL_HOURS=8
PRIVATE_SESSION_IDLE_MINUTES=30
PRIVATE_SESSION_MAX_ACTIVE=2
PRIVATE_SESSION_BIND_USER_AGENT=true
PRIVATE_SESSION_BIND_IP=false
PRIVATE_SESSION_SLIDING=true

FORCE_SECURE_COOKIES=true
CORS_ORIGINS=https://admin.example.com
```

### Raccomandazioni operative

- Usa sempre HTTPS davanti all applicazione.
- Se sei dietro reverse proxy, inoltra correttamente `X-Forwarded-Proto: https`.
- Indirizzo del client dietro un proxy: Olimpo legge `X-Forwarded-For` solo quando la connessione arriva dalla rete interna (loopback, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `::1`, `fc00::/7` e le voci di `OLIMPO_RETI_INTERNE`). In quel caso usa l'ultimo indirizzo dell'intestazione fuori dalla rete interna, mai i primi valori, che scrive il client. Il proxy deve aggiungere l'indirizzo vero in fondo (`proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;` in nginx). Se il proxy davanti a Olimpo ha un IP pubblico, aggiungilo a `OLIMPO_RETI_INTERNE`: altrimenti lista degli IP ammessi e limite dei tentativi di accesso vedono l'IP del proxy per tutti.
- Non riutilizzare `FICO_SECRET` come secret della dashboard: preferisci `PRIVATE_DASHBOARD_SECRET`.
- Mantieni `PRIVATE_DASHBOARD_ALLOWED_IPS` il piu stretto possibile.
- Riduci `PRIVATE_SESSION_MAX_ACTIVE` a `1` o `2` se l area privata e usata da poche persone.
- Attiva `PRIVATE_SESSION_BIND_IP=true` solo se gli utenti entrano da IP stabili; con reti mobili, VPN variabili o proxy aggressivi puo creare logout indesiderati.
- Non pubblicare mai il file `.env`.
- Ruota periodicamente `FICO_SECRET`, `PRIVATE_DASHBOARD_SECRET` e `ISTANTA_AUTH_TOKEN`.
- Per la UI privata usa `yarn build` per la build completa oppure `cd ui && yarn build` se vuoi rigenerare solo la SPA React (ui/ ha il proprio `yarn.lock`).

## Compile and run the project

```bash
# development
$ yarn start

# watch mode
$ yarn start:dev

# production mode
$ yarn start:prod
```

## Migrazioni del database

All'avvio Olimpo applica le migrazioni dello schema che il database non ha ancora
(`src/db/migrazioni/`). Lo schema di partenza lo crea ancora `synchronize` di Sequelize. Le migrazioni
servono per quello che `synchronize` non fa, per esempio aggiungere un valore a un tipo enum che esiste
già.

- **File:** ogni migrazione è un file `src/db/migrazioni/sql/NNNN_nome.sql`, con quattro cifre numerate
  di seguito da `0001` e il nome in minuscolo con trattini bassi. La build li copia in `dist`
  (`nest-cli.json`).
- **Transazione:** le migrazioni mancanti si applicano nell'ordine, in una sola transazione con un
  advisory lock, perché in produzione partono più worker insieme.
- **Storico:** ogni migrazione applicata si registra nella tabella `migrazioni_schema`, con l'impronta
  sha256 del file.
- **Errori:** se una migrazione fallisce, l'avvio si ferma e il database resta com'era. L'avvio si ferma
  anche se una migrazione già applicata è stata modificata: una migrazione applicata non si cambia più,
  e la correzione va in una migrazione nuova.
- **Rieseguibili:** scrivi le migrazioni in modo che si possano rilanciare (`IF NOT EXISTS`, controlli
  in un blocco `DO`). Devono funzionare sia sui database esistenti sia su quelli appena creati da
  `synchronize`.
- **Esclusione:** `OLIMPO_MIGRAZIONI_ALL_AVVIO=false` esclude le migrazioni dall'avvio, e il log lo
  segnala.

`sql/alterazione_tipo_utente.sql` è lo script storico che creò `tipo_utenti_finale`. La migrazione
`0001` ci aggiunge i tipi di utente di Fidelity che mancavano: Category, Marketing e IT.

## Processi in produzione

Con `NODE_ENV=production` Olimpo distribuisce le richieste su più processi Node (cluster). Il codice
è in `src/cluster/cluster-olimpo.ts`.

- **Quanti:** `OLIMPO_WORKERS`, oppure 2 se la variabile manca. Mai più delle CPU disponibili.
  In passato erano tanti quante le CPU dell'host, anche dentro Docker: troppi pool verso Postgres e
  processi che morivano all'avvio.
- **Avvio:** i processi partono uno alla volta. Il successivo parte solo quando il precedente accetta
  richieste, così `synchronize` e le migrazioni le esegue il primo processo.
- **Cartelle:** ogni processo legge le cartelle attive WEB, ARCHIVIO, VIDEO e MATERIALI di
  `absolute_paths` prima di accettare richieste. Se ne manca una, il processo non parte e il log
  dice quale manca.
- **Riavvio:** un processo che termina riparte dopo 1, 2, 4… secondi, fino a 30 secondi. L'attesa
  torna a 1 secondo dopo un minuto di vita.
- **Chiusura:** con SIGTERM i processi non vengono riavviati.

## Immagini delle pagine dei PDF

`getThumbnailMaterialePdfs?id=...&page=N` restituisce la pagina N in WebP. Il codice è in
`src/materiali/pagine-pdf.ts`.

- **Due rese:**
  - senza `dpi`, o con `dpi=150`: la pagina a 150 dpi di sempre, per anteprime e miniature;
  - con `dpi=300`: la pagina per leggere le scritte dei prodotti. Ghostscript la disegna a
    600 dpi senza antialias, sharp la riduce a 300 (`lanczos3`) e la codifica in WebP qualità 75
    con `smartSubsample`. Non si usa `-dGraphicsAlphaBits`: su certi PDF rallenta il disegno
    fino a 26 s per pagina. Un disegno richiede circa 4-8 s e 300 MB di memoria.
  - Ogni altro valore risponde 400.
- **Resa base invariata:** il disegno a 150 dpi non va cambiato. Serve anche a calcolare l'MD5
  dei PDF di una pagina, che riconosce i doppioni, e il dHash con cui si confrontano i PDF.
- **Cache:** `thumbnails/{id}_page{N}.webp` e `thumbnails/{id}_page{N}_300dpi.webp`. Il file
  in cache si serve così com'è (header `X-Olimpo-Dpi` con la resa servita), e si ridimensiona
  solo se la richiesta indica `width` e `height`. La pagina ridotta si conserva accanto a quella
  intera, per esempio `thumbnails/{id}_page{N}_320x360.webp`, e si serve da lì alle richieste
  successive della stessa misura. Si rifà se la pagina intera è più recente.
- **Nessun disegno a 300 dpi durante una richiesta:**
  - se la pagina a 300 dpi non è ancora pronta, Olimpo risponde subito con quella a 150 dpi,
    con `Cache-Control: no-store` perché il browser non la conservi al posto dell'altra;
  - insieme mette il PDF in testa alla coda di background;
  - la pagina a 150 dpi che manca si disegna invece subito, in circa un secondo.
- **Coda di background:**
  - una per processo, che disegna una pagina a 300 dpi alla volta con una breve pausa fra
    l'una e l'altra;
  - un PDF già in coda non si aggiunge di nuovo;
  - un file `.lock` accanto alla pagina impedisce che due processi la disegnino insieme; un lock
    più vecchio di 10 minuti viene da un processo morto e si riprende.
- **Upload di un PDF:** dopo le miniature a 150 dpi e le pagine SVG, il PDF entra nella coda.
- **PDF già archiviati:** `GET /olimpo/materiali/generateAllThumbnails?dpi=300` (autenticato) li
  passa alla coda uno alla volta, dai più recenti per data del file, e mostra l'avanzamento in
  SSE.
  - Crea solo i file `_300dpi.webp` che mancano: originali, miniature, MD5 e dHash non cambiano.
  - Si può riprendere: dopo un riavvio basta rilanciarla, salta le pagine pronte.
  - Una seconda chiamata mentre la prima è in corso risponde con un errore.
  - Le pagine chieste nel frattempo passano davanti.

## Grafica delle pagine dei PDF (veste)

Due letture per il sito delle promozioni di Istanta Web Platform, che prende dal volantino il titolo e i
colori. Il codice è in `src/veste/`. Non scrivono in archivio e non conservano i risultati.

- **`GET /olimpo/veste/elementiPagina?id=...&page=1&proporzione=...`:** gli oggetti disegnati nella pagina,
  in JSON (`ElementiPagina` in `src/veste/tipi.ts`): riquadro, colore, sagoma. Dei testi dice solo dove
  stanno e se contengono cifre: il testo non esce mai.
- **`GET /olimpo/veste/estrattoPagina?id=...&page=1&proporzione=...&elementi=12-40,44&larghezza=600`:** un WebP
  con trasparenza dei soli elementi chiesti, largo al massimo 600 o 1200 pixel e alto al massimo il
  doppio. Le misure sono in `X-Larghezza` e `X-Altezza`.
- **`proporzione`:** larghezza/altezza della pagina rifilata. I riquadri sono frazioni di quella pagina,
  come per `ritaglio` in `getThumbnailMaterialePdfs`. Senza, la pagina è tutta l'immagine del PDF,
  abbondanza compresa.
- **Errori:**
  - 400: parametri non validi;
  - 404: materiale, file o pagina che non c'è;
  - 422: pagina non leggibile, perché troppo pesante o con effetti di fusione che `pdftocairo` non separa;
  - 503 con `Retry-After`: Olimpo sta già leggendo altre pagine.
- **Processo a parte:** `pdftocairo`, lettura dell'SVG e resa girano in un processo figlio (`figlio.ts`)
  con al massimo 40 secondi, 1 GB di memoria e 40 MB di SVG.
- **Coda:** una lettura alla volta fra tutti i processi di Olimpo, con un file `.lock` nella cartella
  temporanea, e al massimo 4 per processo fra quella in corso e quelle in attesa. È separata dalla coda
  delle pagine a 300 dpi.

## Miniature delle foto

`getThumbNailOnDemand?guidId=…&width=…&height=…` riduce l'anteprima web della foto, in proporzione
e senza mai ingrandirla. Il codice è in `src/miniature/`.

- **Cache:** la miniatura ridotta si conserva su disco e si serve da lì alle richieste successive
  della stessa foto alla stessa misura. Prima si riduceva la foto a ogni richiesta.
- **Cartella:** `OLIMPO_CACHE_MINIATURE`, oppure `uploads/cache-miniature` nella cartella
  dell'applicazione se la variabile manca. Nel container è dentro il volume `olimpo_uploads`. Non
  va dentro la cartella WEB, che le conversioni scorrono file per file.
- **Foto cambiata:** il nome della miniatura dipende da percorso, data e dimensione della foto.
  Una foto rigenerata produce una miniatura nuova; quella vecchia resta sul disco, senza essere più
  servita.
- **Cartella non scrivibile:** la miniatura si serve lo stesso, senza conservarla, e il log lo
  dice una volta.
- **Pulizia:** non c'è una pulizia automatica. Le miniature si possono cancellare in qualunque
  momento: si rifanno alla prima richiesta.

## Log di dettaglio

Le rotte più chiamate (`getThumbNailOnDemand`, `getFotoOnDemand`, `getThumbnailMaterialePdfs`)
scrivono le righe di dettaglio delle richieste andate a buon fine solo con
`OLIMPO_LOG_DETTAGLIO=true`. Gli errori si scrivono sempre.

## Test senza Docker

- **Test d'integrazione delle migrazioni:** girano su un PostgreSQL locale, senza Docker. Il database
  di prova lo indica `OLIMPO_TEST_DB_URL` e viene cancellato e ricreato a ogni esecuzione, quindi il
  nome deve finire in `_test`. Senza la variabile i test si saltano.

  ```bash
  OLIMPO_TEST_DB_URL=postgres://utente:password@localhost:5433/olimpo_test yarn test --runInBand
  ```

- **Prova di avvio,** al posto di `docker build` quando Docker non c'è (PostgreSQL 13 o superiore):

  ```bash
  yarn build
  OLIMPO_TEST_DB_URL=postgres://utente:password@localhost:5433/olimpo_test yarn prova:avvio
  ```

  Lo script:
  1. prepara la tabella `auth` come sulle installazioni esistenti;
  2. avvia `node dist/src/main.js` come nel container;
  3. controlla che, in produzione con `OLIMPO_WORKERS=2`, partano 2 processi uno dopo l'altro;
  4. controlla che la migrazione 0001 sia applicata e che un utente Marketing ottenga il passaporto;
  5. controlla che, senza la cartella VIDEO, Olimpo non accetti richieste e che le attese prima dei
     riavvii crescano (1, 2 e 4 secondi);
  6. alla fine elimina il database e i file temporanei.

- **pikepdf:** i test sullo spazio colore dei file `.ai` richiedono `pikepdf`
  (`apt install python3-pikepdf`). In locale, se manca, si saltano con un avviso. In CI non si
  saltano mai.

## Run tests

```bash
# unit tests
$ yarn test

# e2e tests
$ yarn test:e2e

# test coverage
$ yarn test:cov
```

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
