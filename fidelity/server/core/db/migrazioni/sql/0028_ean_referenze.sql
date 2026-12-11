-- schema-dopo: fac660d6e8ee7dd0168bc9177c9d3f387454a5a4e4b9bf313e295cce85e92d50
-- ean_referenze: gli EAN di una referenza come elenco, per trovarla per EAN con un indice (migrazione 0029)
-- invece di scorrere i data_fields di tutte le referenze (spec fidelity/api-per-gdo, "Storia di una
-- referenza per EAN").
--
-- Gli EAN stanno nei campi della referenza pilota (ean_referenza, Referenza.Ean, ean, gli stessi di
-- InsightVolantinoRepository.CAMPI_EAN) e negli elementi del suo gruppo; a volte piu' d'uno nello stesso
-- campo ("8033281161575_8033281162091"). La funzione restituisce ogni numero da 8 a 14 cifre (EAN-8, UPC-A,
-- EAN-13, GTIN-14) che compare in quei testi: un filtro largo ma esatto sul numero, l'EAN preciso del
-- prodotto lo confronta chi legge i box. Immutabile: dipende solo dai due valori, cosi' si puo' indicizzare.
--
-- Rieseguibile: CREATE OR REPLACE con la stessa firma.
CREATE OR REPLACE FUNCTION public.ean_della_referenza(data_fields JSONB, group_elements JSONB)
RETURNS TEXT[]
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT ARRAY(
    SELECT DISTINCT numero
    FROM regexp_split_to_table(
      concat_ws(' ', data_fields ->> 'ean_referenza', data_fields ->> 'Referenza.Ean', data_fields ->> 'ean', group_elements::text),
      '[^0-9]+'
    ) AS numero
    WHERE length(numero) BETWEEN 8 AND 14
  )
$$;
