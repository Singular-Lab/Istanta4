import "@/assets/css/themes/echo.css";
import { usePermissionContext } from "@/context/PermissionContext";
import { PERMISSIONS } from "@/constants/permissions";
import "@/assets/css/vendors/simplebar.css";
import logoI2 from "@/assets/images/logo-i2.svg";
import IconButton from "@/components/Base/IconButton";
import Lucide from "@/components/Base/Lucide";
import { useAppDispatch, useAppSelector } from "@/stores/hooks";
import { fetchSideMenu, selectSideMenu, selectSideMenuError } from "@/stores/sideMenuSlice_istanta";
import clsx from "clsx";
import { lazy, startTransition, Suspense, useContext, useEffect, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { ElementoMenuFormattato, FormattedMenu, nestedMenu } from "./side-menu";
import IndicatoreNavigazione from "./IndicatoreNavigazione";
import SelettoreTema, { SceltaTemaNelMenu } from "./SelettoreTema";
import SideMenu from "./SideMenu";
import { useSimpleBar } from "./useSimpleBar";
import { useSorvoloMenu } from "./useSorvoloMenu";
//@ts-ignore
// import logo from "@/assets/images/logo.svg";
import userIcon from "@/assets/images/users/user_icon_profile.png";
import ActivitiesPanel from "@/components/ActivitiesPanel";
import {
  ContextMenu
} from "@/components/Base/ContextMenu";
import Menu from "@/components/Base/Headless/Menu";
import SmartBreadcrumb from "@/components/Base/SmartBreadcrumb";
import MaintenanceBanner from "@/components/MaintenanceBanner";
import NotificationsPanel from "@/components/NotificationsPanel";
import QuickSearch from "@/components/QuickSearch";
import PulsanteRicercaVeloce from "@/components/QuickSearch/PulsanteRicercaVeloce";
import AccessoNegato, { DentroLayoutContext } from "@/components/AccessoNegato";
import withSessionCheck, { AccessoPaginaContext } from "@/components/SessionChecker";
import SwitchAccount from "@/components/SwitchAccount";
import { useUser } from "@/context/UserContext.tsx";
import { SocketProvider } from "@/hooks/useSocket";
import { MEDIA_TELEFONO, useMedia } from "@/hooks/useMedia";
import { useFetchAttivita, useFetchAvvisoManutenzione } from "@/query/query";
import { useMutation } from "@tanstack/react-query";
import { eSezioneMenu } from "../../../lib/accessi/sezioni";
import { TIPO_UTENTI } from "../../../lib/enums";
import { ServerCall } from "../../../lib/server_call";
import { AppLoaderBridge } from "../../components/AppLoaderBridge";

// Il modale di manutenzione (solo per chi ha il permesso) porta con sé il calendario: si carica alla prima apertura
const MaintenanceModal = lazy(() => import("@/components/MaintenanceModal"));

const findStartPageItem = (
  items: ElementoMenuFormattato[]
): FormattedMenu | undefined => {
  let firstNavigableItem: FormattedMenu | undefined;

  for (const item of items) {
    if (typeof item === "string" || eSezioneMenu(item)) {
      continue;
    }

    if (!firstNavigableItem && item.pathname && !item.disabled) {
      firstNavigableItem = item;
    }

    if (item.start_page === true) {
      return item;
    }

    if (item.subMenu && item.subMenu.length > 0) {
      const nestedStartPage = findStartPageItem(item.subMenu);
      if (nestedStartPage) {
        return nestedStartPage;
      }
    }
  }

  return firstNavigableItem;
};

const CHIAVE_MENU_COMPRESSO = "fidelity.menu-compresso";

// Pulsanti solo icona sulla fascia colorata dell'intestazione: icona bianca e fondo chiaro al passaggio

function Layout() {
  const accessoConsentito = useContext(AccessoPaginaContext);
  const { hasPermission } = usePermissionContext();

  const { user } = useUser();
  const dispatch = useAppDispatch();
  const [quickSearch, setQuickSearch] = useState(false);
  const [switchAccount, setSwitchAccount] = useState(false);
  const [notificationsPanel, setNotificationsPanel] = useState(false);
  const [activitiesPanel, setActivitiesPanel] = useState(false);
  const [activeMobileMenu, setActiveMobileMenu] = useState(false);
  // Sul telefono la barra in alto non ha posto per tutti i comandi: il tema passa nel menu dell'avatar
  const telefono = useMedia(MEDIA_TELEFONO);
  const [menuCompresso, setMenuCompresso] = useState(() => {
    try {
      return localStorage.getItem(CHIAVE_MENU_COMPRESSO) === "1";
    } catch {
      return false;
    }
  });
  // Il menu compresso si riapre al passaggio del mouse, sopra al contenuto
  const sorvoloMenu = useSorvoloMenu(menuCompresso);
  const menuSorvolato = sorvoloMenu.sorvolato;
  const menuRidotto = menuCompresso && !menuSorvolato;
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [maintenanceModal, setMaintenanceModal] = useState(false);
  // Montato dalla prima apertura in poi, così la chiusura resta animata
  const [maintenanceModalCaricato, setMaintenanceModalCaricato] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const attivita = useFetchAttivita();
  const avviso = useFetchAvvisoManutenzione();
  const bannerActive = !!(avviso.data?.attivo);
  const BANNER_H = 40; // altezza banner in px
  const [logoGDO, setLogoGDO] = useState<string | undefined>(undefined)
  const [hasUnreadAttivita, setHasUnreadAttivita] = useState(false);

  useEffect(() => {
    if (attivita?.data) {
      setHasUnreadAttivita(attivita.data.some(attivita => !attivita.is_read));
    }
  }, [attivita?.data]);


  useEffect(() => {
    if (logoGDO !== undefined) {
      return;
    }

    const controller = new AbortController();
    const fetchLogo = async () => {
      try {
        const url = `${ServerCall.getUrl()}/gdo/icona`;
        const response = await fetch(url, { method: "HEAD", signal: controller.signal, credentials: "include" });
        if (response.ok) {
          setLogoGDO(url);
        } else {
          setLogoGDO(undefined);
        }
      } catch (error) {
        if ((error as DOMException).name !== "AbortError") {
          setLogoGDO(undefined);
        }
      }
    };

    fetchLogo();
    return () => controller.abort();
  }, [logoGDO]);

  const [formattedMenu, setFormattedMenu] = useState<ElementoMenuFormattato[]>([]);
  const [startPage, setStartPage] = useState<FormattedMenu | undefined>(undefined)
  const sideMenuStore = useAppSelector(selectSideMenu);
  const sideMenuError = useAppSelector(selectSideMenuError);
  const sideMenu = () => nestedMenu(sideMenuStore, location);
  const scrollableRefMenu = useSimpleBar<HTMLDivElement>();

  const [topBarActive, setTopBarActive] = useState(false);

  useEffect(() => {
    setStartPage(findStartPageItem(formattedMenu));
  }, [formattedMenu]);

  useEffect(() => {
    try {
      localStorage.setItem(CHIAVE_MENU_COMPRESSO, menuCompresso ? "1" : "0");
    } catch {
      // senza storage la scelta vale solo per la sessione
    }
  }, [menuCompresso]);

  const handleMenuToggle = (event: React.MouseEvent) => {
    event.preventDefault();
    setActiveMobileMenu(!activeMobileMenu);
  };


  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullScreen(Boolean(document.fullscreenElement));
    };

    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () =>
      document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  useEffect(() => {
    document.body.classList.toggle("fullscreen", isFullScreen);
  }, [isFullScreen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;

      // F11 → fullscreen custom
      if (e.key === "F11") {
        e.preventDefault();
        document.fullscreenElement
          ? exitFullscreen()
          : requestFullscreen();
      }

      // Cmd+Shift+F / Ctrl+Shift+F
      if (
        (e.metaKey || e.ctrlKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === "f"
      ) {
        e.preventDefault();
        document.fullscreenElement
          ? exitFullscreen()
          : requestFullscreen();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
  const requestFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
    } catch (err) {
      console.warn("Fullscreen request failed:", err);
    }
  };

  const exitFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch (err) {
      console.warn("Exit fullscreen failed:", err);
    }
  };

  useEffect(() => {
    setFormattedMenu(sideMenu());

    // Il resize viene gestito nel nuovo useEffect con addEventListener
    // window.onresize = () => {
    //   compactLayout();
    // };
  }, [sideMenuStore, location]);

  window.onscroll = () => {
    // Topbar
    if (document.body.scrollTop > 0 || document.documentElement.scrollTop > 0) {
      setTopBarActive(true);
    } else {
      setTopBarActive(false);
    }
  };

  const mutationLogout = useMutation({
    mutationFn: async (): Promise<{ status: number }> => {
      const response = await ServerCall.get<{ status: number }>("/logout-user");
      return response;
    },
    onSuccess: (data: { status: number }) => {
      navigate("/login");
    }
  })

  return (
    <SocketProvider>
      <ContextMenu>
        <AppLoaderBridge />
        <MaintenanceBanner />
        <div
          style={{ height: "100%" }}
          className={clsx([
            "h-dvh",
            "echo group bg-gradient-to-b from-slate-200/70 to-slate-50 dark:from-pagina-scuro-alto dark:to-pagina-scuro-basso background relative min-h-screen",
            "before:content-[''] before:h-[370px] before:w-screen before:bg-gradient-to-t before:from-theme-1/80 dark:before:from-theme-1 before:to-theme-2 [&.background--hidden]:before:opacity-0 before:transition-[opacity,height] before:ease-in-out before:duration-300 before:top-0 before:fixed",
            "after:content-[''] after:h-[370px] after:w-screen [&.background--hidden]:after:opacity-0 after:transition-[opacity,height] after:ease-in-out after:duration-300 after:top-0 after:fixed after:bg-texture-white after:bg-contain after:bg-fixed after:bg-[center_-13rem] after:bg-no-repeat",
            topBarActive && "background--hidden",
          ])}
        >
          <div
            style={{ top: bannerActive ? BANNER_H : 0 }}
            className={clsx([

              "xl:ml-0 shadow-xl transition-[margin,padding] duration-300 xl:shadow-none fixed top-0 left-0 z-50 side-menu group inset-y-0",
              "after:content-[''] after:fixed after:inset-0 after:bg-black/80 after:xl:hidden ",
              { "ml-0 after:block": activeMobileMenu },
              { "-ml-[275px] after:hidden": !activeMobileMenu },
              { "side-menu--collapsed": menuCompresso },
              { "side-menu--on-hover": menuCompresso && menuSorvolato },
            ])}
          >
            <div
              className={clsx([
                "fixed ml-[275px] w-10 h-10 items-center justify-center xl:hidden z-50",
                { flex: activeMobileMenu },
                { hidden: !activeMobileMenu },
              ])}
            >
              <IconButton
                icona="X"
                etichetta="Chiudi menu"
                misura="lg"
                suggerimento="right"
                onClick={() => setActiveMobileMenu(false)}
                variante="su-scuro" className="mt-5 ml-5 rounded-full"
              />
            </div>
            {/* Il passaggio del puntatore si ascolta sul pannello delle voci, non sul contenitore:
                nel contenitore sta anche la barra in alto, che è larga tutto lo schermo e per React
                ne è figlia, e sorvolarla riaprirebbe il menu compresso */}
            <div
              className={clsx([
                "h-full bg-white rounded-none z-20 relative w-[275px] border-r border-slate-200 overflow-hidden flex flex-col transition-[width,box-shadow] duration-200 ease-out",
                { "xl:w-[76px]": menuRidotto },
                { "xl:shadow-[8px_0_24px_-12px_rgba(15,23,42,0.25)]": menuCompresso && menuSorvolato },
              ])}
              onMouseEnter={sorvoloMenu.onMouseEnter}
              onMouseLeave={sorvoloMenu.onMouseLeave}
            >
              <nav aria-label="Menu principale" className="contents">
              <div
                className={clsx([
                  "flex-none hidden xl:flex items-center z-10 px-[22px] h-[65px] w-[275px] overflow-hidden relative border-b border-slate-200",
                ])}
              >
                <Link
                  to={startPage?.pathname ?? ""}
                  prefetch="intent"
                  aria-label="Istanta 2 - pagina iniziale"
                  className="flex items-center min-w-0 flex-1 -ml-1.5 p-1.5 rounded-control transition-colors duration-150 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-theme-1/50"
                >
                  <img className="flex-none w-8 h-8 rounded-control" src={logoI2} alt="Istanta 2" />
                  <div
                    className={clsx([
                      "ml-2.5 min-w-0 leading-tight whitespace-nowrap transition-opacity duration-200",
                      { "xl:opacity-0": menuRidotto },
                    ])}
                  >
                    <div className="text-sm font-medium text-primary">Istanta 2</div>
                    <div className="text-2xs text-slate-500">Web Platform</div>
                  </div>
                </Link>
                {logoGDO && (
                  <div
                    title="Logo GDO"
                    className={clsx([
                      "flex-none flex items-center justify-center w-8 h-8 ml-2 p-0.5 bg-white border border-slate-200 rounded-control transition-opacity duration-200",
                      { "xl:opacity-0": menuRidotto },
                    ])}
                  >
                    <img className="max-w-full max-h-full object-contain" src={logoGDO} alt="Logo GDO" />
                  </div>
                )}
              </div>
              <div
                ref={scrollableRefMenu}
                className={clsx([
                  "w-full h-full z-20 px-3 pt-3 overflow-y-auto overflow-x-hidden pb-3 [&:-webkit-scrollbar]:w-0 [&:-webkit-scrollbar]:bg-transparent",
                  "[&_.simplebar-content]:p-0 [&_.simplebar-track.simplebar-vertical]:w-[10px] [&_.simplebar-track.simplebar-vertical]:mr-0.5 [&_.simplebar-track.simplebar-vertical_.simplebar-scrollbar]:before:bg-slate-400/30",
                ])}
              >
                <SideMenu
                  menu={formattedMenu}
                  percorso={location.pathname}
                  compresso={menuRidotto}
                  errore={!!sideMenuError}
                  onRiprova={() => dispatch(fetchSideMenu())}
                  onNavigate={() => setActiveMobileMenu(false)}
                />
              </div>
              <div className="flex-none hidden xl:block px-3 py-2.5 border-t border-slate-100">
                {/* eslint-disable-next-line no-restricted-syntax -- comando Comprimi menu: voce del menu laterale con le classi side-menu__link del tema */}
                <button
                  type="button"
                  onClick={() => setMenuCompresso(!menuCompresso)}
                  aria-label={menuCompresso ? "Espandi menu" : "Comprimi menu"}
                  title={menuCompresso ? "Espandi menu" : "Comprimi menu"}
                  className="side-menu__link side-menu__toggle"
                >
                  <Lucide
                    icon={menuCompresso ? "PanelLeftOpen" : "PanelLeftClose"}
                    className="side-menu__link__icon"
                  />
                  <span className="side-menu__link__title">Comprimi menu</span>
                </button>
              </div>
              </nav>
            </div>
            <div style={{ top: bannerActive ? BANNER_H : 0 }} className={clsx("fixed h-[65px] mt-3.5 inset-x-0 top-0 transition-[margin] duration-200", menuCompresso ? "xl:ml-[76px]" : "xl:ml-[275px]")}>
              <div
                className={clsx([
                  // Stessi margini laterali dell'area contenuto: barra e pagina restano allineate
                  "top-bar absolute inset-x-0 h-full mx-4 sm:mx-6 xl:mx-8 group",
                  "before:content-[''] before:absolute before:top-0 before:inset-x-0 before:-mt-[15px] before:h-[20px] before:backdrop-blur",
                  topBarActive && "top-bar--active",
                ])}
              >
                {/* Barra durante lo scorrimento: sfumatura del marchio nel tema chiaro; nel tema scuro un viola quasi nero unito e opaco (velo del marchio sul fondo della pagina) */}
                <div
                  className="
                  flex items-center w-full h-full transition-[padding,background-color,border-color] ease-in-out duration-300 box bg-transparent border-transparent shadow-none
                  group-[.top-bar--active]:box group-[.top-bar--active]:px-2
                  group-[.top-bar--active]:bg-transparent group-[.top-bar--active]:border-transparent group-[.top-bar--active]:bg-gradient-to-r group-[.top-bar--active]:from-theme-1 group-[.top-bar--active]:to-theme-2
                  dark:group-[.top-bar--active]:bg-pagina-scuro-alto dark:group-[.top-bar--active]:from-theme-1/30 dark:group-[.top-bar--active]:to-theme-1/30 dark:group-[.top-bar--active]:shadow-none
                "
                >
                  <div className="flex items-center gap-1 xl:hidden">
                    <IconButton
                      icona="PanelLeftClose"
                      etichetta="Apri/chiudi menu"
                      misura="lg"
                      suggerimento="bottom"
                      onClick={handleMenuToggle}
                      variante="su-scuro" className="rounded-full"
                    />
                    <IconButton
                      icona="Search"
                      etichetta="Ricerca veloce"
                      misura="lg"
                      suggerimento="bottom"
                      onClick={() => setQuickSearch(true)}
                      variante="su-scuro" className="rounded-full"
                    />
                  </div>
                  <div className="flex-1 block order-0 float-start min-w-0 px-2">
                    <SmartBreadcrumb light small startPage={startPage?.pathname} />
                  </div>
                  {/* Fino a 2xl (con il menu aperto la barra è stretta) la ricerca è larga quanto la sua casella,
                      accanto alle icone, e lascia il resto al breadcrumb; da 2xl torna al centro dello spazio libero */}
                  <div className="relative justify-center hidden xl:flex xl:flex-none xl:px-3 2xl:flex-1 2xl:px-0 flex-shrink-0">
                    <PulsanteRicercaVeloce onApri={() => setQuickSearch(true)} />
                  </div>
                  <QuickSearch
                    quickSearch={quickSearch}
                    setQuickSearch={setQuickSearch}
                  />

                  {/* END: Search */}
                  {/* BEGIN: Notification & User Menu */}
                  {/* Larghe quanto le icone: lo spazio che resta va al breadcrumb, che a 1280 altrimenti si tronca */}
                  <div className="flex items-center flex-none ml-auto">
                    <div className="flex items-center gap-1 ml-auto">
                      {/* Sul telefono il tema si sceglie dal menu dell'avatar: qui il posto serve a percorso e avatar */}
                      <SelettoreTema className="max-sm:hidden" />
                      <IconButton
                        icona={isFullScreen ? "Minimize" : "Expand"}
                        etichetta={isFullScreen ? "Esci da schermo intero" : "Schermo intero"}
                        misura="lg"
                        suggerimento="bottom"
                        // Non sul telefono: su iPhone lo schermo intero non c'è, e lo spazio serve all'avatar
                        variante="su-scuro" className="rounded-full max-sm:hidden"
                        onClick={() => {
                          if (isFullScreen) {
                            exitFullscreen();
                          } else {
                            requestFullscreen();
                          }
                        }}
                      />
                      {hasPermission(PERMISSIONS.SISTEMA.MANUTENZIONE) && (
                        <span className="relative inline-flex">
                          <IconButton
                            icona="Wrench"
                            etichetta="Avviso manutenzione"
                            misura="lg"
                            suggerimento="bottom"
                            onClick={() => {
                              setMaintenanceModalCaricato(true);
                              setMaintenanceModal(true);
                            }}
                            variante="su-scuro"
                            className={clsx(
                              "rounded-full",
                              avviso.data?.attivo &&
                                "text-warning dark:text-warning [&:hover:not(:disabled)]:text-warning [&:hover:not(:disabled)]:dark:text-warning"
                            )}
                          />
                          {/* Pallino dell'avviso attivo: fuori dal pulsante, che ha solo l'icona */}
                          {avviso.data?.attivo && (
                            <span aria-hidden="true" className="pointer-events-none absolute top-1 right-1 w-3 h-3 flex items-center justify-center">
                              <span className="block w-2 h-2 bg-warning border-2 border-white rounded-full shadow-lg"></span>
                            </span>
                          )}
                        </span>
                      )}
                      <span className="relative inline-flex">
                        <IconButton
                          icona="Bell"
                          etichetta={hasUnreadAttivita ? "Notifiche, ci sono attività non lette" : "Notifiche"}
                          misura="lg"
                          suggerimento="bottom"
                          onClick={() => setNotificationsPanel(true)}
                          variante="su-scuro" className="rounded-full"
                        />
                        {/* Pallino delle attività non lette: il nome del pulsante lo dice già */}
                        {hasUnreadAttivita && (
                          <span aria-hidden="true" className="pointer-events-none absolute top-1 right-1 w-3 h-3 flex items-center justify-center">
                            <span className="block w-2 h-2 bg-primary border-2 border-white rounded-full shadow-lg"></span>
                          </span>
                        )}
                      </span>
                    </div>
                    {/* Su mobile meno spazio prima dell'avatar: va al breadcrumb, che lì ha un'ottantina di pixel */}
                    <Menu className="ml-2 sm:ml-5">
                      <Menu.Button
                        as="button"
                        type="button"
                        aria-label="Menu utente"
                        className="overflow-hidden rounded-full w-9 h-9 border-2 border-white/15 image-fit"
                      >
                        <img
                          alt=""
                          src={user?.meta?.photo ? `data:image/png;base64,${user?.meta?.photo}` : userIcon}
                        />
                      </Menu.Button>
                      <Menu.Items className="w-56 text-sm text-slate-700">
                        {telefono && <SceltaTemaNelMenu />}
                        {user?.outsider == false && (
                          <>
                            <Menu.Item onClick={() => setSwitchAccount(true)}>
                              <Lucide icon="ToggleLeft" aria-hidden="true" className="w-4 h-4 mr-2" />
                              Cambia Account
                            </Menu.Item>
                            <Menu.Item onClick={() => startTransition(() => { navigate("profilo-utente?page=connected-services"); })}>
                              <Lucide icon="Settings" aria-hidden="true" className="w-4 h-4 mr-2" />
                              Servizi Connessi
                            </Menu.Item>
                            <Menu.Item onClick={() => startTransition(() => { navigate("profilo-utente?page=email-profilo-utente"); })}>
                              <Lucide icon="Inbox" aria-hidden="true" className="w-4 h-4 mr-2" />
                              Impostazioni Email
                            </Menu.Item>
                            <Menu.Item onClick={() => startTransition(() => { navigate("profilo-utente?page=security"); })}>
                              <Lucide icon="Lock" aria-hidden="true" className="w-4 h-4 mr-2" />
                              Reimposta Password
                            </Menu.Item>
                            <Menu.Divider />
                          </>
                        )}
                        <Menu.Item onClick={() => startTransition(() => { navigate("profilo-utente"); })}>
                          <Lucide icon="Users" aria-hidden="true" className="w-4 h-4 mr-2" />
                          Profilo Utente
                        </Menu.Item>
                        <Menu.Item onClick={() => startTransition(() => { navigate("hub"); })}>
                          <Lucide icon="SquareArrowRightExit" aria-hidden="true" className="w-4 h-4 mr-2" />
                          Torna al Hub
                        </Menu.Item>
                        <Menu.Item
                          onClick={() => mutationLogout.mutate()}
                          className="text-danger hover:bg-danger/10"
                        >
                          <Lucide icon="Power" aria-hidden="true" className="w-4 h-4 mr-2" />
                          Esci
                        </Menu.Item>
                      </Menu.Items>
                    </Menu>
                  </div>
                  <ActivitiesPanel
                    activitiesPanel={activitiesPanel}
                    setActivitiesPanel={setActivitiesPanel}
                  />
                  <NotificationsPanel
                    notificationsPanel={notificationsPanel}
                    setNotificationsPanel={setNotificationsPanel}
                  />
                  <SwitchAccount
                    switchAccount={switchAccount}
                    setSwitchAccount={setSwitchAccount}
                    currentUserId={user?.id as string}
                  />
                  {maintenanceModalCaricato && (
                    <Suspense fallback={null}>
                      <MaintenanceModal
                        open={maintenanceModal}
                        onClose={() => setMaintenanceModal(false)}
                        avvisoAttivo={avviso.data}
                      />
                    </Suspense>
                  )}
                  {/* END: Notification & User Menu */}
                </div>
              </div>
            </div>
          </div>
          <div
            className={clsx([
              "h-full transition-[margin] duration-200 pt-[54px] pb-16 relative z-10 group mode",
              menuCompresso ? "xl:ml-[76px]" : "xl:ml-[275px]",
              { "mode--light": !topBarActive },
            ])}
          >
            <IndicatoreNavigazione />
            {/* Un solo contenitore, con margini uguali ai due lati */}
            <div className="mt-16 px-4 sm:px-6 xl:px-8">
              {accessoConsentito ? <Outlet /> : <AccessoNegato />}
            </div>
          </div>
        </div>
      </ContextMenu>
    </SocketProvider>
  );
}

// L'accesso negato si mostra al posto della pagina, con il menu ancora disponibile.
const LayoutConMenu = (props: Record<string, never>) => (
  <DentroLayoutContext.Provider value={true}>
    <Layout {...props} />
  </DentroLayoutContext.Provider>
);
(LayoutConMenu as unknown as { mostraAccessoNegatoNelLayout: boolean }).mostraAccessoNegatoNelLayout = true;

export default withSessionCheck(LayoutConMenu);
