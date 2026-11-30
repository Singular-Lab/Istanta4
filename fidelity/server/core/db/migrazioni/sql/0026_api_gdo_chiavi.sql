-- schema-dopo: 0ae188d83223e1aacfeec86d8afb1de7c5cf011c48263da62cb46c2b0c8721b1
-- Le chiavi API della GDO (spec fidelity/api-per-gdo): solo l'impronta sha256, mai la chiave in chiaro.
-- Una chiave apre i dati del catalogo (/api/q/<dato>) della sua GDO. Di una chiamata non si salva niente.
--
-- Rieseguibile: la tabella e l'indice si creano solo se mancano. La tabella e' nuova, non contiene dati.
-- Le chiavi API per ruolo (ruolo_utente_gdo) restano com'erano e continuano a funzionare.
CREATE TABLE IF NOT EXISTS public.api_gdo_chiavi (
  id_chiave UUID NOT NULL DEFAULT uuid_generate_v4() PRIMARY KEY,
  id_gdo UUID NOT NULL REFERENCES public.gdo (id_gdo) ON DELETE CASCADE,
  etichetta VARCHAR(120) NOT NULL,
  impronta VARCHAR(64) NOT NULL,
  prefisso VARCHAR(12) NOT NULL,
  creata_il TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  revocata_il TIMESTAMP WITH TIME ZONE,
  ultimo_uso TIMESTAMP WITH TIME ZONE
);

CREATE UNIQUE INDEX IF NOT EXISTS api_gdo_chiavi_impronta
  ON public.api_gdo_chiavi (impronta);
