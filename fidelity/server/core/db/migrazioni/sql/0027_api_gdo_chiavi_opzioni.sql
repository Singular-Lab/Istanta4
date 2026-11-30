-- schema-dopo: fac660d6e8ee7dd0168bc9177c9d3f387454a5a4e4b9bf313e295cce85e92d50
-- Le chiavi API della GDO (spec fidelity/api-per-gdo) hanno i loro limiti: scadenza scelta, dati e indirizzi
-- IP ammessi, richieste al minuto e il tipo "prova" (risponde con dati d'esempio). Le chiamate stanno ora
-- sotto /api/v1/q/<dato>.
--
-- Rieseguibile: ogni colonna si aggiunge solo se manca. Le chiavi che c'erano prima (se ce ne sono) scadono un
-- anno dopo la loro creazione, come valeva prima, e non hanno limiti di dati o di indirizzi.
ALTER TABLE public.api_gdo_chiavi
  ADD COLUMN IF NOT EXISTS scade_il TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS dati_ammessi JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS ip_ammessi JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS limite_minuto INTEGER,
  ADD COLUMN IF NOT EXISTS prova BOOLEAN NOT NULL DEFAULT false;

UPDATE public.api_gdo_chiavi SET scade_il = creata_il + INTERVAL '1 year' WHERE scade_il IS NULL;

ALTER TABLE public.api_gdo_chiavi ALTER COLUMN scade_il SET NOT NULL;
