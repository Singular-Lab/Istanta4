-- schema-dopo: fbbc212eb8dca4c5d2dd23ce1bb38c21f417e812d58d14cab98ac71eeedac766
-- Il codice della GDO, distinto dal nome (spec impostazioni-gdo, "Nome della GDO distinto dal codice").
-- Prima il nome faceva anche da codice: Fidelity riconosceva la GDO del cliente da lower(nome_gdo) =
-- CLIENT_ID, e per questo il nome non si poteva cambiare. Ora la riconosce dal codice, che per la GDO
-- del cliente resta CLIENT_ID (lo stesso valore che sceglie la libreria agenzia), e il nome si cambia
-- dalle Impostazioni GDO.
--
-- Le GDO che esistono gia' prendono come codice il nome di adesso, in minuscolo e senza spazi ai lati:
-- la GDO creata dall'avvio con CLIENT_ID "conadcno" ha codice "conadcno" e continua a essere quella del
-- cliente. Niente indice unico: con due GDO dallo stesso nome la migrazione fallirebbe e Fidelity non
-- partirebbe; a parita' di codice vale la GDO piu' vecchia.
--
-- Rieseguibile: la colonna si aggiunge solo se manca e si riempie solo dove e' vuota.
ALTER TABLE public.gdo
  ADD COLUMN IF NOT EXISTS codice_gdo VARCHAR(255);

UPDATE public.gdo
   SET codice_gdo = lower(btrim(nome_gdo))
 WHERE codice_gdo IS NULL;
