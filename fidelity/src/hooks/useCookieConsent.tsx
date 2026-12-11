import { useState, useEffect, useCallback } from 'react';

export interface CookiePreferences {
  necessary: boolean;
  analytics: boolean;
  marketing: boolean;
  preferences: boolean;
}

export interface CookieConsentHook {
  preferences: CookiePreferences | null;
  hasConsent: boolean;
  updatePreferences: (newPreferences: CookiePreferences) => void;
  clearConsent: () => void;
  getConsentDate: () => Date | null;
}

/**
 * Evento della pagina a ogni cambio del consenso: allinea, nella stessa scheda, le altre istanze del
 * hook (banner, statistiche delle visite). Fra schede diverse lo fa l'evento storage.
 */
export const EVENTO_CONSENSO_COOKIE = 'cookie-consent:cambiato';

/** Evento che riapre il banner delle preferenze dei cookie anche dopo la scelta (spec consenso-statistiche-webpliant). */
export const EVENTO_APRI_PREFERENZE_COOKIE = 'cookie-consent:apri';

/** Le preferenze salvate dal visitatore, o null se non ha ancora scelto. */
export function preferenzeCookieSalvate(): CookiePreferences | null {
  try {
    const salvate = localStorage.getItem('cookie-consent');
    return salvate ? JSON.parse(salvate) as CookiePreferences : null;
  } catch {
    return null;
  }
}

const avvisaCambioConsenso = () => window.dispatchEvent(new Event(EVENTO_CONSENSO_COOKIE));

const DEFAULT_PREFERENCES: CookiePreferences = {
  necessary: true,
  analytics: false,
  marketing: false,
  preferences: false,
};

/**
 * Hook per gestire le preferenze dei cookie
 * Fornisce funzioni per leggere, aggiornare e gestire il consenso ai cookie
 */
export const useCookieConsent = (): CookieConsentHook => {
  const [preferences, setPreferences] = useState<CookiePreferences | null>(null);
  const [hasConsent, setHasConsent] = useState<boolean>(false);

  // Carica le preferenze salvate al mount
  useEffect(() => {
    const loadSavedPreferences = () => {
      const salvate = preferenzeCookieSalvate();
      setPreferences(salvate);
      setHasConsent(salvate !== null);
    };

    loadSavedPreferences();

    // Listener per cambiamenti nel localStorage (per sincronizzazione tra tab)
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'cookie-consent') {
        loadSavedPreferences();
      }
    };

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener(EVENTO_CONSENSO_COOKIE, loadSavedPreferences);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener(EVENTO_CONSENSO_COOKIE, loadSavedPreferences);
    };
  }, []);

  // Aggiorna le preferenze
  const updatePreferences = useCallback((newPreferences: CookiePreferences) => {
    try {
      // Salva nel localStorage
      localStorage.setItem('cookie-consent', JSON.stringify(newPreferences));
      localStorage.setItem('cookie-consent-date', new Date().toISOString());
      
      // Aggiorna lo stato
      setPreferences(newPreferences);
      setHasConsent(true);
      // Le statistiche delle visite (useStatisticheVisite) partono o si fermano subito, senza ricaricare
      avvisaCambioConsenso();
    } catch (error) {
      console.error('Error updating cookie preferences:', error);
    }
  }, []);

  // Cancella il consenso
  const clearConsent = useCallback(() => {
    try {
      localStorage.removeItem('cookie-consent');
      localStorage.removeItem('cookie-consent-date');
      setPreferences(null);
      setHasConsent(false);
      avvisaCambioConsenso();
    } catch (error) {
      console.error('Error clearing cookie consent:', error);
    }
  }, []);

  // Ottieni la data del consenso
  const getConsentDate = useCallback((): Date | null => {
    try {
      const dateString = localStorage.getItem('cookie-consent-date');
      return dateString ? new Date(dateString) : null;
    } catch (error) {
      console.error('Error getting consent date:', error);
      return null;
    }
  }, []);

  return {
    preferences,
    hasConsent,
    updatePreferences,
    clearConsent,
    getConsentDate,
  };
};

export default useCookieConsent; 