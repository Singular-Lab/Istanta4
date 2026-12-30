-- schema-dopo: 31c5b998a7c4c01e36b418dcf6baae6df8e76cc04469fcc890be904d86a4ff70
-- Il sito web delle offerte: cinque tabelle nuove. Nessuna tabella esistente cambia, e senza righe in
-- sito_web_gdo pubblicazione, kit e vecchio WebPliant restano come prima.
--
-- - sito_web_gdo: una riga per GDO, con referente, data di avvio (null: sito non configurato),
--   indirizzo pubblico, dati legali, stile e composizione della pagina (bozza e pubblicata). versione
--   sale a ogni salvataggio. Eliminata la GDO se ne va anche la riga.
-- - indirizzi_web: gli indirizzi stabili /offerte/<insegna>/<area>, quelli dei QR. percorso e' unico
--   per GDO; per una combinazione insegna e area un solo indirizzo principale (indice unico parziale),
--   gli altri rimandano a quello. "immagini" e "privacy" sono pagine del sito, non insegne.
-- - volantini_web: le scelte su un volantino (ritirato, nome sul sito, in evidenza), una riga per kit.
-- - edizioni_web: la copia congelata di un volantino che il sito mostra, una versione nuova a ogni
--   aggiornamento. Kit, promozione, canale e area senza chiave esterna: eliminato il kit resta lo
--   storico di cio' che era online. Se ne va solo con la GDO.
-- - ritocchi_web: in evidenza, nascondi e nota per prodotto, uno per kit, chiave e tipo.
-- volantini_web e ritocchi_web se ne vanno con il kit (CASCADE): eliminare un kit resta possibile come
-- prima. Eliminato un utente le sue righe restano, senza autore.
--
-- Rieseguibile: tabelle, vincoli CHECK e indici si creano solo se mancano. I vincoli stanno a parte
-- perche' su un database adottato senza storico le tabelle le crea prima l'allineamento di Sequelize,
-- che i CHECK non li conosce. Le tabelle sono nuove, non contengono dati.
CREATE TABLE IF NOT EXISTS public.sito_web_gdo (
  id_gdo UUID NOT NULL PRIMARY KEY REFERENCES public.gdo (id_gdo) ON DELETE CASCADE,
  referente TEXT,
  data_avvio DATE,
  url_pubblico TEXT,
  stile JSONB,
  legale JSONB,
  composizione_bozza JSONB,
  composizione JSONB,
  versione INTEGER NOT NULL DEFAULT 1,
  aggiornato_il TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  aggiornato_da UUID REFERENCES public.utenti (id_utenti) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.indirizzi_web (
  id UUID NOT NULL DEFAULT uuid_generate_v4() PRIMARY KEY,
  id_gdo UUID NOT NULL REFERENCES public.gdo (id_gdo) ON DELETE CASCADE,
  id_canale UUID NOT NULL,
  id_area UUID NOT NULL,
  percorso TEXT NOT NULL,
  principale BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS public.volantini_web (
  id_runtime_kit UUID NOT NULL PRIMARY KEY REFERENCES public.runtime_kit (id) ON DELETE CASCADE,
  ritirato_il TIMESTAMP WITH TIME ZONE,
  ritirato_da UUID REFERENCES public.utenti (id_utenti) ON DELETE SET NULL,
  motivo_ritiro TEXT,
  nome_sito TEXT,
  in_evidenza BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS public.edizioni_web (
  id UUID NOT NULL DEFAULT uuid_generate_v4() PRIMARY KEY,
  id_runtime_kit UUID NOT NULL,
  versione INTEGER NOT NULL,
  id_gdo UUID NOT NULL REFERENCES public.gdo (id_gdo) ON DELETE CASCADE,
  id_promo VARCHAR(255) NOT NULL,
  id_canale UUID NOT NULL,
  id_area UUID NOT NULL,
  origine TEXT NOT NULL,
  contenuto JSONB NOT NULL,
  privato JSONB NOT NULL,
  impronta TEXT NOT NULL,
  creata_il TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  creata_da UUID REFERENCES public.utenti (id_utenti) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.ritocchi_web (
  id_runtime_kit UUID NOT NULL REFERENCES public.runtime_kit (id) ON DELETE CASCADE,
  chiave_prodotto TEXT NOT NULL,
  tipo TEXT NOT NULL,
  valore TEXT,
  creato_il TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  creato_da UUID REFERENCES public.utenti (id_utenti) ON DELETE SET NULL,
  PRIMARY KEY (id_runtime_kit, chiave_prodotto, tipo)
);

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      ('sito_web_gdo', 'sito_web_gdo_url_pubblico', 'url_pubblico ~ ''^https://[^/?#@[:space:]]+$'''),
      ('indirizzi_web', 'indirizzi_web_percorso', 'percorso ~ ''^[a-z0-9-]+/[a-z0-9-]+$'' AND percorso !~ ''^(immagini|privacy)/'''),
      ('edizioni_web', 'edizioni_web_versione', 'versione >= 1'),
      ('edizioni_web', 'edizioni_web_origine', 'origine IN (''pubblicazione'', ''aggiornamento'')'),
      ('ritocchi_web', 'ritocchi_web_tipo', 'tipo IN (''evidenza'', ''nascondi'', ''nota'')'),
      ('ritocchi_web', 'ritocchi_web_nota', 'tipo <> ''nota'' OR (valore IS NOT NULL AND valore <> '''')')
    ) AS v(tabella, vincolo, condizione)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = to_regclass(format('public.%I', r.tabella)) AND conname = r.vincolo
    ) THEN
      EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (%s)', r.tabella, r.vincolo, r.condizione);
    END IF;
  END LOOP;
END $$;

-- Le chiavi esterne verso canali e aree stanno a parte: sulle installazioni vecchie quelle tabelle possono
-- non avere la chiave primaria (vedi 0011 e 0014), e una REFERENCES fermerebbe l'avvio. Li' un avviso.
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      ('indirizzi_web_id_canale_fkey', 'id_canale', 'canali', 'id_canali'),
      ('indirizzi_web_id_area_fkey', 'id_area', 'aree', 'id_aree')
    ) AS v(nome, colonna, tabella, puntata)
  LOOP
    IF EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = 'public.indirizzi_web'::regclass AND conname = r.nome
    ) THEN
      CONTINUE;
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM pg_constraint k
      JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[1]
      WHERE k.conrelid = to_regclass(format('public.%I', r.tabella))
        AND k.contype IN ('p', 'u') AND array_length(k.conkey, 1) = 1 AND a.attname = r.puntata
    ) THEN
      RAISE NOTICE 'indirizzi_web.%: %.% non e'' chiave primaria ne'' univoca, chiave esterna non creata',
        r.colonna, r.tabella, r.puntata;
      CONTINUE;
    END IF;

    EXECUTE format(
      'ALTER TABLE public.indirizzi_web ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES public.%I (%I) ON DELETE CASCADE',
      r.nome, r.colonna, r.tabella, r.puntata);
  END LOOP;
END $$;

-- Gli stessi indici dei modelli (server/core/models)
CREATE UNIQUE INDEX IF NOT EXISTS indirizzi_web_id_gdo_percorso
  ON public.indirizzi_web (id_gdo, percorso);

CREATE UNIQUE INDEX IF NOT EXISTS indirizzi_web_principale
  ON public.indirizzi_web (id_gdo, id_canale, id_area) WHERE principale;

CREATE UNIQUE INDEX IF NOT EXISTS edizioni_web_id_runtime_kit_versione
  ON public.edizioni_web (id_runtime_kit, versione);

CREATE INDEX IF NOT EXISTS edizioni_web_id_gdo_id_canale_id_area
  ON public.edizioni_web (id_gdo, id_canale, id_area);
