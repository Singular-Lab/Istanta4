import { useEffect } from 'react';
import { EVENTO_CONSENSO_COOKIE, preferenzeCookieSalvate } from './useCookieConsent';

/** Proprietà Google Analytics 4 del WebPliant pubblico. */
export const ID_GOOGLE_ANALYTICS = 'G-BEQBR17LCC';

/** Con questa proprietà a true gtag non invia più nulla (opt-out ufficiale di Google Analytics). */
export const CHIAVE_DISATTIVA_ANALYTICS = `ga-disable-${ID_GOOGLE_ANALYTICS}`;

const consensoAnalitico = () => preferenzeCookieSalvate()?.analytics === true;

/**
 * Statistiche delle visite del WebPliant (spec consenso-statistiche-webpliant, "Statistiche delle
 * visite solo con il consenso"): Google Analytics si carica solo dopo che il visitatore ha accettato
 * i cookie analitici, parte senza ricaricare la pagina quando li accetta e smette di inviare dati
 * quando revoca il consenso. Fuori dalla produzione non parte mai.
 */
export function useStatisticheVisite(
  idArea: string | null | undefined,
  idCanale: string | null | undefined,
  attive: boolean = import.meta.env.VITE_USER_NODE_ENV === 'production',
): void {
  useEffect(() => {
    if (!attive) return;
    let montato = true;
    const finestra = window as unknown as Record<string, unknown>;

    const aggiorna = () => {
      if (!consensoAnalitico()) {
        // Se GA era già partito in questa pagina, da qui non invia più nulla
        finestra[CHIAVE_DISATTIVA_ANALYTICS] = true;
        return;
      }
      finestra[CHIAVE_DISATTIVA_ANALYTICS] = false;
      void import('react-ga4').then(({ default: analytics }) => {
        // Il consenso può essere cambiato mentre il modulo arrivava
        if (!montato || !consensoAnalitico()) return;
        if (!analytics.isInitialized) analytics.initialize(ID_GOOGLE_ANALYTICS);
        analytics.set({ timestamp: Date.now(), idCanale: idCanale || 'unknown', idArea: idArea || 'unknown' });
      });
    };

    const suStorage = (evento: StorageEvent) => {
      if (evento.key === 'cookie-consent') aggiorna();
    };

    aggiorna();
    window.addEventListener(EVENTO_CONSENSO_COOKIE, aggiorna);
    window.addEventListener('storage', suStorage);
    return () => {
      montato = false;
      window.removeEventListener(EVENTO_CONSENSO_COOKIE, aggiorna);
      window.removeEventListener('storage', suStorage);
    };
  }, [idArea, idCanale, attive]);
}
