-- schema-dopo: f420d9db7e039094dee9a7846a05a20266501fc12368aa732f2bfa5c0543c8b8
-- kit_maschera (TASK-2a519749, contratto kit maschera): il kit di un design su un canale o un'area
-- proxy (la "maschera", lib/areeCanali/maschera.ts). Non e' un runtime e non riceve materiale: e' il
-- puntatore che Istanta conosce come lavorazione, e che smista il materiale sui figli.
--
-- - kit_maschera: uno per promo e design (unique id_promo, id_design), con canale, area, raccoglitore
--   e formato del design, i membri scelti all'avvio (canali_scelti, aree_scelte, ordine di FP), il
--   pilota (id_pilota: il runtime figlio su cui Istanta lavora), il titolo e i tipi di export del kit.
--   Il pilota non si cancella finche' il kit c'e' (ON DELETE RESTRICT). L'unique serve anche alla
--   riserva delle combinazioni dei figli, che chiede per prima cosa se la promo ha kit maschera.
-- - kit_maschera_figli: i runtime reali del kit, uno per combinazione canale x area scelta. Un runtime
--   e' figlio di un solo kit (unique id_runtime) e non si cancella finche' e' figlio (RESTRICT);
--   eliminato il kit se ne vanno i legami (CASCADE).
--
-- Solo tabelle nuove: runtime_kit non cambia, e senza kit maschera nessuna riga le tocca.
-- Rieseguibile: tabelle e vincoli si creano solo se mancano. Le tabelle sono nuove, non contengono dati.
CREATE TABLE IF NOT EXISTS public.kit_maschera (
  id UUID NOT NULL PRIMARY KEY,
  id_promo VARCHAR(255) NOT NULL,
  id_design UUID NOT NULL,
  id_canale UUID NOT NULL,
  id_area UUID NOT NULL,
  id_raccoglitore UUID NOT NULL,
  id_formato UUID NOT NULL,
  canali_scelti UUID[] NOT NULL,
  aree_scelte UUID[] NOT NULL,
  id_pilota UUID NOT NULL,
  titolo TEXT,
  tipi_di_export_in_kit JSONB,
  createdat TIMESTAMP WITH TIME ZONE NOT NULL,
  updatedat TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE TABLE IF NOT EXISTS public.kit_maschera_figli (
  id_kit_maschera UUID NOT NULL,
  id_runtime UUID NOT NULL,
  PRIMARY KEY (id_kit_maschera, id_runtime)
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.kit_maschera'::regclass AND conname = 'kit_maschera_id_pilota_fkey'
  ) THEN
    ALTER TABLE public.kit_maschera
      ADD CONSTRAINT kit_maschera_id_pilota_fkey FOREIGN KEY (id_pilota)
      REFERENCES public.runtime_kit (id) ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.kit_maschera_figli'::regclass AND conname = 'kit_maschera_figli_id_kit_maschera_fkey'
  ) THEN
    ALTER TABLE public.kit_maschera_figli
      ADD CONSTRAINT kit_maschera_figli_id_kit_maschera_fkey FOREIGN KEY (id_kit_maschera)
      REFERENCES public.kit_maschera (id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.kit_maschera_figli'::regclass AND conname = 'kit_maschera_figli_id_runtime_fkey'
  ) THEN
    ALTER TABLE public.kit_maschera_figli
      ADD CONSTRAINT kit_maschera_figli_id_runtime_fkey FOREIGN KEY (id_runtime)
      REFERENCES public.runtime_kit (id) ON DELETE RESTRICT;
  END IF;
END $$;

-- Unicita' come indici, gli stessi dei modelli (server/core/models/kit_maschera.ts)
CREATE UNIQUE INDEX IF NOT EXISTS kit_maschera_id_promo_id_design
  ON public.kit_maschera (id_promo, id_design);

CREATE UNIQUE INDEX IF NOT EXISTS kit_maschera_figli_id_runtime
  ON public.kit_maschera_figli (id_runtime);
