import Lucide from "@/components/Base/Lucide";
import Spinner from "@/components/Base/Spinner";
import clsx from "clsx";
import type { HubServiceDTO } from "../../../../lib/types";

interface FeaturedServiceCardProps {
  service: HubServiceDTO;
  index: number;
  isLoading?: boolean;
  disableInteractions?: boolean;
  onClick: () => void;
}

const colorMap: Record<string, { gradient: string; text: string; iconBg: string; button: string }> = {
  primary: { gradient: "from-theme-1 to-theme-2 dark:to-theme-1/25", text: "text-white", iconBg: "bg-bianco/20", button: "bg-bianco/20 hover:bg-bianco/30" },
  info: { gradient: "from-info to-info/80", text: "text-white", iconBg: "bg-bianco/20", button: "bg-bianco/20 hover:bg-bianco/30" },
  success: { gradient: "from-success to-success/80", text: "text-white", iconBg: "bg-bianco/20", button: "bg-bianco/20 hover:bg-bianco/30" },
  warning: { gradient: "from-warning to-warning/80", text: "text-white", iconBg: "bg-bianco/20", button: "bg-bianco/20 hover:bg-bianco/30" },
  danger: { gradient: "from-danger to-danger/80", text: "text-white", iconBg: "bg-bianco/20", button: "bg-bianco/20 hover:bg-bianco/30" },
};

function isBase64Icon(icona: string): boolean {
  return icona?.startsWith("data:");
}

const FeaturedServiceCard: React.FC<FeaturedServiceCardProps> = ({
  service,
  index,
  isLoading = false,
  disableInteractions = false,
  onClick,
}) => {
  const isUnavailable = !service.attivo || service.in_manutenzione;
  const colors = !service.attivo
    ? {
        gradient: "from-ardesia-500 to-ardesia-600",
        text: "text-white",
        iconBg: "bg-bianco/15",
        button: "bg-bianco/10",
      }
    : service.in_manutenzione
      ? {
          gradient: "from-warning to-warning/80",
          text: "text-white",
          iconBg: "bg-bianco/20",
          button: "bg-bianco/15",
        }
      : colorMap[service.colore] || colorMap.primary;
  const isDisabled = isUnavailable || disableInteractions;
  const statusLabel = !service.attivo
    ? "Disattivo"
    : service.in_manutenzione
      ? "In manutenzione"
      : null;
  const footerLabel = !service.attivo
    ? "Servizio disattivato"
    : service.in_manutenzione
      ? "Temporaneamente non disponibile"
      : (service.tipo_url === "external" || service.tipo_url === "external_fico")
        ? "Apri servizio"
        : "Accedi ora";
  const footerIcon = !service.attivo
    ? "CircleOff"
    : service.in_manutenzione
      ? "Wrench"
      : (service.tipo_url === "external" || service.tipo_url === "external_fico")
        ? "ExternalLink"
        : "ArrowRight";

  return (
    // eslint-disable-next-line no-restricted-syntax -- tessera in evidenza su fondo a gradiente con aria-busy e ritardo d'animazione: CardAzione non li accetta
    <button
      type="button"
      onClick={onClick}
      disabled={isDisabled}
      aria-busy={isLoading}
      className={clsx(
        "w-full text-left rounded-card p-6 sm:p-8 relative overflow-hidden",
        "bg-gradient-to-br", colors.gradient,
        "shadow-card transition-[box-shadow,transform] duration-300",
        !isDisabled && "hover:shadow-overlay hover:scale-[1.01] hover:-translate-y-0.5",
        isLoading && "ring-2 ring-white/45",
        isDisabled && "opacity-70 cursor-not-allowed",
        "focus:outline-none focus:ring-2 focus:ring-white/40",
        "animate-fade-in-up"
      )}
      style={{ animationDelay: `${index * 100}ms`, animationFillMode: "both" }}
    >
      <div aria-hidden="true" className="absolute top-0 right-0 w-32 h-32 rounded-full bg-bianco/5 -translate-y-1/2 translate-x-1/3" />
      <div aria-hidden="true" className="absolute bottom-0 left-0 w-24 h-24 rounded-full bg-bianco/5 translate-y-1/2 -translate-x-1/3" />

      <div className="relative z-10">
        <div className="flex items-start justify-between mb-4">
          <div className={clsx("w-16 h-16 rounded-card flex items-center justify-center", colors.iconBg)}>
            {isBase64Icon(service.icona) ? (
              <img
                src={service.icona}
                alt={service.nome}
                className={clsx(
                  "w-9 h-9 object-contain brightness-0 invert",
                  isUnavailable && "opacity-80"
                )}
              />
            ) : (
              <Lucide
                icon={service.icona as any}
                aria-hidden="true"
                className={clsx("w-8 h-8 text-white", isUnavailable && "opacity-90")}
              />
            )}
          </div>

          {statusLabel && (
            <span className="px-3 py-1 text-xs font-semibold bg-bianco/20 text-white rounded-full backdrop-blur-sm">
              {statusLabel}
            </span>
          )}
        </div>

        <h3 className="title-section mb-2 text-white">
          {service.nome}
        </h3>
        <p className="text-white/80 text-sm leading-relaxed mb-5 line-clamp-2">
          {service.descrizione}
        </p>

        {isLoading ? (
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-control text-sm font-medium text-white bg-bianco/20">
            <Spinner size="sm" decorativo className="text-current" />
            Apertura servizio...
          </div>
        ) : (
          <div className={clsx(
            "inline-flex items-center gap-2 px-4 py-2 rounded-control text-sm font-medium text-white transition-colors",
            colors.button
          )}>
            {footerLabel}
            <Lucide
              icon={footerIcon as any}
              aria-hidden="true"
              className="w-4 h-4"
            />
          </div>
        )}
      </div>
    </button>
  );
};

export default FeaturedServiceCard;
