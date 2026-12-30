# Deployment set `istanta-correggo`

Questa cartella contiene tutto ciò che serve per far girare **Istanta e
Correggo4** su una macchina target gestita da Company.AI.Runner. È materiale di
macchina, non di release: lo si copia una volta quando si prepara il target, e
da lì in poi non lo si tocca più. Gli aggiornamenti di versione li applica il
Runner riscrivendo le sole variabili immagine in `release.env`.

| File | A cosa serve |
| --- | --- |
| `compose.production.yaml` | I servizi. Lo esegue il Runner, non va lanciato a mano. |
| `release.env.example` | Variabili di sostituzione del compose. Il Runner ci scrive `ISTANTA_IMAGE` e `CORREGGO4_IMAGE`. |
| `istanta.env.example` | Configurazione completa di Istanta: nell'immagine non c'è un appsettings.json. |
| `correggo4.env.example` | Ambiente aggiuntivo del container Correggo4. |
| `postgres-init/` | Script eseguiti al primo avvio di PostgreSQL: database di Correggo4, schemi e utente amministratore. |
| `proxy-templates/` | Configurazione di nginx: due origini TLS, una per applicazione. |
| `schemas/` | Gli schemi SQL applicati al primo avvio, una sottocartella per database. |

**Tutti i servizi sono in container.** Oltre alle due applicazioni ci sono:

- **PostgreSQL**, con un database e un ruolo per componente. `istanta` lo crea
  l'immagine leggendo `POSTGRES_DB`/`POSTGRES_USER`, `correggo4` lo crea lo
  script di init.
- **Redis**, che non è una scelta di comodo: la connection string
  `IstantaSession` alimenta `AddStackExchangeRedisCache` in `Istanta/Program.cs`,
  quindi è la cache di sessione, non un database SQL.
- **nginx**, che termina il TLS e dà a ciascuna applicazione la propria origine
  su due porte distinte. Porte separate invece di prefissi di percorso, perché
  un prefisso richiederebbe a ciascuna applicazione di sapere di vivere sotto un
  path base, e nessuna delle due è configurata per farlo.

Né PostgreSQL, né Redis, né nginx sono componenti della release: il ControlPlane
non li conosce e il Runner non li aggiorna.

## 0. Portare il bundle sul target

Vale sia per una macchina nuova sia per una già installata: è la stessa
operazione, e conviene che resti una sola.

```bash
# dal PC di sviluppo
scp -r docker/istanta-correggo UTENTE@TARGET:/tmp/

# sul target
sudo mkdir -p /opt/company-ai/projects/<progetto>
cd /opt/company-ai/projects/<progetto>
sudo bash /tmp/istanta-correggo/install-bundle.sh
```

Lo script si lancia con `bash` davanti perché arriva in `/tmp` senza permesso
di esecuzione: `scp` da Windows non trasferisce il bit `+x`, e su alcune
distribuzioni `/tmp` è montata `noexec`. Invocato direttamente, `sudo` risponde
`Permission denied`. Gli script copiati nella directory del progetto ricevono
invece il `+x` da `install-bundle.sh`.

Su una directory vuota copia tutto e crea i tre file d'ambiente dai rispettivi
esempi, che vanno poi compilati. Su una macchina già installata aggiorna i file
del bundle e lascia stare quelli compilati.

Compilati i `.env`:

```bash
sudo ./prepare-target.sh
```

Il motivo per cui questo passaggio esiste come script e non come elenco di
comandi da ripetere: su una macchina nuova si copia tutto insieme e il bundle è
coerente per costruzione, mentre su una già installata si tende ad aggiornare un
file alla volta, e la deriva non si vede — i file hanno lo stesso nome e lo
stesso aspetto di quelli giusti.

Sovrascrive tutto ciò che appartiene al bundle e riporta cosa è cambiato.
**Non tocca mai** i file d'ambiente compilati, i certificati e le directory di
dati: appartengono alla macchina. Se un `.env` manca lo crea dall'esempio e lo
dice, perché a quel punto va compilato prima di distribuire.

Se il compose risulta fra i file aggiornati, i container vanno **ricreati** e non
riavviati: i mount e le variabili si fissano alla creazione.

## 1. Gli schemi

Nessuna delle due applicazioni crea il proprio schema all'avvio: lo aggiornano
con le migration (sotto). Gli schemi di partenza sono
**già in questa cartella** e vengono applicati al primo avvio di PostgreSQL:

```
schemas/istanta/01-istanta.sql   -> database di Istanta,   applicato come utente istanta
schemas/correggo4/01-schema.sql  -> database di Correggo4, applicato come utente correggo4
```

Risultato verificato: **25 tabelle** per Istanta e **31** per Correggo4, e
corrispondono esattamente a quelle della Baseline dei contesti EF — nessuna in
più, nessuna in meno. Fino a I20-1186 lo schema di Correggo4 qui era fermo a 21
tabelle (senza timone, policy, finestre dei Category e foto caricate): ora è la
copia di `correggo4/db/correggo4_schema.sql`, con tre righe di intestazione.

Da I20-1106 Istanta applica da sola, **all'avvio**, le migration EF pendenti dei
suoi due contesti (`Migrazioni.ApplicaAllAvvio` in `Program.cs`; si spegne con
`Migrazioni__ApplicaAllAvvio=false` in `istanta.env`). Il primo avvio su un
database appena creato dal bundle applica quindi `EanA300ContractA5000` e
`PromoBackup`; su un database che esiste già applica solo quelle che mancano
nelle sue tabelle `__EFMigrationsHistory_ctx1` e `__EFMigrationsHistory_ctx2`.
Per questo `01-istanta.sql` resta lo schema della Baseline e **non va esteso a
mano** con le tabelle o le colonne che arrivano con una migration: all'avvio la
migration le troverebbe già create e Istanta si fermerebbe.

Da I20-1186 vale lo stesso per Correggo4 (`Migrazioni.ApplicaAllAvvio` in
`correggo4/app/Correggo4/Data/Migrazioni.cs`; si spegne con
`Migrazioni__ApplicaAllAvvio=false` in `correggo4.env`). Un solo contesto, quindi
una sola tabella di storico, `__EFMigrationsHistory`. La prima migration dopo la
Baseline è `AggiungiModificaGruppo` (`volantini_timone_voci.modifica_gruppo`).
Su un database di Correggo4 che esiste già il primo avvio crea la tabella di
storico, registra la Baseline senza toccare niente e applica le successive.
`ALTER TABLE` lo può fare solo il proprietario della tabella: se le tabelle non
sono del ruolo con cui gira Correggo4 (`CORREGGO_DB_USER`), l'avvio si ferma con
"must be owner". Il bundle le crea già con quel ruolo; su un database fatto a mano
va controllato prima:

```bash
docker exec istanta-correggo-postgres-1 psql -U istanta -d correggo4 -tAc "select tablename, tableowner from pg_tables where schemaname='public' and tableowner <> '${CORREGGO_DB_USER:-correggo4}'"
```

Nessuna riga = a posto.

### `01-istanta.sql` è generato, non copiato

Istanta usa due contesti EF sulla stessa connection string
`IstandaConnectionDb`, entrambi codice vivo: `edro21_dbContext` (`Models`) mappa
11 tabelle, `Edro21_DbContext2` (`Models_2`) ne mappa 15. Tutte con `ToTable`
esplicito, quindi il nome fisico è sempre snake_case, con due sole eccezioni
volute: `AttivitaLog` → `AttivitaLogs` e `Attivitum` → `Attivita`.

I due file alla radice del repository, `pg-ctx1.sql` e `pg-ctx2.sql`, **non
riflettono più quel modello**: contengono 15 tabelle PascalCase residue della
convenzione precedente — `Promo`, `PromoLavorazioni`, `AddestramentoExcel`,
`MenaboPagine`, `Attivitum` e altre — verso cui nessun `ToTable` punta.
Applicarli così com'erano creava 40 tabelle, 15 delle quali morte.

`01-istanta.sql` è quindi composto tenendo solo le 25 tabelle mappate, ordinate
perché ogni genitore precede i suoi figli. Al DDL originale è stata applicata
**una** correzione: in `promo_importazioni` la chiave esterna riferiva
`"Attivitum" ("Id")`, cioè il nome dell'entità e una colonna PascalCase; ora
riferisce `"Attivita" (id)`, che è la tabella davvero mappata e la sua colonna
reale.

Esclusa anche `promo_lavorazioni_records_register`: il codice non la usa più —
compare solo come entità e come collezione di navigazione, in nessuna query — e
nei file sorgente esisteva comunque solo col vecchio nome PascalCase.

**Va rigenerato** solo se cambia la Baseline dei contesti o i due file sorgente:
le modifiche successive viaggiano con la loro migration, che Istanta applica
all'avvio. L'alternativa strutturale, che elimina il problema alla radice, è
generare il DDL direttamente dai contesti con `dotnet ef dbcontext script`: uno
schema così non può divergere dal codice.

## 2. Catalogo ControlPlane

Nella pagina Progetti, i componenti devono avere la variabile immagine allineata
al compose:

| Componente | `EnvironmentVariable` | Tipo |
| --- | --- | --- |
| `istanta` | `ISTANTA_IMAGE` | ContainerImage |
| `correggo` | `CORREGGO4_IMAGE` | ContainerImage |
| `agenzia-lib` | — | File |

`agenzia-lib` è un artifact di tipo File: il Runner lo scarica via ORAS e lo
installa in `WorkingDirectory/<DestinationPath>`. Configurate `DestinationPath`
come `external_lib/AgenziaLib.dll`, e fate combaciare `ISTANTA_EXTERNAL_LIB_DIR`
in `release.env` con quella stessa directory, che il compose monta in sola
lettura su `/app/external_lib`. Istanta rilegge la DLL a ogni chiamata, quindi
l'aggiornamento non richiede il riavvio del container.

## 3. Preparare il target

La directory di lavoro è quella che il Runner usa per questo progetto, e prende
il nome del **progetto** in ControlPlane — `istanta4` — non del deployment set.
Sbagliarla è facile e si paga caro: i percorsi in `release.env` punterebbero
altrove, Docker creerebbe directory vuote senza dire niente, e PostgreSQL
partirebbe senza schemi.

`/percorso/bundle` è la directory in cui hai copiato questa cartella sul target.

```bash
sudo mkdir -p /opt/company-ai/projects/istanta4
cd /opt/company-ai/projects/istanta4

sudo cp /percorso/bundle/compose.production.yaml .
sudo cp /percorso/bundle/prepare-target.sh .
sudo cp -r /percorso/bundle/postgres-init .
sudo cp -r /percorso/bundle/proxy-templates .
sudo cp -r /percorso/bundle/schemas .
sudo cp /percorso/bundle/release.env.example    release.env
sudo cp /percorso/bundle/istanta.env.example    istanta.env
sudo cp /percorso/bundle/correggo4.env.example  correggo4.env
sudo chmod 600 release.env istanta.env correggo4.env
sudo chmod +x prepare-target.sh
```

Gli schemi arrivano con il bundle e non vanno copiati a mano.

Ora si compilano i tre `.env`, e **poi**:

```bash
sudo ./prepare-target.sh
```

Lo script legge `release.env`, crea le directory di dati assegnandole all'utente
con cui girano le applicazioni (UID 1654, l'utente `app` delle immagini .NET),
verifica che gli script di init e gli schemi ci siano davvero — non che le
cartelle esistano: che contengano i file — e si ferma elencando cosa manca.

Non è una comodità. Docker non fallisce mai su un bind mount il cui percorso non
esiste: lo crea vuoto, di proprietà di root, e prosegue. Il guasto si manifesta
molto dopo e lontano dalla causa, e nel caso di PostgreSQL non si corregge
nemmeno dopo aver sistemato il percorso, perché gli script di
`/docker-entrypoint-initdb.d` girano soltanto su un volume vuoto.

### La configurazione di Istanta vive tutta in `istanta.env`

In `.gitignore` `appsettings*.json` è escluso — restano solo i `.template.json` —
quindi la CI costruisce da un clone pulito e **l'immagine non contiene alcun
appsettings.json**. Il container parte senza valori di default, e ogni chiave
che serve va dichiarata come variabile d'ambiente.

C'è un'unica eccezione, il file del cliente. `ISTANTA_CLIENTE` in `release.env`
dice quale cliente è montato su questa installazione: `Program.cs` carica allora
`appsettings.<cliente>.json` e si ferma se manca, e `/Agenzia/script.js` serve lo
script di `ScriptAgenzia/<cliente>`. Il file lo prepari tu, sull'host, e il
compose lo monta in `/app` dal percorso `ISTANTA_CLIENT_CONFIG`. Può contenere
solo le chiavi proprie del cliente, o anche soltanto `{}`: le variabili
d'ambiente, `istanta.env` compreso, vincono comunque sul file.

```bash
echo '{}' | sudo tee /opt/company-ai/projects/istanta4/appsettings.cliente.json
```

Va creato **prima** di distribuire: un bind mount su un file che non esiste
diventa una directory vuota, e Istanta non parte. `prepare-target.sh` controlla
nome, file, JSON e permessi, e — quando l'immagine è già sul target — che in
`ScriptAgenzia` ci sia la cartella del cliente.

`istanta.env.example` contiene l'intera configurazione del modello
`Istanta/appsettings.famila.template.json` già tradotta, con la convenzione .NET:
doppio underscore al posto dei due punti, indice numerico per gli elementi di un
array.

```
fico.secretKey                     ->  fico__secretKey
sync_options.extPreLavorazione[0]  ->  sync_options__extPreLavorazione__0
fico.userDataPolicy[1].dest        ->  fico__userDataPolicy__1__dest
```

Due accortezze che il file ricorda riga per riga. I percorsi dei dati vanno su
`/data`, dove il compose monta `ISTANTA_DATA_DIR`: un percorso relativo come
`wwwroot/exported_files/` finisce nel filesystem dell'immagine e si perde a ogni
release. E `Urls` non va impostata: in container la porta la governano
`ASPNETCORE_HTTP_PORTS` e il mapping del compose.

Per gli indirizzi dei servizi, dentro la rete del progetto si usa il nome del
servizio — `fico__correggoServerUrl=http://correggo4:8080` — mentre Olimpo e
Fidelity stanno in un altro deployment set, quindi in un'altra rete: per loro si
usa `host.docker.internal`, l'alias che il compose aggiunge al container di
Istanta, o l'indirizzo di rete della macchina che li ospita.

### I dati di runtime di `external_source`

I `Source*.json` del cliente non sono contenuto statico: l'applicazione li
**crea e li popola progressivamente**. `ExternalSourceClass.CalcolaMancanti`
risale al padre di `pathSource`, cerca la cartella sorella `vergine` con i
modelli, e crea i file che mancano.

Il compose vi monta sopra un **volume nominato**, `istanta_external_source`, sul
percorso dell'immagine `/app/wwwroot/external_source`. Non è un dettaglio
arbitrario: un volume nominato, alla prima creazione, viene seminato da Docker
con il contenuto che l'immagine ha in quel punto — tutte le cartelle dei clienti
e la `vergine`, già di proprietà dell'utente `app` perché il Dockerfile copia con
`--chown=app:app`. Dalle release successive il volume viene preservato.

Il comportamento è stato verificato provandolo, non dedotto:

| | |
| --- | --- |
| file scritto a runtime | sopravvive alla release |
| file modificato a runtime | non viene sovrascritto dall'immagine nuova |
| file aggiunto nell'immagine nuova | **non arriva** nel volume esistente |

Non serve quindi nessuna semina manuale, e `external_paths__pathSource` resta il
percorso relativo `wwwroot/external_source/<Cliente>/`.

L'ultima riga della tabella è la controindicazione da conoscere: se una release
aggiunge un modello in `vergine` o la cartella di un cliente nuovo, quelli non
entrano da soli in un'installazione esistente. Si copiano a mano:

```bash
seed=$(docker create "$ISTANTA_IMAGE")
docker cp "$seed:/app/wwwroot/external_source/vergine/."   "$(docker volume inspect istanta-correggo_istanta_external_source -f '{{.Mountpoint}}')/vergine/"
docker rm "$seed"
```

Con un bind mount su `/data` questo non sarebbe servito, ma si sarebbe perso il
vantaggio opposto: la semina automatica alla prima installazione, che è il caso
frequente, e che a mano è facile dimenticare — con il risultato che l'
applicazione non trova `vergine`, non crea nulla, e `CalcolaMancanti` restituisce
una lista vuota dentro un `catch` silenzioso.

### Perché non tutto è un volume nominato

Un volume nominato eredita il proprietario dal contenuto che l'immagine ha in
quel punto — ma **solo se quella directory nell'immagine esiste**. Se non c'è,
Docker crea il volume vuoto e `root:root`, mentre le applicazioni girano come
UID 1654: non ci possono scrivere.

Non è un difetto teorico. Su `/home/app/.aspnet/DataProtection-Keys` costa caro:
senza poter scrivere la chiave, DataProtection non cifra il cookie di sessione e
**ogni** pagina risponde 500 — fallisce persino il gestore d'errore, quindi il
messaggio che arriva al browser non dice niente di utile. Lo stesso vale per
`/data/volantini` di Correggo4 e per `/app/ai_models`.

Quei tre percorsi sono quindi bind mount sotto `ISTANTA_DATA_DIR` e
`CORREGGO_DATA_DIR`, che `prepare-target.sh` crea e assegna a 1654 prima del
primo avvio. Restano volumi nominati soltanto `istanta_external_source` e
`istanta_logs` — che l'immagine semina con contenuto già di proprietà di `app` —
più `postgres_data` e `redis_data`, di immagini che si arrangiano da sole.

`prepare-target.sh` crea sotto `ISTANTA_DATA_DIR` anche `jpg`, `exported_files`,
`imported_files` ed `estrazioni`, i percorsi che `istanta.env` mette su `/data`.
Non sono montati a parte, ma Istanta vi scrive file senza creare la directory di
base, e se manca l'operazione fallisce con `DirectoryNotFoundException`. Se in
`istanta.env` si cambia uno di quei percorsi, la directory nuova va creata a mano
con proprietario 1654.

`ai_models` in particolare esiste perché `BackgroundCodeService` vi scrive i
campioni di addestramento usando `AppContext.BaseDirectory`, percorso nel codice
e non configurabile. È materia da dismettere lato applicazione, ma finché scrive
lì va persistito, altrimenti quei file si perdono a ogni release.

Il certificato del proxy, con l'indirizzo IP nel SAN — senza, i browser lo
rifiutano a prescindere:

```bash
cd proxy-certs
sudo openssl req -x509 -nodes -newkey rsa:2048 -days 825 \
  -keyout privkey.pem -out fullchain.pem \
  -subj "/CN=192.168.1.66" -addext "subjectAltName=IP:192.168.1.66"
sudo chmod 600 privkey.pem
cd ..
```

Infine compila `release.env`: password dei due database, e i percorsi assoluti,
che devono corrispondere alle directory appena create.

### Perché i percorsi sono assoluti

Il Runner esegue `docker compose` da dentro il proprio container, parlando con
il daemon dell'host. Un percorso relativo verrebbe risolto nella directory di
lavoro del Runner, `/deployments/istanta-correggo`, che sull'host non esiste:
Docker non segnala niente, crea una directory vuota e il container si ritrova
senza quei file. Per `postgres-init` il risultato sarebbe un database senza
schemi, con l'errore che compare molto più tardi.

### L'inizializzazione avviene una volta sola

Quando il volume `postgres_data` è vuoto. Due conseguenze:

- cambiare una password in `release.env` dopo il primo avvio non la cambia
  dentro il database: serve un `ALTER ROLE` nel container e poi riallineare il
  file;
- se lo script di init fallisce a metà, il volume resta inizializzato
  parzialmente e non viene rieseguito. Si riparte con `docker compose down -v`,
  che **cancella i dati**.

L'healthcheck di PostgreSQL controlla che entrambi i database abbiano tabelle,
non solo che il ruolo esista: un init interrotto a metà fa fallire il
deployment subito, invece di lasciare il guasto latente.

### Il primo utente amministratore

`postgres-init/02-utente-admin.sh` crea al primo avvio un utente in **entrambi**
i database, con le credenziali dichiarate in `release.env`. Serve per entrare la
prima volta: gli utenti successivi si creano dalle applicazioni.

Le due applicazioni memorizzano le password in modo diverso, e lo script fa
quindi due cose diverse:

| | |
| --- | --- |
| Istanta | `utenti.password` è `varchar(50)` e `LoginController` confronta direttamente `utente.Password == password`: la password finisce nel database **in chiaro**. |
| Correggo4 | `utenti.psw_hash` contiene PBKDF2-SHA256 nel formato `pbkdf2.sha256$iterazioni$sale$chiave`, generato con `openssl` dentro il container. |

Che l'hash sia valido non è dedotto: è stato verificato compilando
`correggo4/app/Correggo4/Auth/Password.cs` e passandogli l'hash prodotto dallo
script. `Password.Verifica` accetta la password giusta e rifiuta quella
sbagliata.

Su Istanta l'utente nasce `stato = 1` (Attivo) e `ruolo = 1` (Superadmin),
secondo gli enum in `Istanta/Models/IstantaCore.cs`. Su Correggo4 nasce
`is_super_admin = true`, con ruolo configurabile — 1 è GDO, 2 è Agenzia.

Due vincoli che lo script verifica prima di toccare il database, perché un
errore a metà inizializzazione lascerebbe un volume irrecuperabile: la password
non può superare i **50 caratteri**, che è il limite della colonna di Istanta, e
le tre variabili `ADMIN_*` devono essere impostate.

Sulla password in chiaro: non è una scelta di questo deployment set, è come
funziona Istanta oggi. Le conseguenze pratiche però sono due, e vanno accettate
con consapevolezza. `release.env` va trattato come un segreto — `chmod 600`, che
il README impone già — e quella password non va riusata altrove, perché chi
legge il database la vede. Il rimedio vero è introdurre un hash in Istanta, ed è
lavoro applicativo.

## 4. Configurare il Runner

In `/opt/company-ai/runner/compose.yaml`, sotto `environment` del servizio
`runner`:

```yaml
      Runner__Projects__istanta4__WorkingDirectory: /deployments/istanta-correggo
      Runner__Projects__istanta4__ComposeFile: compose.production.yaml
      Runner__Projects__istanta4__EnvironmentFile: release.env
      Runner__Projects__istanta4__Components__istanta__ComposeService: istanta
      Runner__Projects__istanta4__Components__correggo__ComposeService: correggo4
```

e, sotto `volumes`:

```yaml
      - ${ISTANTA_CORREGGO_DIR:?Set ISTANTA_CORREGGO_DIR in .env}:/deployments/istanta-correggo
```

In `/opt/company-ai/runner/.env`:

```properties
ISTANTA_CORREGGO_DIR=/opt/company-ai/projects/istanta-correggo
RUNNER_COMPOSE_WAIT_SECONDS=300
```

`agenzia-lib` non compare fra i `Components__`: è una dipendenza dichiarata nel
catalogo, e il ControlPlane la aggiunge da sé agli artifact assegnati al target.

## 5. Avviare e verificare

Il primo deployment si lancia dal ControlPlane. Il proxy invece si avvia una
volta a mano, perché il deployment selettivo del Runner non lo tocca.

Il proxy non dipende dalle applicazioni: avviarlo non avvia né Istanta né
Correggo4. nginx risolve i nomi a ogni richiesta, quindi parte anche se una
delle due non c'è e su quella porta risponde 502 finché non arriva. Per questo
si avvia anche su un target dove Correggo4 non è distribuito: la 444 resta
pubblicata e risponde 502.

```bash
cd /opt/company-ai/projects/istanta-correggo
sudo docker --config /opt/company-ai/runner/docker-config compose --env-file release.env -f compose.production.yaml up -d proxy
```

Le verifiche che contano:

```bash
# l'init ha applicato gli schemi
docker logs istanta-correggo-postgres-1 2>&1 | grep "\[init\]"

# quante tabelle per database
docker exec istanta-correggo-postgres-1 psql -U istanta -d istanta   -tAc "select count(*) from pg_tables where schemaname='public'"
docker exec istanta-correggo-postgres-1 psql -U istanta -d correggo4 -tAc "select count(*) from pg_tables where schemaname='public'"

# AgenziaLib installata dal Runner
ls -l external_lib/

# stato di tutti i servizi
docker ps --filter name=istanta-correggo --format '{{.Names}}\t{{.Status}}'
```

### Guardare dentro i container

Le cartelle montate (`data/`, `external_lib/`, …) si leggono dall'host. Per i
file applicativi che girano davvero nel container si entra con `docker exec`.
I nomi dei container sono `istanta-correggo-istanta-1` e
`istanta-correggo-correggo4-1` (`docker ps` li elenca tutti).

```bash
# shell interattiva nel container (le immagini aspnet hanno bash)
sudo docker exec -it istanta-correggo-istanta-1 bash
#   dentro: l'applicazione è in /app (WORKDIR dell'immagine)
#   ls -la /app ; cat /app/appsettings.json ; exit per uscire

# un solo comando, senza entrare
sudo docker exec istanta-correggo-istanta-1 ls -la /app
sudo docker exec istanta-correggo-istanta-1 cat /app/appsettings.json

# stessa cosa per nome di servizio, dalla directory del deployment
cd /opt/company-ai/projects/istanta-correggo
sudo docker compose --env-file release.env -f compose.production.yaml exec istanta bash

# copiare un file o una cartella dal container all'host (e viceversa)
sudo docker cp istanta-correggo-istanta-1:/app/appsettings.json /tmp/
sudo docker cp istanta-correggo-istanta-1:/app /tmp/istanta-app

# i file cambiati rispetto all'immagine (A aggiunto, C cambiato, D cancellato)
sudo docker diff istanta-correggo-istanta-1

# le variabili d'ambiente con cui gira (contiene segreti: non incollarle in giro)
sudo docker exec istanta-correggo-istanta-1 printenv
```

Nel container si è l'utente `app`, che legge tutto `/app` ma non lo modifica.
Per un intervento eccezionale si entra come root con `docker exec -u root -it …`,
ma ogni modifica fatta dentro il container si perde alla ricreazione (deploy o
`up --force-recreate`): le correzioni vere passano da una release. In `/app` ci
sono i file compilati (`Istanta.dll`, `wwwroot/`, …), non i sorgenti.

### Dove finiscono sull'host i file che l'app scrive

L'applicazione scrive su un percorso **del container** (per esempio
`/data/exported_files`). Per trovare la cartella vera sull'host servono due
passaggi: capire quale mount copre quel percorso, e poi dove sta quel mount
sull'host.

**1. Tutti i mount di un container, percorso host → percorso container**

```bash
sudo docker inspect istanta-correggo-istanta-1 \
  -f '{{range .Mounts}}{{printf "%-7s %-60s -> %s\n" .Type .Source .Destination}}{{end}}'
```

Il risultato ha questa forma:

```
bind    /opt/company-ai/projects/istanta4/istanta-data          -> /data
volume  /var/lib/docker/volumes/istanta-correggo_istanta_external_source/_data -> /app/wwwroot/external_source
volume  /var/lib/docker/volumes/istanta-correggo_istanta_logs/_data            -> /app/logs
```

- `bind` è una cartella dell'host montata così com'è: il percorso a sinistra è
  quello che apri sull'host.
- `volume` è un volume nominato gestito da Docker: i file stanno in
  `/var/lib/docker/volumes/<progetto>_<volume>/_data`, leggibili solo da root.

I mount dichiarati nel compose:

| Servizio | Percorso nel container | Tipo | Sull'host |
| --- | --- | --- | --- |
| istanta | `/data` (`jpg`, `exported_files`, `imported_files`, `estrazioni`, …) | bind | `ISTANTA_DATA_DIR` |
| istanta | `/home/app/.aspnet/DataProtection-Keys` | bind | `ISTANTA_DATA_DIR/dataprotection-keys` |
| istanta | `/app/ai_models` | bind | `ISTANTA_DATA_DIR/ai_models` |
| istanta | `/app/external_lib` (sola lettura) | bind | `ISTANTA_EXTERNAL_LIB_DIR` |
| istanta | `/app/appsettings.<cliente>.json` (sola lettura) | bind | `ISTANTA_CLIENT_CONFIG` |
| istanta | `/app/wwwroot/external_source` | volume | `istanta-correggo_istanta_external_source` |
| istanta | `/app/logs` | volume | `istanta-correggo_istanta_logs` |
| correggo4 | `/data/volantini` | bind | `CORREGGO_DATA_DIR/volantini` |
| postgres | `/var/lib/postgresql/data` | volume | `istanta-correggo_postgres_data` |
| redis | `/data` | volume | `istanta-correggo_redis_data` |

I valori `*_DIR` si leggono in `release.env`. Il prefisso `istanta-correggo_` è
il nome del progetto compose (`COMPOSE_PROJECT_NAME`); se è diverso, il comando
seguente dà i nomi veri.

**2. I volumi e la loro cartella sull'host**

```bash
sudo docker volume ls --filter name=istanta-correggo_
sudo docker volume inspect istanta-correggo_istanta_external_source -f '{{.Mountpoint}}'
sudo ls -la "$(sudo docker volume inspect istanta-correggo_istanta_external_source -f '{{.Mountpoint}}')"

# quanto occupa ciascun volume
sudo docker system df -v | sed -n '/VOLUME NAME/,/^$/p'
```

**3. Da un percorso configurato nell'app alla cartella sull'host**

Prendi il percorso dalla configurazione (`istanta.env`, `printenv` nel container,
o l'appsettings del cliente). Se è relativo, come
`wwwroot/external_source/<Cliente>/`, risolvilo rispetto a `/app` (la WORKDIR).
Poi cerca nella tabella del punto 1 il mount con la `Destination` più lunga che
ne sia un prefisso:

```bash
# quali percorsi usa Istanta
sudo docker exec istanta-correggo-istanta-1 printenv | grep -iE 'path|dir|folder'

# esempio: external_paths__pathSource=wwwroot/external_source/Conad/
#   -> /app/wwwroot/external_source/Conad
#   => volume istanta-correggo_istanta_external_source, sottocartella Conad
# esempio: un percorso /data/exported_files
#   => $ISTANTA_DATA_DIR/exported_files sull'host
```

Se nessun mount copre il percorso, l'app sta scrivendo nel filesystem del
container: i file si vedono con `docker exec` o `docker diff`, e **si perdono**
alla prossima ricreazione del container. Succede con un percorso relativo
lasciato fuori da `/data` (vedi la sezione su `istanta.env`).

Per sfogliare un volume senza passare da root sull'host, si monta in un
container usa e getta, in sola lettura:

```bash
sudo docker run --rm -it -v istanta-correggo_istanta_external_source:/v:ro alpine sh   # dentro: ls -la /v
```

### Due modi di raggiungerle

| | Istanta | Correggo4 | cosa attraversa |
| --- | --- | --- | --- |
| Topologia vera | `https://<host>:8443` | `https://<host>:8444` | nginx, TLS, `X-Forwarded-Proto` |
| Prova in chiaro | `http://<host>:18080` | `http://<host>:18081` | direttamente l'applicazione |

Le seconde non sono una modalità ridotta: sono le applicazioni intere, servite
in HTTP. Funzionano perché nessuna delle due emette HSTS o una CSP con
`upgrade-insecure-requests`, e `UseHttpsRedirection` di Istanta resta inerte
quando nel container non esiste una porta https — verificato, il middleware
logga «Failed to determine the https port for redirect» e lascia passare la
richiesta.

Di default sono legate a `127.0.0.1`, quindi raggiungibili solo dalla macchina
stessa. Per provarle da un altro computer si imposta in `release.env`:

```properties
APP_BIND_ADDRESS=0.0.0.0
```

PostgreSQL non segue quella variabile: resta su `127.0.0.1` in ogni caso.

Quello che la prova in chiaro **non** esercita è il percorso del proxy: TLS,
instradamento e header inoltrati. Per Istanta non cambia molto, perché il suo
WebSocket viaggia sulla stessa porta dell'HTTP; è comunque il passaggio da
rifare prima di considerare buona un'installazione.

Nelle immagini .NET non ci sono `curl`, `wget` né `nc`: per interrogare
un'applicazione dall'interno si usa bash, che c'è.

```bash
docker exec istanta-correggo-istanta-1 bash -c 'exec 3<>/dev/tcp/127.0.0.1/8080 && echo porta aperta'
```

## 6. Trasportare i dati da un'altra macchina

Serve per portare su questo target il contenuto di un'altra installazione, per
esempio per riprodurre in locale un caso reale della produzione.

### Salvare

```bash
cd /opt/company-ai/projects/istanta-correggo
sudo ./dump-databases.sh                     # in ./backup/<data>-<ora>/
sudo ./dump-databases.sh /mnt/nas/istanta    # altrove
```

Esporta `istanta` e `correggo4` in formato custom (`istanta.dump`,
`correggo4.dump`), con `SHA256SUMS` e `MANIFEST`. Non tocca niente: le
applicazioni possono restare in funzione. **Non** salva i file: volantini di
Correggo4, `external_source` e dati di Istanta stanno nei volumi e nelle cartelle
dell'host.

### Ripristinare

Con `docker/restore-databases.sh`, lo stesso che ripristina Fidelity e Olimpo:

```bash
sudo ./restore-databases.sh /percorso/dei/dump \
    --istanta-correggo /opt/company-ai/projects/istanta-correggo \
    --fidelity-olimpo  /opt/company-ai/projects/istanta4      # se ci sono anche quei dump
```

Verifica impronte e leggibilità dei dump, chiede di scrivere `RIPRISTINA`, salva
prima i database che sta per sostituire (`prima-del-ripristino-<data>-<ora>`,
accanto ai dump), ferma `istanta` e `correggo4`, ricrea ogni database con il suo
proprietario, ripristina `correggo4` connesso come `correggo4` (non da
superutente, altrimenti le tabelle non sarebbero sue), svuota Redis e riavvia.
`--help` elenca le opzioni; `--pg-istanta-correggo <container>` sostituisce la
cartella del bundle quando database e ruoli sono quelli predefiniti.

Dopo il ripristino gli `external_source` di Istanta restano quelli del target: si
riallineano da Settings, sono file portabili.

Il comportamento dello script è coperto da `docker/tests/test-restore-databases.sh`,
che lavora solo su container usa e getta.
