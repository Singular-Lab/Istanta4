// ----------------------------------------------
// COMPONENTI DI SUPPORTO AL DRAG&DROP

import IconButton from "@/components/Base/IconButton";

// ----------------------------------------------
const ActionButtons: React.FC<{
  onRemove: () => void;
  onLock?: () => void;
  onPolicy?: () => void;
  policyAttiva?: boolean;
  locked?: boolean;
}> = ({ onRemove, onLock, onPolicy, policyAttiva, locked }) => (
  <div className="absolute top-2 right-2 flex space-x-2">
    <IconButton
      icona="Trash2"
      etichetta="Rimuovi elemento"
      variante="danger"
      onClick={(e: React.MouseEvent<HTMLButtonElement>) => {
        e.stopPropagation();
        onRemove();
      }}
    />

    {onPolicy && (
      <IconButton
        icona={policyAttiva ? "Shield" : "ShieldOff"}
        etichetta="Policy di visualizzazione"
        variante="outline"
        premuto={!!policyAttiva}
        onClick={(e: React.MouseEvent<HTMLButtonElement>) => {
          e.stopPropagation();
          onPolicy();
        }}
      />
    )}
    {onLock && (
      <IconButton
        icona={locked ? "LockKeyhole" : "LockKeyholeOpen"}
        etichetta={locked ? "Sblocca elemento" : "Blocca elemento"}
        variante="outline"
        // Lo stato è già nell'etichetta: si evidenzia senza aria-pressed
        className={locked ? "bg-slate-100 text-slate-900 dark:bg-darkmode-400 dark:text-slate-100" : undefined}
        onClick={(e: React.MouseEvent<HTMLButtonElement>) => {
          e.stopPropagation();
          onLock();
        }}
      />
    )}
  </div>
);


export default ActionButtons;