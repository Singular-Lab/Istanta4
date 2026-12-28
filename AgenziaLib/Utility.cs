using IstantaLib;
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using AgenziaLib.Tipi;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace AgenziaLib
{

    public static class MathExt
    {
        public static decimal Round(decimal d, MidpointRounding mode)
        {
            return MathExt.Round(d, 0, mode);
        }

        public static decimal Round(decimal d, int decimals, MidpointRounding mode)
        {
            if (mode == MidpointRounding.ToEven)
            {
                return decimal.Round(d, decimals);
            }
            else
            {


                /*
                decimal result = decimal.Round(d, decimals);

                decimal sign = d - (int)d;
                if (sign == (decimal)0.5)
                {
                    result += (decimal)0.01;
                }

                return result;
                */


                decimal factor = Convert.ToDecimal(Math.Pow(10, decimals));
                int sign = Math.Sign(d);
                decimal val = d * factor + 0.5m * sign;

                decimal result = Decimal.Truncate(val) / factor;
                return result;

                //412552


            }

        }


        public static string DecimalRoundToString(decimal val)
        {
            string result = val.ToString();

            if (result.LastIndexOf(".") > 0)
            {
                int _len = result.Substring(result.LastIndexOf(".") + 1).Length;
                int sepInx = result.LastIndexOf(".");
                if (_len <= 1)
                    result += "0";
                else if (_len > 2)
                    result = result.Substring(0, sepInx) + "." + result.Substring(sepInx + 1, 2);

            }
            else if (result.LastIndexOf(",") > 0)
            {
                int _len = result.Substring(result.LastIndexOf(",") + 1).Length;
                int sepInx = result.LastIndexOf(",");

                if (_len <= 1)
                    result += "0";
                else if (_len > 2)
                    result = result.Substring(0, sepInx) + "," + result.Substring(sepInx + 1, 2);
            }
            else
            {
                result += ",00";
            }

            return result;
        }

        public static string DecimalRoundMidpoint(decimal val)
        {
            /*if (val.Equals(32.5555556))
            {
                "ok".ToString();
                
            }*/

            string res = "";
            string num_str = val.ToString();
            if (num_str.IndexOf(".")>0)
                num_str= num_str.Replace(".", ",");

            try
            {
                if (num_str.IndexOf(",") < 0)
                    return num_str + ",00";

                string _int = num_str.Substring(0, num_str.IndexOf(","));
                string decimals = num_str.Substring(num_str.IndexOf(",") + 1);

                if (decimals.Length > 2)
                {
                    if (Byte.Parse(decimals[2].ToString()) > 5)
                    {
                        int incr2 = (Int32.Parse(decimals[1].ToString()) + 1);
                        if (incr2 > 9)
                        {
                            incr2 = 0;
                            int incr1 = Int32.Parse(decimals[0].ToString()) + 1;
                            if (incr1 > 9)
                            {
                                incr1 = 0;
                                _int = (Int32.Parse(_int) + 1).ToString();
                            }

                            res = _int + "," + incr1.ToString() + incr2.ToString();
                        }
                        else
                        {
                            res = _int + "," + decimals[0].ToString() + incr2.ToString();
                        }
                    }
                    else if (Byte.Parse(decimals[2].ToString()) == 5)
                    {
                        /*
                        if (decimals.Length > 3)
                        {
                            if (Byte.Parse(decimals[3].ToString()) > 5)
                            {
                                res = _int + "," + decimals[0].ToString() + (Byte.Parse(decimals[1].ToString()) + 1).ToString();
                            }
                            else
                            {
                                res = _int + "," + decimals[0].ToString() + decimals[1].ToString();
                            }
                        }
                        else
                        {
                            res = _int + "," + decimals[0].ToString() + decimals[1].ToString();
                        }*/
                        res = Decimal.Round(val, 2).ToString();
                        res = res.ToString().Replace(".",",");
                    }
                    else
                    {
                        res = _int + "," + decimals[0].ToString() + decimals[1].ToString();
                    }
                }
                else if (decimals.Length == 1)
                {
                    res = num_str + "0";
                }
                else
                {
                    if (num_str.Length == 1)
                        res = num_str + ",00";
                    else
                        res = num_str;
                }
            }
            catch
            {
                if (num_str.Length == 1)
                    res = num_str + ",00";
                else
                    res = num_str;
            }

            return res;
        }


        public static string DoubleRoundMidpoint(Double val)
        {
            /*if (val.Equals(32.5555556))
            {
                "ok".ToString();
                
            }*/

            string res = "";
            string num_str = val.ToString();
            try
            {
                if (num_str.IndexOf(",") < 0)
                    return num_str + ",00";

                string _int = num_str.Substring(0, num_str.IndexOf(","));
                string doubles = num_str.Substring(num_str.IndexOf(",") + 1);

                if (doubles.Length > 2)
                {
                    if (Byte.Parse(doubles[2].ToString()) > 5)
                    {
                        int incr2 = (Int32.Parse(doubles[1].ToString()) + 1);
                        if (incr2 > 9)
                        {
                            incr2 = 0;
                            int incr1 = Int32.Parse(doubles[0].ToString()) + 1;
                            if (incr1 > 9)
                            {
                                incr1 = 0;
                                _int = (Int32.Parse(_int) + 1).ToString();
                            }

                            res = _int + "," + incr1.ToString() + incr2.ToString();
                        }
                        else
                        {
                            res = _int + "," + doubles[0].ToString() + incr2.ToString();
                        }
                    }
                    else if (Byte.Parse(doubles[2].ToString()) == 5)
                    {
                        /*
                        if (decimals.Length > 3)
                        {
                            if (Byte.Parse(decimals[3].ToString()) > 5)
                            {
                                res = _int + "," + decimals[0].ToString() + (Byte.Parse(decimals[1].ToString()) + 1).ToString();
                            }
                            else
                            {
                                res = _int + "," + decimals[0].ToString() + decimals[1].ToString();
                            }
                        }
                        else
                        {
                            res = _int + "," + decimals[0].ToString() + decimals[1].ToString();
                        }*/
                        res = Math.Round(val, 2).ToString();
                    }
                    else
                    {
                        res = _int + "," + doubles[0].ToString() + doubles[1].ToString();
                    }
                }
                else if (doubles.Length == 1)
                {
                    res = num_str + "0";
                }
                else
                {
                    if (num_str.Length == 1)
                        res = num_str + ",00";
                    else
                        res = num_str;
                }
            }
            catch
            {
                if (num_str.Length == 1)
                    res = num_str + ",00";
                else
                    res = num_str;
            }

            return res;
        }

        public static string DecimalOrIntToString(decimal val)
        {
            string result = val.ToString();

            if (val == (int)val)
            {
                result = ((int)val).ToString();
            }

            return result;
        }

        public static string generateComplexName(Byte length)
        {
            string result = "";

            string[] combinazioni = new string[] { "q", "w", "e", "r", "t", "y", "u", "i", "o", "p", "a", "s", "d", "f", "g", "h", "j", "k", "l", "z", "x", "c", "v", "b", "n", "m", "1", "2", "3", "4", "5", "6", "7", "8", "9" };
            int num_combinazioni = combinazioni.Length;
            Random rnd = new Random();

            for (int i = 0; i < length; i++)
            {
                result += combinazioni[rnd.Next(num_combinazioni)].ToString().ToUpper();
            }

            return result;
        }

    }

    public static class StringExtension
    {
        public static string ToNoSpacing(this string str)
        {
            return str.Replace(Environment.NewLine, "").Replace(" ", "");
        }

        public static int countStringIn(this string str, string tofind)
        {
            int result = 0;

            int current_index = 0;

            while (true)
            {
                int found = str.IndexOf(tofind, current_index);
                if (found >= 0)
                {
                    result++;
                    current_index = found + tofind.Length;
                }
                else
                {
                    break;
                }
            }

            return result;
        }

        public static bool ContainsParole(this string str, string[] parole)
        {
            if (parole.Count() == 0)
                return false;

            foreach (string s in parole)
            {
                if (!str.Contains(s))
                    return false;
            }
            return true;
        }

        public static string UppercaseFirst(this string s)
        {
            // Check for empty string.
            if (string.IsNullOrEmpty(s))
            {
                return string.Empty;
            }
            // Return char and concat substring.
            return char.ToUpper(s[0]) + s.Substring(1);
        }

        public static bool stringIsPartOfABiggerString(this string stringa, string catch_key)
        {
            int inx = stringa.ToLower().IndexOf(catch_key);
            if (inx <= 0)
                return false;
            else if (char.IsLetterOrDigit(stringa[inx - 1]))
            {
                return true;
            }


            return false;
        }

        public static bool laParolaSiTrovaDaSola(string test, string descrizione)
        {
            if (descrizione.IndexOf(test +" ") == 0 || //Inizi così
            descrizione.IndexOf(" "+test+" ") >= 0 || //è in mezzo ad una frase
            (descrizione.IndexOf(" "+test) >= 0 && (descrizione.IndexOf(" " + test) + (" "+test).Length) == descrizione.Length) || //E' alla fine
            descrizione.IndexOf("\n"+test+" ") >= 0 || //E' dopo un'interlinea e a seguire continua la frase
            (descrizione.IndexOf("\n"+test) >= 0 && (descrizione.IndexOf("\n"+test) + ("\n"+test).Length) == descrizione.Length) || //E' dopo un'interlinea e poi finisce
            descrizione.IndexOf(" "+test+"\n") >= 0 || //segue una frase e poi va a capo
            descrizione.IndexOf("\n"+test+"\n") >= 0 // è in mezzo a due linee
            )
            {
                return true;
            }

            return false;
        }
    }

    /// <summary>
    /// TASK-13e871a5: i numeri dei record (prezzi, pesi, sconti) letti allo stesso modo qualunque sia
    /// la cultura del thread: le esportazioni impostano it-IT, le altre chiamate arrivano in en-GB, e
    /// Decimal.TryParse nella cultura corrente leggeva "0.25" come 25 e "2,87" come 287.
    /// E' la stessa lettura di Istanta.Models.NumeroDiRegola, copiata qui e non messa in IstantaLib:
    /// AgenziaLib.dll si distribuisce da sola, e una DLL che chiedesse un metodo nuovo di IstantaLib
    /// a un'immagine di Istanta piu' vecchia fallirebbe a runtime. Un test tiene uguali le due copie.
    /// </summary>
    public static class NumeriSenzaCultura
    {
        /// <summary>
        /// Il numero contenuto nel valore. Un numero vero si usa com'e'; un JValue per il suo
        /// contenuto; un testo con un solo tipo di separatore lo prende come decimale ("0,25" e
        /// "0.25" sono 0,25), con tutti e due l'ultimo e' il decimale e gli altri sono migliaia
        /// ("1.234,5" e "1,234.5" sono 1234,5). Vuoto, null o non numerico: false.
        /// </summary>
        public static bool TryLeggi(object valore, out double numero)
        {
            numero = 0;
            switch (valore)
            {
                case null:
                case bool:
                    return false;
                case JValue jValue:
                    return TryLeggi(jValue.Value, out numero);
                case double d:
                    numero = d;
                    return !double.IsNaN(d);
                case float f:
                    numero = f;
                    return !float.IsNaN(f);
                case decimal m:
                    numero = (double)m;
                    return true;
                case int or long or short or byte or uint or ulong or ushort or sbyte:
                    numero = Convert.ToDouble(valore, CultureInfo.InvariantCulture);
                    return true;
            }

            string testo = TestoNormalizzato(valore);
            return testo != null && double.TryParse(testo, NumberStyles.Float, CultureInfo.InvariantCulture, out numero);
        }

        /// <summary>Come TryLeggi, in decimale: prezzi e pesi senza gli arrotondamenti del double.</summary>
        public static bool TryLeggiDecimale(object valore, out decimal numero)
        {
            numero = 0;
            switch (valore)
            {
                case null:
                case bool:
                    return false;
                case JValue jValue:
                    return TryLeggiDecimale(jValue.Value, out numero);
                case decimal m:
                    numero = m;
                    return true;
                case double or float or int or long or short or byte or uint or ulong or ushort or sbyte:
                    if (!TryLeggi(valore, out double d) || double.IsInfinity(d))
                    {
                        return false;
                    }
                    numero = Convert.ToDecimal(valore, CultureInfo.InvariantCulture);
                    return true;
            }

            string testo = TestoNormalizzato(valore);
            return testo != null && decimal.TryParse(testo, NumberStyles.Float, CultureInfo.InvariantCulture, out numero);
        }

        /// <summary>
        /// Al posto di double.Parse e Convert.ToDouble: il numero letto da TryLeggi; se il valore non
        /// e' un numero, la conversione di prima, che lancia come prima.
        /// </summary>
        public static double ComeDouble(object valore)
        {
            return TryLeggi(valore, out double numero) ? numero : Convert.ToDouble(valore, CultureInfo.InvariantCulture);
        }

        /// <summary>Al posto di decimal.Parse e Convert.ToDecimal, come ComeDouble.</summary>
        public static decimal ComeDecimale(object valore)
        {
            return TryLeggiDecimale(valore, out decimal numero) ? numero : Convert.ToDecimal(valore, CultureInfo.InvariantCulture);
        }

        /// <summary>
        /// Il testo pronto per la lettura invariante: un solo separatore e' il decimale, con tutti e due
        /// l'ultimo e' il decimale e l'altro separa le migliaia. Null se e' vuoto.
        /// </summary>
        private static string TestoNormalizzato(object valore)
        {
            string testo = (Convert.ToString(valore, CultureInfo.InvariantCulture) ?? "").Trim();
            if (testo == "")
            {
                return null;
            }

            int virgola = testo.LastIndexOf(',');
            int punto = testo.LastIndexOf('.');
            if (virgola >= 0 && punto >= 0)
            {
                char migliaia = virgola > punto ? '.' : ',';
                testo = testo.Replace(migliaia.ToString(), "");
            }
            return testo.Replace(',', '.');
        }
    }

    public static class ObjectExtension
    {
        public static decimal ToDecimal(this object obj)
        {
            decimal d = 0;
            if (obj is double)
            {
                d = (decimal)((double)obj);// Convert.ToDecimal((double)obj);
            }
            else if (obj is decimal)
            {
                d = (decimal)obj;
            }
            else if (obj is float)
            {
                d= (decimal)((float)obj);
            }
            else if (obj is string)
            {
                if (obj.ToString() != "")
                {
                    //TASK-13e871a5: "2,87" e "2.87" valgono 2,87 in ogni cultura.
                    NumeriSenzaCultura.TryLeggiDecimale(obj.ToString(), out d);
                }
            }

            return d;
        }

        public static Dictionary<string, object> Clone(this Dictionary<string, object> obj)
        {
            Dictionary<string, object> result = new Dictionary<string, object>();

            foreach (string prop in obj.Keys)
            {
                result.Add(prop, obj[prop]);
            }

            return result;
        }
    }

    public static class NamingConventionUtility
    {
        public static string Decode(TipoDiExport tItem, List<FicoContextField> promoContext, List<FicoContextField> tracciatoContext, FicoRuntimeKit kit, DbACPV acpvDB, FicoNamingConvention ncDB, DbFormati formatiDB, Dictionary<string, object> rec, IAgenzia istanzaAg = null, List<FicoCombinazioniKitDeclinazioneProprieta> propsDeclinazione=null)
        {
            if (tItem.codice == "WEB")
                return "";

            FicoNamingConventionCombinazione ncComb = ncDB.combinazioni.FirstOrDefault(nc => nc.guidId == tItem.guidIdNamingConvention);

            //TASK-2a519749: per un kit maschera la libreria del cliente sceglie la strada dei nomi; per un
            //kit normale, o senza istanza, resta Pilota: il comportamento di prima.
            StradaNomiMaschera strada = StradaNomiMaschera.Pilota;
            if (kit?.maschera != null && istanzaAg != null)
                strada = istanzaAg.StradaNomiMaschera(kit, tItem);

            if (ncComb != null)
            {
                StringBuilder sb = new StringBuilder();
                foreach (string compId in ncComb.combinazione)
                {
                    FicoNamingConventionComponent ncF = ncDB.components.FirstOrDefault(c => c.Id == compId);

                    try
                    {


                        if (ncF == null)
                        {
                            sb.Append(compId);//Significa che è un campo statico testuale
                        }
                        else
                        {
                            string chiave = ncF.Nome;

                            //Vediamo se ho un namespace specifico dove cercare
                            if (chiave.Split('.')[0] == "Promo")
                            {
                                //Cerco nel contesto di promo
                            }
                            else if (chiave.Split('.')[0] == "Tracciato")
                            {
                                //Cerco nel contesto di tracciato
                                string nomeChiave = chiave.Split('.')[1];
                                //TASK-2a519749: canale e area di un kit maschera con la strada Maschera o Composta.
                                string siglaMaschera = SiglaAsseMaschera(strada, kit, acpvDB, nomeChiave);
                                if (siglaMaschera != null)
                                {
                                    sb.Append(siglaMaschera);
                                    continue;
                                }
                                string valChiave = tracciatoContext.FirstOrDefault(pc => pc.nome_field == nomeChiave).user_value;
                                if (GLOBAL_VARIABLES_FICO.keyAreaContext.Contains(nomeChiave) && acpvDB != null)
                                    sb.Append(acpvDB.aree.FirstOrDefault(a => a.guidID == valChiave).sigla);
                                else if (GLOBAL_VARIABLES_FICO.keyCanaleContext.Contains(nomeChiave) && acpvDB != null)
                                    sb.Append(acpvDB.canali.FirstOrDefault(a => a.guidID == valChiave).sigla);
                                else
                                    sb.Append(valChiave);

                            }
                            else if (chiave.Split('.')[0] == "Kit")
                            {
                                //Cerco nel contesto di Kit
                                string nomeChiave = chiave.Split('.')[1];
                                if (nomeChiave == "Formato")
                                {
                                    if (formatiDB != null)
                                        sb.Append(formatiDB.source.FirstOrDefault(f => f.guidID == kit.guidFormato).codice);
                                }
                                else if (nomeChiave == "titolo")
                                {
                                    //TASK-2a519749: con la strada Maschera il titolo e' quello del kit maschera.
                                    string titoloKit = strada == StradaNomiMaschera.Maschera && !string.IsNullOrEmpty(kit?.maschera?.titolo)
                                        ? kit.maschera.titolo
                                        : kit.titolo;
                                    sb.Append(titoloKit.Replace(" ", "_").Replace("/", "_").Replace("\\", "_").Replace(":", "_").Replace("*", "_").Replace("?", "_").Replace("\"", "_").Replace("<", "_").Replace(">", "_").Replace("|", "_").Replace(",", "_"));
                                }
                                else if (nomeChiave == "Declinazioni")
                                {
                                    //Accesso diretto alla declinazione
                                    string chiaveProp = chiave.Split('.')[2];

                                    var propItem = propsDeclinazione.FirstOrDefault(p => p.chiaveCompilata == chiaveProp);
                                    if (propItem != null)
                                    {
                                        sb.Append(propItem.valore);
                                    }

                                }
                            }
                            else if (chiave.Split('.')[0] == "AgenziaLib")
                            {
                                //Richiamo la callback per ottenere il valore
                                string nomeChiave = chiave.Split('.')[1];
                                Console.WriteLine("Calling AgenziaLib callback for NC field: " + nomeChiave);
                                string valChiave = istanzaAg.callbackNamingConventionDynamicField(nomeChiave, rec, propsDeclinazione);
                                if (valChiave != "")
                                {
                                    sb.Append(valChiave);
                                }

                            }
                            else
                            {
                                //if (chiave == "Referenza.CodiceGruppo")
                                //    chiave = chiave.Replace("Referenza", "Scatto");//hack!
                                if (chiave.StartsWith("Referenza."))
                                {
                                    chiave = chiave.Replace("Referenza.", "");//hack!
                                    if (chiave=="Codice")
                                    {
                                        chiave = GLOBAL_VARIABLES_FICO.keyRefCodice;
                                    }
                                }

                                if (rec != null && rec.ContainsKey(chiave))
                                {

                                    string val = rec[chiave].ToString();
                                    if (rec[chiave] is DateTime)
                                    {
                                        DateTime dt = (DateTime)rec[chiave];
                                        val = dt.ToString("yyyy-MM-dd");
                                    }

                                    //Ripulire il valore di caratterei che possono non essere buoni per un nome file
                                    val = val.Replace(" ", "_").Replace("/", "_").Replace("\\", "_").Replace(":", "_").Replace("*", "_").Replace("?", "_").Replace("\"", "_").Replace("<", "_").Replace(">", "_").Replace("|", "_").Replace(",", "_");

                                    sb.Append(val);
                                }
                                else
                                {
                                    //Valore non trovato nell'ìtem ref, per cui si fa così
                                    sb.Append("{" + chiave + "}");
                                }
                            }
                        }
                    }catch(Exception ex)
                    {
                        Console.WriteLine("Decode NC ("+ compId +" :: "+ ncF.Nome + ") error: " + ex.ToString()); 
                    }
                }

                return sb.ToString() + ".pdf";
            }
            else
            {
                if (rec != null)
                    return rec[GLOBAL_VARIABLES_FICO.keyRefCodice].ToString() + ".pdf";
                else
                    return "none";
            }
        }

        /// <summary>
        /// TASK-2a519749: la sigla di un componente canale o area (chiavi di keyCanaleContext/keyAreaContext)
        /// per un kit maschera. Maschera: la sigla ACPV del canale/area della maschera. Composta: le sigle
        /// ACPV dei membri scelti, nell'ordine dato, una accanto all'altra senza separatore. null quando
        /// vale il comportamento di prima: strada Pilota, kit senza maschera, componente che non e' canale
        /// o area, ACPV mancante, oppure (Composta) kit maschera senza scelta.
        /// </summary>
        public static string SiglaAsseMaschera(StradaNomiMaschera strada, FicoRuntimeKit kit, DbACPV acpvDB, string nomeChiave)
        {
            FicoMascheraKit maschera = kit?.maschera;
            if (strada == StradaNomiMaschera.Pilota || maschera == null || acpvDB == null || string.IsNullOrEmpty(nomeChiave))
                return null;

            bool area = GLOBAL_VARIABLES_FICO.keyAreaContext.Contains(nomeChiave);
            bool canale = !area && GLOBAL_VARIABLES_FICO.keyCanaleContext.Contains(nomeChiave);
            if (!area && !canale)
                return null;

            if (strada == StradaNomiMaschera.Maschera)
            {
                return area
                    ? acpvDB.aree?.FirstOrDefault(a => a.guidID == maschera.guidAreaMaschera)?.sigla ?? ""
                    : acpvDB.canali?.FirstOrDefault(c => c.guidID == maschera.guidCanaleMaschera)?.sigla ?? "";
            }

            if (strada == StradaNomiMaschera.Composta)
            {
                if (maschera.scelta == null)
                    return null;
                List<string> membri = (area ? maschera.scelta.aree : maschera.scelta.canali) ?? new List<string>();
                return area
                    ? string.Concat(membri.Select(g => acpvDB.aree?.FirstOrDefault(a => a.guidID == g)?.sigla ?? ""))
                    : string.Concat(membri.Select(g => acpvDB.canali?.FirstOrDefault(c => c.guidID == g)?.sigla ?? ""));
            }

            return null;
        }
    }

    public static class RefsHelper
    {
        public static List<FotoElementoGruppo> getFotoSecondarieDelGruppo(List<Dictionary<string,object>> gruppo)
        {
            

            List<FotoElementoGruppo> _list = new List<FotoElementoGruppo>();
            foreach (var dict in gruppo)
            {
                if (dict.ContainsKey(Edro21Context.Meta.keyStatoSelezione))
                {
                    byte statoSel = Convert.ToByte(dict[Edro21Context.Meta.keyStatoSelezione]);
                    //La primaria viaggia nella stessa lista delle secondarie perche' anch'essa
                    //porta l'opzione di rendering del box. I consumatori che impaginano solo le
                    //secondarie continuano a filtrare su statoSelezione == 2.
                    if (statoSel == (Byte)1 || statoSel == (Byte)2)
                    {
                        _list.Add(new FotoElementoGruppo()
                        {
                            codRef = dict[GLOBAL_VARIABLES_FICO.keyRefCodice].ToString(),
                            nomeFoto = dict[GLOBAL_VARIABLES_FICO.keyFotoNome].ToString(),
                            statoSelezione = statoSel,
                            hash = dict[GLOBAL_VARIABLES_FICO.keyFotoHash].ToString(),
                            //noRender non e' un dato del record: viene valorizzato da Istanta
                            //dai meta della lavorazione dopo l'export di agenzia.
                        });
                    }
                }
            }

            return _list;
        }
    }

}
