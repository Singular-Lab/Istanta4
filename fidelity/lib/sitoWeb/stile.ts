import type { StileConLogo } from './tipi';

/** Uno stile salvato prima di fascia, accento, motto e firma: chi manca prende il valore di partenza della GDO. */
export const stileCompleto = (salvato: Partial<StileConLogo> | null | undefined, partenza: Omit<StileConLogo, 'logo' | 'firma'>): StileConLogo => ({
  ...partenza,
  // Un accento mai scelto segue il marchio della GDO, non quello di partenza
  ...(salvato?.marchio && { accento: salvato.marchio }),
  logo: null,
  firma: null,
  ...salvato,
});
