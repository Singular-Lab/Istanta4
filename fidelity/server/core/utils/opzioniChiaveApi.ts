import net from 'node:net';
import { richiesta } from './apiQuery';
import type { DatoApi } from './catalogoDatiApi';
import { LIMITE_MINUTO_MASSIMO_CHIAVE, SCADENZA_CHIAVE_PREDEFINITA_GIORNI, SCADENZE_CHIAVE_GIORNI } from './limitiApi';

/** Come si crea una chiave (spec fidelity/api-per-gdo): nome, scadenza, dati e IP ammessi, limite e tipo prova. */
export interface OpzioniChiave {
  etichetta: string;
  scadenzaGiorni: number;
  datiAmmessi: string[];
  ipAmmessi: string[];
  limiteMinuto: number | null;
  prova: boolean;
}

const MAX_IP = 20;

/** `catalogo`: i dati dell'installazione, gli unici che una chiave può ammettere. */
export const validaOpzioniChiave = (grezze: unknown, catalogo: readonly DatoApi[]): OpzioniChiave => {
  const o = (grezze && typeof grezze === 'object' && !Array.isArray(grezze) ? grezze : {}) as Record<string, unknown>;
  const etichetta = typeof o.etichetta === 'string' && o.etichetta.trim() ? o.etichetta.trim().slice(0, 120) : 'Chiave';

  const scadenzaGiorni = o.scadenza_giorni === undefined || o.scadenza_giorni === null ? SCADENZA_CHIAVE_PREDEFINITA_GIORNI : Number(o.scadenza_giorni);
  if (!(SCADENZE_CHIAVE_GIORNI as readonly number[]).includes(scadenzaGiorni)) {
    return richiesta(`La scadenza vale ${SCADENZE_CHIAVE_GIORNI.join(', ')} giorni`, 'PARAMETRO_NON_VALIDO', 'scadenza_giorni');
  }

  const dati = o.dati_ammessi === undefined || o.dati_ammessi === null ? [] : o.dati_ammessi;
  if (!Array.isArray(dati) || !dati.every(d => typeof d === 'string')) return richiesta('dati_ammessi deve essere un elenco di dati', 'PARAMETRO_NON_VALIDO', 'dati_ammessi');
  const codici = new Set(catalogo.map(d => d.codice));
  const sconosciuto = (dati as string[]).find(d => !codici.has(d));
  if (sconosciuto) return richiesta(`Il dato ${sconosciuto} non è nel catalogo`, 'PARAMETRO_NON_VALIDO', 'dati_ammessi');

  const ip = o.ip_ammessi === undefined || o.ip_ammessi === null ? [] : o.ip_ammessi;
  if (!Array.isArray(ip) || ip.length > MAX_IP || !ip.every(i => typeof i === 'string' && net.isIP(i.trim()) !== 0)) {
    return richiesta(`ip_ammessi deve essere un elenco di indirizzi IP validi (al massimo ${MAX_IP})`, 'PARAMETRO_NON_VALIDO', 'ip_ammessi');
  }

  let limiteMinuto: number | null = null;
  if (o.limite_minuto !== undefined && o.limite_minuto !== null && o.limite_minuto !== '') {
    limiteMinuto = Number(o.limite_minuto);
    if (!Number.isInteger(limiteMinuto) || limiteMinuto < 1 || limiteMinuto > LIMITE_MINUTO_MASSIMO_CHIAVE) {
      return richiesta(`Il limite va da 1 a ${LIMITE_MINUTO_MASSIMO_CHIAVE} richieste al minuto`, 'PARAMETRO_NON_VALIDO', 'limite_minuto');
    }
  }

  return {
    etichetta,
    scadenzaGiorni,
    datiAmmessi: [...new Set(dati as string[])],
    ipAmmessi: [...new Set((ip as string[]).map(i => i.trim()))],
    limiteMinuto,
    prova: o.prova === true,
  };
};
