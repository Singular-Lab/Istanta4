-- schema-dopo: fa55e11528355fc4e0e1504e6bf3c4547b40b684a3e13b83b933d731350064f6
-- Le note sulla linea del tempo (spec note-linea-del-tempo, contratto in lib/note/note.ts): le note
-- che gli operatori scrivono su un giorno o su una promozione nelle pagine Calendario promo e
-- Pianificazione promo, condivise dalla GDO.
--
-- - id_gdo: la GDO della nota; eliminata la GDO se ne vanno anche le sue note.
-- - esattamente uno fra giorno (nota su un giorno) e id_promo (nota su una promozione): vincolo
--   note_linea_del_tempo_giorno_o_promo. Eliminata la promozione se ne vanno anche le sue note.
-- - testo: da 1 a 2000 caratteri (il server lo salva senza spazi ai lati).
-- - id_utente: l'autore; eliminato l'utente la nota resta, senza autore.
-- - modificata_il: l'ultima modifica del testo, null se non e' mai stata modificata.
-- Indici: le note dei giorni di una GDO in un periodo, le note di una promozione.
--
-- Rieseguibile: tabella, vincoli CHECK e indici si creano solo se mancano. I vincoli stanno a parte
-- perche' su un database adottato senza storico la tabella la crea prima l'allineamento di Sequelize,
-- che i CHECK non li conosce. La tabella e' nuova, non contiene dati.
CREATE TABLE IF NOT EXISTS public.note_linea_del_tempo (
  id_nota UUID NOT NULL DEFAULT uuid_generate_v4() PRIMARY KEY,
  id_gdo UUID NOT NULL REFERENCES public.gdo (id_gdo) ON DELETE CASCADE,
  id_promo VARCHAR(255) REFERENCES public.promo (id_promo) ON DELETE CASCADE,
  giorno DATE,
  testo TEXT NOT NULL,
  id_utente UUID REFERENCES public.utenti (id_utenti) ON DELETE SET NULL,
  creata_il TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  modificata_il TIMESTAMP WITH TIME ZONE
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.note_linea_del_tempo'::regclass AND conname = 'note_linea_del_tempo_giorno_o_promo'
  ) THEN
    ALTER TABLE public.note_linea_del_tempo
      ADD CONSTRAINT note_linea_del_tempo_giorno_o_promo CHECK ((giorno IS NULL) <> (id_promo IS NULL));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.note_linea_del_tempo'::regclass AND conname = 'note_linea_del_tempo_testo_lunghezza'
  ) THEN
    ALTER TABLE public.note_linea_del_tempo
      ADD CONSTRAINT note_linea_del_tempo_testo_lunghezza CHECK (char_length(testo) BETWEEN 1 AND 2000);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS note_linea_del_tempo_id_gdo_giorno
  ON public.note_linea_del_tempo (id_gdo, giorno);

CREATE INDEX IF NOT EXISTS note_linea_del_tempo_id_promo
  ON public.note_linea_del_tempo (id_promo);
