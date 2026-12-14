import type { PeriodoCalendario } from '../consultazione/calendarioPromo';
import { aggiungiGiorni, giornoDellaSettimana } from './lineaDelTempo';

/*
 * Le ricorrenze che contano per pianificare le promozioni (spec calendario-volantini, "Ricorrenze
 * commerciali sulla linea del tempo"): feste nazionali e date commerciali, uguali in tutta Italia.
 * Saldi e rientro a scuola cambiano per regione e qui non ci sono.
 */

export interface Ricorrenza {
  giorno: string;
  nome: string;
}

const due = (n: number): string => String(n).padStart(2, '0');
const giorno = (anno: number, mese: number, g: number): string => `${anno}-${due(mese)}-${due(g)}`;

/** La domenica di Pasqua (calendario gregoriano, algoritmo anonimo di Meeus/Jones/Butcher). */
export function pasqua(anno: number): string {
  const a = anno % 19;
  const b = Math.floor(anno / 100);
  const c = anno % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mese = Math.floor((h + l - 7 * m + 114) / 31);
  return giorno(anno, mese, ((h + l - 7 * m + 114) % 31) + 1);
}

/** L'`n`-esimo giorno `giornoSettimana` (1 lunedì ... 7 domenica) del mese. */
const ennesimo = (anno: number, mese: number, giornoSettimana: number, n: number): string => {
  const primo = giorno(anno, mese, 1);
  const scarto = (giornoSettimana - giornoDellaSettimana(primo) + 7) % 7;
  return aggiungiGiorni(primo, scarto + 7 * (n - 1));
};

/** Le ricorrenze di un anno, in ordine di data. */
export function ricorrenzeDellAnno(anno: number): Ricorrenza[] {
  const domenicaDiPasqua = pasqua(anno);
  return [
    { giorno: giorno(anno, 1, 1), nome: 'Capodanno' },
    { giorno: giorno(anno, 1, 6), nome: 'Epifania' },
    { giorno: giorno(anno, 2, 14), nome: 'San Valentino' },
    { giorno: aggiungiGiorni(domenicaDiPasqua, -47), nome: 'Carnevale' },
    { giorno: giorno(anno, 3, 8), nome: 'Festa della donna' },
    { giorno: giorno(anno, 3, 19), nome: 'Festa del papà' },
    { giorno: domenicaDiPasqua, nome: 'Pasqua' },
    { giorno: aggiungiGiorni(domenicaDiPasqua, 1), nome: 'Pasquetta' },
    { giorno: giorno(anno, 4, 25), nome: 'Festa della Liberazione' },
    { giorno: giorno(anno, 5, 1), nome: 'Festa del lavoro' },
    { giorno: ennesimo(anno, 5, 7, 2), nome: 'Festa della mamma' },
    { giorno: giorno(anno, 6, 2), nome: 'Festa della Repubblica' },
    { giorno: giorno(anno, 8, 15), nome: 'Ferragosto' },
    { giorno: giorno(anno, 10, 31), nome: 'Halloween' },
    { giorno: giorno(anno, 11, 1), nome: 'Ognissanti' },
    { giorno: aggiungiGiorni(ennesimo(anno, 11, 4, 4), 1), nome: 'Black Friday' },
    { giorno: giorno(anno, 12, 8), nome: 'Immacolata' },
    { giorno: giorno(anno, 12, 25), nome: 'Natale' },
    { giorno: giorno(anno, 12, 26), nome: 'Santo Stefano' },
    { giorno: giorno(anno, 12, 31), nome: 'San Silvestro' },
  ].sort((a, b) => a.giorno.localeCompare(b.giorno));
}

/** Le ricorrenze dei giorni del periodo, in ordine di data. */
export function ricorrenzeDelPeriodo(periodo: PeriodoCalendario): Ricorrenza[] {
  const ricorrenze: Ricorrenza[] = [];
  for (let anno = Number(periodo.dal.slice(0, 4)); anno <= Number(periodo.al.slice(0, 4)); anno += 1) {
    ricorrenze.push(...ricorrenzeDellAnno(anno).filter(r => r.giorno >= periodo.dal && r.giorno <= periodo.al));
  }
  return ricorrenze;
}
