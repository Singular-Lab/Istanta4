-- schema-dopo: dc9cce0ef30a679b8235b5aed2045dbc61857a99ed19ec51f5b3c45ecb4d0e58
-- Il sito che si riveste a ogni volantino: quattro tabelle nuove e un nome riservato in piu' negli
-- indirizzi. Nessuna colonna esistente cambia, e senza un sito configurato restano vuote.
--
-- - vesti_web: titolo, colori e capitoli letti dal PDF di un volantino, una riga per kit e PDF. Solo cio'
--   che ha letto la macchina. Se ne va con il kit (CASCADE): eliminarlo resta possibile come prima.
-- - immagini_veste: titoli, testate e scene ricavati dal PDF, una volta sola per GDO e contenuto.
-- - grafiche_web: la memoria delle grafiche riconosciute dalle loro sagome, con il testo confermato.
-- - regie_web: le scelte della GDO, bozza e pubblicata, per promozione, insegna e formato. Senza chiave
--   esterna verso promozione, canale e formato: eliminarli resta possibile come prima.
-- - indirizzi_web: "negozio" si aggiunge ai percorsi che un'insegna non puo' avere. Un indirizzo che lo
--   usasse gia' prende "insegna-negozio", come farebbe percorsoDaNomi.
--
-- Rieseguibile: tabelle, vincoli e indici si creano solo se mancano. I vincoli stanno a parte perche' su
-- un database adottato senza storico le tabelle le crea prima l'allineamento di Sequelize, che i CHECK non
-- li conosce.
CREATE TABLE IF NOT EXISTS public.vesti_web (
  id_runtime_kit UUID NOT NULL REFERENCES public.runtime_kit (id) ON DELETE CASCADE,
  impronta_pdf TEXT NOT NULL,
  id_gdo UUID NOT NULL REFERENCES public.gdo (id_gdo) ON DELETE CASCADE,
  stato TEXT NOT NULL DEFAULT 'da-leggere',
  lettura JSONB,
  copertina JSONB,
  immagini JSONB NOT NULL DEFAULT '[]',
  versione_lettore INTEGER NOT NULL DEFAULT 0,
  tentativi INTEGER NOT NULL DEFAULT 0,
  presa_il TIMESTAMP WITH TIME ZONE,
  riprova_dal TIMESTAMP WITH TIME ZONE,
  motivo TEXT,
  letta_il TIMESTAMP WITH TIME ZONE,
  PRIMARY KEY (id_runtime_kit, impronta_pdf)
);

CREATE TABLE IF NOT EXISTS public.immagini_veste (
  id_gdo UUID NOT NULL REFERENCES public.gdo (id_gdo) ON DELETE CASCADE,
  impronta TEXT NOT NULL,
  contenuto BYTEA NOT NULL,
  larghezza INTEGER NOT NULL,
  altezza INTEGER NOT NULL,
  creata_il TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  PRIMARY KEY (id_gdo, impronta)
);

CREATE TABLE IF NOT EXISTS public.grafiche_web (
  id UUID NOT NULL DEFAULT uuid_generate_v4() PRIMARY KEY,
  id_gdo UUID NOT NULL REFERENCES public.gdo (id_gdo) ON DELETE CASCADE,
  ruolo TEXT NOT NULL,
  segni JSONB NOT NULL,
  testo TEXT,
  impronta_immagine TEXT,
  creata_il TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  confermata_il TIMESTAMP WITH TIME ZONE,
  confermata_da UUID REFERENCES public.utenti (id_utenti) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.regie_web (
  id_gdo UUID NOT NULL REFERENCES public.gdo (id_gdo) ON DELETE CASCADE,
  id_promo VARCHAR(255) NOT NULL,
  id_canale UUID NOT NULL,
  id_formato UUID NOT NULL,
  bozza JSONB,
  pubblicata JSONB,
  versione INTEGER NOT NULL DEFAULT 1,
  aggiornato_il TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  aggiornato_da UUID REFERENCES public.utenti (id_utenti) ON DELETE SET NULL,
  PRIMARY KEY (id_gdo, id_promo, id_canale, id_formato)
);

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      ('vesti_web', 'vesti_web_stato', 'stato IN (''da-leggere'', ''in-lettura'', ''certa'', ''da-confermare'', ''non-letta'')'),
      ('vesti_web', 'vesti_web_lettura', 'stato NOT IN (''certa'', ''da-confermare'') OR lettura IS NOT NULL'),
      ('immagini_veste', 'immagini_veste_impronta', 'impronta ~ ''^[0-9a-f]{16}$'''),
      ('grafiche_web', 'grafiche_web_ruolo', 'ruolo IN (''titolo'', ''servizio'', ''testata'')'),
      ('grafiche_web', 'grafiche_web_testo', 'ruolo <> ''titolo'' OR confermata_il IS NULL OR (testo IS NOT NULL AND testo <> '''')')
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

-- Il percorso libero si cerca, per non fermarsi su un "insegna-negozio/..." gia' preso
DO $$
DECLARE
  r RECORD;
  nuovo TEXT;
  n INTEGER;
BEGIN
  FOR r IN SELECT id, id_gdo, split_part(percorso, '/', 2) AS area FROM public.indirizzi_web WHERE percorso LIKE 'negozio/%' LOOP
    n := 1;
    LOOP
      nuovo := 'insegna-negozio/' || r.area || CASE WHEN n = 1 THEN '' ELSE '-' || n END;
      EXIT WHEN NOT EXISTS (SELECT 1 FROM public.indirizzi_web i WHERE i.id_gdo = r.id_gdo AND i.percorso = nuovo);
      n := n + 1;
    END LOOP;
    UPDATE public.indirizzi_web SET percorso = nuovo WHERE id = r.id;
  END LOOP;
END $$;

ALTER TABLE public.indirizzi_web DROP CONSTRAINT IF EXISTS indirizzi_web_percorso;
ALTER TABLE public.indirizzi_web ADD CONSTRAINT indirizzi_web_percorso
  CHECK (percorso ~ '^[a-z0-9-]+/[a-z0-9-]+$' AND percorso !~ '^(immagini|privacy|negozio)/');

-- Lo stesso indice del modello (server/core/models)
CREATE INDEX IF NOT EXISTS grafiche_web_id_gdo_ruolo
  ON public.grafiche_web (id_gdo, ruolo);
