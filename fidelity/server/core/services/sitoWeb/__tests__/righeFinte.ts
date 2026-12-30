import { LETTURA_REFERENZA_STANDARD } from '../../../agenzia_lib/lettura-referenza';
import type { RigaReferenza } from '../../../utils/referenzaStampata';
import { contestoDallaConfig } from '../../InsightConfrontiService';
import { offerteWeb, type FonteOfferte } from '../offerteWeb';

/** Referenze inventate per i test del sito. */

export const campo = (labelName: string, content: string, paragraphName = '') => ({ labelName, paragraphName, content });

/** Un box di Istanta nella prima pagina, senza prodotto ne' prezzo. */
export const riga = (id: string, dati: Partial<RigaReferenza> = {}): RigaReferenza => ({
  id, compiled_fields: [], data_fields: {}, foto: ['foto-1'], meccanica: 'TP_MM', codice_box: `BOX-${id}`, group_elements: [],
  pag: 1, x: 10, y: 10, w: 50, h: 50, w_page: 200, h_page: 280, ...dati,
});

export const PASTA = '<DES_descr_nome>Pasta di prova</DES_descr_nome><DES_descr_marca><br>Marca Finta</DES_descr_marca><DES_descr_gr><br>500 g</DES_descr_gr>';

/** Un box con prodotto, prezzo e barrato stampati. */
export const boxPasta = (id: string, dati: Partial<RigaReferenza> = {}): RigaReferenza => riga(id, {
  compiled_fields: [campo('descrizione', PASTA), campo('prezzo', '1,50'), campo('campo_offerta', '€ 2,00', 'PREZ_CampoOfferta_barrato')],
  data_fields: { codice_referenza: 'COD-PASTA', ean_referenza: '4006381333931' },
  ...dati,
});

export const fonteFinta = (righe: RigaReferenza[], dati: Partial<FonteOfferte> = {}): FonteOfferte => ({
  righe, storico: false, pagine: 4, periodo: { dal: '2027-01-07', al: '2027-01-20' },
  lettura: LETTURA_REFERENZA_STANDARD, contesto: contestoDallaConfig(null), ...dati,
});

export const leggi = (righe: RigaReferenza[], dati: Partial<FonteOfferte> = {}) => offerteWeb(fonteFinta(righe, dati), 'segreto-di-prova');
