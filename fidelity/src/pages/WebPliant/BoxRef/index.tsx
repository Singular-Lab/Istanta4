import styleWp from "@/assets/css/webpliant/stylewp.module.scss";
import rotatingStar from "@/assets/images/webpliant/rot_star.gif";
import Lucide from "@/components/Base/Lucide";
import { Events, GRAVITA_PROBLEMA } from "@/stores/errorSlice";
import { useAppDispatch } from "@/stores/hooks";
import { urlFoto } from "@/utils/helper";
import clsx from "clsx";
import { motion } from "framer-motion";
import parse from "html-react-parser";
import React, {
    useCallback,
    useEffect,
    useMemo,
    useReducer,
    useRef,
    useState,
} from "react";
import { v4 as uuidv4 } from "uuid";
import {
    Config,
    ForcedStyles,
    ReferenzeIstanta,
    StileBoxReferenza
} from "../../../../lib/types";
import { segnapostoCss } from "../segnaposto";
import styleBox from "./boxref.module.scss";
import { contentReducer, generaContenutoDinamico } from "./ref";

// --------------------------------------------------
// INTERFACES E UTILITY
// --------------------------------------------------
export interface BoxReferenzeProps extends React.HTMLAttributes<HTMLDivElement> {
  referenza: ReferenzeIstanta;
  config: Config | undefined;
  forzaturaBox?: string;
  forcedStyles?: ForcedStyles[];
  dateDiValidita?: {
    enabled: boolean;
    dataDiPartenza: string;
    dataDiScadenza: string;
  };
  options?: {
    removeBackground?: boolean;
    removeBorder?: boolean;
  }
}

// --------------------------------------------------
// COMPONENTE PRINCIPALE: BoxRef
// --------------------------------------------------
const BoxRef: React.FC<BoxReferenzeProps> = ({
  referenza,
  config,
  forzaturaBox,
  forcedStyles,
  options,
  style,
  ...divProps
}) => {
  const appDispatch = useAppDispatch();
  const containerRef = useRef<HTMLDivElement>(null);
  //NOTE : extraLogoRenderedRef NON DEVE ESSERE TOCCATO
  // Ref per controllare il rendering dei loghi extra (assicurarsi che siano renderizzati una sola volta)
  const extraLogoRenderedRef = useRef(false);
  useEffect(() => {
    extraLogoRenderedRef.current = false;
  }, [referenza]);
  /**
   * Funzione di dispatch errore centralizzato
   */
  const dispatchErrore = useCallback(
    (message: string, foto: string[]) => {
      appDispatch({
        type: 'developerConsole/addErrore',
        payload: {
          id: uuidv4(),
          event: Events.MANCATA_IMMAGINE_REFERENZA,
          message,
          gravita: GRAVITA_PROBLEMA.CRITICA,
          foto,
          type: 'REFERENZA',
        },
      });
    },
    [appDispatch]
  );
  // 1) Unisce i dati personalizzati


  // 2) Trova la struttura in base a forzaturaBox o condizioni
  const struttura = useMemo(() => {
    if (!config) return null;
    // Se c'è forzaturaBox, la priorizziamo
    if (forzaturaBox && config?.webpliant.stili) {
      const forced =  config?.webpliant.stili?.find((stile: StileBoxReferenza) => stile.nome_stile === forzaturaBox);
      if (forced) return forced.struttura;
    }
    // Altrimenti cerchiamo lo stile con condizioni
    const stileConfig =  config?.webpliant.stili?.find((stile) => {
      if (!stile.condizioni) return false;
      if (typeof stile.condizioni === 'string') {
      return stile.condizioni === 'default';
      }
      return stile.condizioni.every((cond) => {
      const referenzaSpiattellata = { ...referenza, ...referenza.dataFields };
      const matchField = Object.entries(referenzaSpiattellata).find(([key, value]) => {
        if (key === cond.nome_campo) {
        if (Array.isArray(value)) {
          // Check if all values in cond.valori are present in the array
          return cond.valori.every((val) => value.includes(val as any));
        }
        return value === cond.valori[0];
        }
        return false;
      });
      if (!matchField) return false;
      return true;
      });
    });
    return stileConfig?.struttura;
  }, [config, forzaturaBox]);

  const strutturaMini = useMemo(() => {
    if (!config) return null;
    if (!config.webpliant.stili_minimal) return null;
    if (forzaturaBox && config?.webpliant.stili) {
      const forced = config.webpliant.stili_minimal.find((stile: StileBoxReferenza) => stile.nome_stile === forzaturaBox);
      if (forced) return forced.struttura;
    }
    const stileConfig = config.webpliant.stili_minimal.find((stile) => {
      if (!stile.condizioni) return false;
      if (typeof stile.condizioni === 'string') {
        return stile.condizioni === 'default';
      }
      return stile.condizioni.every((cond) => {
        const matchField = Object.entries(referenza).find(([key, value]) => key === cond.nome_campo && value === cond.valori[0]);
        if (!matchField) return false;
        return true;
      });
    });
    return stileConfig?.struttura;
  }, [referenza, config, forzaturaBox]);
  // 3) Gestione di alcuni errori per campi mancanti
  useEffect(() => {
    if (!referenza.foto) {
      dispatchErrore('Immagine non trovata', []);
    } else if (!referenza.dataFields.codice_referenza) {
      appDispatch({
        type: 'developerConsole/addErrore',
        payload: {
          id: uuidv4(),
          event: Events.MANCATO_CAMPO_REFERENZA,
          message: 'Campo codice non trovato',
          gravita: GRAVITA_PROBLEMA.CRITICA,
          foto: referenza.foto,
          type: 'REFERENZA',
        },
      });
    }
  }, [referenza, appDispatch, dispatchErrore]);

  // 4) Usa un reducer per gestire il content
  const [state, dispatch] = useReducer(contentReducer, { fullContent: null, miniContent: null });

  // 5) Costruisci il contenuto dinamico se esiste struttura
  const memoizedContent = useMemo(() => {
    if (!struttura) return null;
    return generaContenutoDinamico({
      struttura,
      referenza,
      stiliForzati:forcedStyles,
      dispatchErrore,
      config,
      extraLogoRenderedRef,
      appDispatch,
  });
  }, [struttura, referenza, forcedStyles, dispatchErrore, config]);


  const memoizedContentMini = useMemo(() => {
    if (!strutturaMini) return null;
    return generaContenutoDinamico({
      struttura:strutturaMini,
      referenza,
      stiliForzati:forcedStyles,
      dispatchErrore,
      config,
      extraLogoRenderedRef,
      appDispatch,
    });
  }, [strutturaMini, referenza, forcedStyles, dispatchErrore, config]);

  // 6) Se manca struttura, cerca eventuale 'error' fallback
  useEffect(() => {
    if (!struttura) {
      const strutturaErrore = config?.webpliant.stili.find(
        (stile) => stile.condizioni === 'error'
      );
      if (strutturaErrore) {
        const content = generaContenutoDinamico({
          struttura:strutturaErrore.struttura,
          referenza,
          stiliForzati:forcedStyles,
          dispatchErrore,
          config,
          extraLogoRenderedRef,
          appDispatch,
        });
        dispatch({ type: 'SET_CONTENT', payload: content });
        appDispatch({
          type: 'developerConsole/addErrore',
          payload: {
            id: uuidv4(),
            event: Events.MANCATA_STRUTTURA_REFERENZA,
            message: `Struttura non trovata per la referenza con campi: ${Object.entries(
              referenza
            )
              .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
              .join(', ')}`,
            foto: referenza.foto,
            gravita: GRAVITA_PROBLEMA.CRITICA,
            type: 'REFERENZA',
          },
        });
      } else {
        // Nessuna struttura di errore
        appDispatch({
          type: 'developerConsole/addErrore',
          payload: {
            id: uuidv4(),
            event: Events.MANCATA_STRUTTURA_REFERENZA,
            message: `Struttura non trovata per la referenza con campi: ${Object.entries(
              referenza
            )
              .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
              .join(', ')}`,
            foto: referenza.foto,
            gravita: GRAVITA_PROBLEMA.CRITICA,
            type: 'REFERENZA',
          },
        });
        dispatch({ type: 'SET_CONTENT', payload: null });
      }
    } else {
      dispatch({ type: 'SET_CONTENT', payload: memoizedContent });
    }
  }, [struttura, memoizedContent, config, referenza, forcedStyles]);


  useEffect(() => {
    if (!strutturaMini && config?.webpliant.stili_minimal) {
      const strutturaMiniErrore = config?.webpliant.stili_minimal.find(
        (stile) => stile.condizioni === 'error'
      );
      if (strutturaMiniErrore) {
        const content = generaContenutoDinamico({
          struttura:strutturaMiniErrore.struttura,
          referenza,
          stiliForzati:forcedStyles,
          dispatchErrore,
          config,
          extraLogoRenderedRef,
          appDispatch,
        });
        dispatch({ type: 'SET_MINI_CONTENT', payload: content });
        appDispatch({
          type: 'developerConsole/addErrore',
          payload: {
            id: uuidv4(),
            event: Events.MANCATA_STRUTTURA_REFERENZA,
            message: `Struttura non trovata per la referenza con campi: ${Object.entries(
              referenza
            )
              .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
              .join(', ')}`,
            foto: referenza.foto,
            gravita: GRAVITA_PROBLEMA.CRITICA,
            type: 'REFERENZA',
          },
        });
      } else {
        // Nessuna struttura di errore
        appDispatch({
          type: 'developerConsole/addErrore',
          payload: {
            id: uuidv4(),
            event: Events.MANCATA_STRUTTURA_REFERENZA,
            message: `Struttura non trovata per la referenza con campi: ${Object.entries(
              referenza
            )
              .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
              .join(', ')}`,
            foto: referenza.foto,
            gravita: GRAVITA_PROBLEMA.CRITICA,
            type: 'REFERENZA',
          },
        });
        dispatch({ type: 'SET_MINI_CONTENT', payload: null });
      }

    }
    else {
      dispatch({ type: 'SET_MINI_CONTENT', payload: memoizedContentMini });
    }
  }, [memoizedContentMini, referenza, config, referenza, forcedStyles])

  const [flipped, setFlipped] = useState(false);
  const fullContent = state.fullContent ?? memoizedContent;
  // 7) Se non c'è contenuto, non renderizziamo
  if (!fullContent) {
    return null;
  }

  // 9) Varianti per l'animazione del flip
  const flipVariants = {
    front: {
      rotateY: 0,
      transition: { duration: 0.6, ease: "easeInOut" }
    },
    back: {
      rotateY: 180,
      transition: { duration: 0.6, ease: "easeInOut" }
    }
  };


  // 11) Render finale con motion
  return (
    <div
      ref={containerRef}
      data-tooltip={`ciccio-tooltip-${referenza.dataFields.codice_referenza}`}
      {...divProps}
      style={{
        pointerEvents:flipped ? "auto" : "none",
      }}
      onClick={(e) => {
        const target = e.target as HTMLElement;
        if (!target.closest('[data-ignore-flip]') && !target.closest('button')) {
          setFlipped(!flipped);
        }
      }}
      className={styleBox.flipContainer}
    >

      <motion.div
        style={{
          backgroundImage: options?.removeBackground
        ? undefined
        : (() => {
          const sfondo = referenza.fotoExtra.filter((logo) => logo.tipo === 5)[0]?.guidId;
          return sfondo === undefined || sfondo === null ? segnapostoCss(600, 400) : `url(${sfondo})`;
        })(),
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
        animate={flipped ? "back" : "front"}
        variants={flipVariants}
        className={styleBox.card}
      >
        <div style={{
          backfaceVisibility: "hidden",
          WebkitBackfaceVisibility: "hidden",
          width: "100%",
          height: "100%",
          pointerEvents: flipped ? "none" : "auto",
          perspective:"0"
        }}>
          {React.isValidElement(fullContent) &&
            React.cloneElement(fullContent as React.ReactElement<any>, {
              style: {
                border: options?.removeBorder ? "0" : undefined,
                backgroundColor: (() => {
                  const hasImage = referenza.fotoExtra.filter((logo) => logo.tipo === 5)[0]?.guidId != undefined;
                  const bgColor = hasImage ? undefined : style?.backgroundColor;
                  return bgColor; // Apply backgroundColor only if no image
                })(),
                ...style,
              },
            })}
          <div style={{ position: "absolute", top: "25%", width: "30px", height: "auto", left: "0px" }}>
            {/* <div style={{ position: "relative", marginBottom: "5px", backgroundColor: "coral" }}>
              <img src={focusAPNG} alt="Ricetta abbinata" className="icon-gdo" />
            </div> */}
            {((referenza.contenutiAggiuntivi ?? []).length > 0) &&
              <div style={{
              position: "relative",
              marginBottom: "5px",
              backgroundColor: "coral",
              height: "30px",
              display: "flex",
              alignContent: "center",
              justifyContent: "space-around",
              alignItems: "center"
              }}>
              <img style={{width:"80%",height:"80%"}} src={rotatingStar} alt="Ricetta abbinata" className="icon-gdo" loading="lazy" decoding="async" />
              </div>
            }
          </div>
        </div>
        <div className={styleBox.backContent}>
          <div className={styleBox.contentWrapper}>
            <div className={styleBox.innerContent}>
              <div className={styleWp["wp-flip_container_ref"]}>
                <img loading="lazy" decoding="async" src={urlFoto(referenza.foto)[0]} alt={referenza.dataFields.descrizione_uno?.toString()} />
                {state.miniContent}
              </div>
              {referenza.contenutiAggiuntivi?.map((ca) => (
                <div style={{backgroundColor:ca.contenuto.sfondoLogo}} className={clsx(styleWp["wp-flip_container_value"],"testo-formattato mb-4")} key={ca.guidId}>
                  {ca.contenuto.logo || ca.contenuto.logoUrl ? (
                    <img
                      alt={ca.guidId}
                      loading="lazy"
                      decoding="async"
                      src={ca.contenuto.logo == "custom" ? ca.contenuto.logoUrl : ca.contenuto.logo}
                    />
                  ) : (
                    <Lucide icon="Info" className="w-12 h-12" aria-label="Logo piu dettagli" />
                  )}
                  {parse(ca.contenuto.descrizione)}
                </div>
              ))}
              {referenza.groupElements && referenza.groupElements.length > 0 && (
                <>
                  {referenza.groupElements?.map((group, i) => (
                    <div key={`${referenza.dataFields.codice_referenza  }_${  i}`} className={"flip_container_group_record"} style={{ backgroundColor: "#E9EAEC" }}>
                      <div className={"left"}>
                        <span className="ref_descrizionetitolo">{group.descrizione_uno} {group.descrizione_tre}</span>
                        <span className="ref_descrizionegrammatura">&nbsp;{group.descrizione_peso}</span>
                      </div>
                    </div>
                  ))}
                  </>
              )}
            </div>

          </div>
        </div>
      </motion.div>
    </div>
  );
};

export default React.memo(BoxRef);
