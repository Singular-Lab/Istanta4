// components/carousel/CarouselContainer.tsx

import { haTesto } from '@/utils/testoFormattato';
import styleWp from "@/assets/css/webpliant/stylewp\.module\.scss";
import EmptyState from '@/components/EmptyState';
import Spinner from '@/components/Base/Spinner';
import { Tab, TabGroup, TabList, TabPanel, TabPanels } from '@headlessui/react';
import clsx from 'clsx';
import parse from 'html-react-parser';
import React, {
    memo,
    useCallback,
    useEffect,
    useMemo,
    useReducer,
    useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { v4 as uuid } from 'uuid';
import { ServerCall } from '../../../../lib/server_call';
import { Config, PageLayoutItem, ReferenzeIstanta } from '../../../../lib/types';
import { CarouselState, carouselReducer } from '../carouselReducer';
import CarouselSwiper from '../CarouselSwiper';

/** Risposta di /get_filtered_referenze quando si chiede anche la scritta di validità (conValidita). */
type ReferenzeConValidita = { referenze: ReferenzeIstanta[]; validita: string };

interface CarouselContainerProps {
  item: PageLayoutItem;
  config: Config;
  idAreaProps: string;
  idCanaleProps: string;
  /** Il workspace, dove l'indirizzo della pagina non lo dice. */
  idWorkspaceProps?: string;
}

/** Il carosello com'è oggi, nelle anteprime dei workspace WebPliant: mostra soltanto. */
const CarouselContainer: React.FC<CarouselContainerProps> = memo(function CarouselContainer({
  item,
  config,
  idAreaProps,
  idCanaleProps,
  idWorkspaceProps,
}) {

  const { t } = useTranslation();
  const [parametri] = useSearchParams();
  const [fetchedReferenze, setFetchedReferenze] = useState<ReferenzeIstanta[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [state, dispatch] = useReducer(carouselReducer, {
    tabs: [],
    activeTab: '',
    referenzeGroupedBy: [[]],
  } as CarouselState);
  const [dataScrittaRef, setDataScrittaRef] = useState('');

  const idCanale = idCanaleProps;
  const idArea = idAreaProps;
  const idWorkspace = idWorkspaceProps ?? parametri.get('id');

  const itemMemo = useMemo(() => item, [item]);

  useEffect(() => {
    const fetchReferenze = async () => {
      setIsLoading(true);
      try {
        // La scritta di validità arriva con le referenze: prima serviva una PUT a
        // /getDataValiditaPerCarosello che rimandava al server tutte le referenze appena ricevute
        const response = await ServerCall.post<ReferenzeConValidita | ReferenzeIstanta[]>('/get_filtered_referenze', {
          idWorkspace,
          idArea,
          idCanale,
          item,
          isEditor: true,
          conValidita: true,
        });
        if (response) {
          const referenze = Array.isArray(response) ? response : response.referenze ?? [];
          setFetchedReferenze(referenze);
          if (referenze.length > 0) {
            setDataScrittaRef(Array.isArray(response) ? '' : response.validita || '');
          }
        }
      } catch (error) {
        console.error("Failed to fetch filtered referenze:", error);
        setFetchedReferenze([]);
      } finally {
        setIsLoading(false);
      }
    };

    fetchReferenze();
  }, [itemMemo, idWorkspace, idArea, idCanale]);

  useEffect(() => {
    if (!isLoading) {
        dispatch({ type: 'INIT', payload: { referenze: fetchedReferenze, item: itemMemo } });
    }
  }, [fetchedReferenze, itemMemo, isLoading]);

  const { tabs, activeTab, referenzeGroupedBy, displayNames } = state;

  const handleChangeTab = useCallback(
    (tab: string) => {
      dispatch({ type: 'SET_ACTIVE_TAB', payload: tab });
    },
    [dispatch]
  );

  const currentIndex = useMemo(() => tabs.indexOf(activeTab), [tabs, activeTab]);

  useEffect(() => {
    // Rimuovi slide vuote se necessario
    const removeEmptySlides = () => {
      const slides = document.querySelectorAll('.swiper-slide');
      slides.forEach((slide) => {
        if (slide.innerHTML.trim() === '') {
          slide.remove();
        }
      });
    };
    removeEmptySlides();
  }, [itemMemo]);

  const renderLogoPositionTesto = useCallback((item: any): React.ReactNode => {
    if (!item.content?.logo) {
      return (
        <>
          {haTesto(item.content?.title) && (
              <div
                className="testo-formattato text-center mb-1 mb-md-3 pb-xl-2 pt-5"
                style={{ fontWeight: 500 }}
              >
              {parse(item.content?.title)}
              </div>
            )}
        </>
      );
    }
    switch (item.content?.logo.posizione) {
      case 'top':
        return (
          <>
            <div className="flex justify-center pt-5 pb-3">
              <img
                height={item.content?.logo.height}
                width={item.content?.logo.width}
                src={item.content?.logo.srcLogoCarosello}
                alt="Carousel Logo"
                loading="lazy"
                decoding="async"
              />
            </div>
            {haTesto(item.content?.title) && (
                <div
                  className="testo-formattato text-center mb-1 mb-md-3 pb-xl-2 pt-3"
                  style={{ fontWeight: 500 }}
                >
                  {parse(item.content?.title)}
                </div>
              )}
          </>
        );
      case 'bottom':
        return (
          <>
            {haTesto(item.content?.title) && (
                <div
                  className="testo-formattato text-center mb-1 mb-md-3 pb-xl-2 pt-5"
                  style={{ fontWeight: 500 }}
                >
                  {parse(item.content?.title)}
                </div>
              )}
            <div className="flex justify-center pb-3">
              <img
                height={item.content?.logo.height}
                width={item.content?.logo.width}
                src={item.content?.logo.srcLogoCarosello}
                alt="Carousel Logo"
                loading="lazy"
                decoding="async"
              />
            </div>
          </>
        );
      case 'left':
        return (
          <div className="flex justify-center items-center pt-5 pb-3">
            <div className="flex justify-start">
              <img
                height={item.content?.logo.height}
                width={item.content?.logo.width}
                src={item.content?.logo.srcLogoCarosello}
                alt="Carousel Logo"
                loading="lazy"
                decoding="async"
              />
            </div>
            {haTesto(item.content?.title) && (
                <div
                  className="testo-formattato text-center mb-1 mb-md-3 pb-xl-2 pl-3"
                  style={{ fontWeight: 500 }}
                >
                  {parse(item.content?.title)}
                </div>
              )}
          </div>
        );
      case 'right':
        return (
          <div className="flex justify-center items-center pt-5 pb-3">
            {haTesto(item.content?.title) && (
                <div
                  className="testo-formattato text-center mb-1 mb-md-3 pb-xl-2 pr-3"
                  style={{ fontWeight: 500 }}
                >
                  {parse(item.content?.title)}
                </div>
              )}
            <div className="flex justify-end">
              <img
                height={item.content?.logo.height}
                width={item.content?.logo.width}
                src={item.content?.logo.srcLogoCarosello}
                alt="Carousel Logo"
                loading="lazy"
                decoding="async"
              />
            </div>
          </div>
        );
      default:
        return (
          <>
            {haTesto(item.content?.title) && (
                <div
                  className="testo-formattato text-center mb-1 mb-md-3 pb-xl-2 pt-5"
                  style={{ fontWeight: 500 }}
                >
                  {parse(item.content?.title)}
                </div>
              )}
          </>
        );
    }
  }, []);

  if (isLoading) {
    return (
        <div className="w-full h-96 flex justify-center items-center">
            <Spinner mostraEtichetta />
        </div>
    )
  }

  if (fetchedReferenze.length === 0) {
    return (
      <EmptyState
        icon="GalleryHorizontal"
        title="Carosello"
        description="Imposta i filtri in modo corretto per visualizzare le referenze"
      />
    );
  }
  if (item.type !== 'carousel') {
    return null;
  }

  return (
    <div
      style={{
        backgroundImage: itemMemo.content?.backgroundImage
          ? `url(${itemMemo.content?.backgroundImage})`
          : undefined,
        backgroundSize: 'cover',
        backgroundColor: itemMemo.content?.backgroundColor || 'transparent',
      }}
      className="pb-16"
    >
      <section className={clsx(styleWp["wp-products-carousel"], styleWp["wp-container"])}>
        {renderLogoPositionTesto(itemMemo)}
        {(() => {
          if (haTesto(itemMemo.content?.subtitle)) {
            return (
              <div className={clsx('testo-formattato jost text-center mb-4', styleWp["wp-text-secondary"])}>
                {parse(itemMemo.content?.subtitle)}
              </div>
            );
          }
          return null;
        })()}

        <div
          className="text-xl font-bold text-center mb-2 uppercase"
          style={{ color: itemMemo.content?.options ? itemMemo.content?.options?.validita?.color : 'transparent' }}
        >
          {dataScrittaRef !== '' ? dataScrittaRef : null}
        </div>

        {itemMemo.content?.options?.carouselType === 'groupedby' && tabs.length > 0 ? (
          <TabGroup
            selectedIndex={currentIndex}
            onChange={(index) => {
              handleChangeTab(tabs[index])
            }}
          >
            <TabList className={clsx(
              styleWp["wp-nav"],
              styleWp["wp-nav-tabs"],
              styleWp["wp-justify-content-center"],
              styleWp["wp-mb-xl-5"],
              "my-3 text-uppercase"
            )}>
              {tabs.map((tab, index) => (
                <Tab as={React.Fragment} key={index}>
                  {({ selected }) => {
                    const label = displayNames?.[index];
                    // funzione di utilità per riconoscere un'immagine in Base64
                    const isBase64Image = typeof label === "string"
                      && /^data:image\/[a-zA-Z]+;base64,/.test(label);

                    return (
                      <button
                        className={clsx(
                          styleWp['wp-nav-link'],
                          styleWp['wp-nav-link_underscore'],
                          activeTab === tab
                            ? styleWp['wp-active']
                            : styleWp['wp-inactive'],
                        )}
                      >
                        {isBase64Image
                          ? <img
                            src={label as string}
                            alt={`Tab ${index}`}
                            className='md:!max-h-[48px] !max-h-[32px]'
                            style={{verticalAlign: 'middle' }}
                          />
                          : t(label as string)
                        }
                      </button>
                    );
                  }}
                </Tab>
              ))}
            </TabList>


            <TabPanels>
              {referenzeGroupedBy.map((group, index) => (
                <TabPanel key={uuid()}>
                  <CarouselSwiper
                    key={index}
                    referenze={group}
                    item={itemMemo}
                    config={config}
                  />
                </TabPanel>
              ))}
            </TabPanels>
          </TabGroup>
        ) : (
          <CarouselSwiper
            key={itemMemo.id}
            referenze={referenzeGroupedBy[0]}
            item={itemMemo}
            config={config}
          />
        )}
        {itemMemo.content?.pulsante_mostra_tutto && (
          <div className="text-center mt-4">
            <span
              style={{
                color:"white",
              }}
             className={clsx(
              styleWp["wp-btn"],
              styleWp["wp-btn-primary"],
              styleWp["wp-btn-lg"],
              styleWp["wp-mt-4"],
              styleWp["text-white"]
             )}
            >
              {itemMemo.content?.pulsante_mostra_tutto.label}
            </span>
          </div>
        )}
      </section>
    </div>
  );
});

export default CarouselContainer;
