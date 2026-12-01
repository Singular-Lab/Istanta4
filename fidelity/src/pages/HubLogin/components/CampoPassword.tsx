import { FormInput } from "@/components/Base/Form";
import IconButton from "@/components/Base/IconButton";
import { forwardRef, useState } from "react";
import { twMerge } from "@/utils/twMerge";

type CampoPasswordProps = Omit<React.ComponentPropsWithoutRef<"input">, "type">;

/**
 * Campo password con il pulsante per mostrarla. Riceve id e attributi aria sul campo,
 * quindi si può usare dentro FormField come un FormInput.
 */
const CampoPassword = forwardRef<HTMLInputElement, CampoPasswordProps>(({ className, ...props }, ref) => {
  const [visibile, setVisibile] = useState(false);

  return (
    <div className="relative">
      <FormInput
        {...props}
        ref={ref}
        type={visibile ? "text" : "password"}
        // pr-12 in fondo: un px-* passato dall'esterno non deve coprire lo spazio del pulsante
        className={twMerge(className, "pr-12")}
      />
      <div className="absolute inset-y-0 right-0 flex items-center pr-2">
        <IconButton
          icona={visibile ? "EyeOff" : "Eye"}
          etichetta={visibile ? "Nascondi password" : "Mostra password"}
          misura="sm"
          onClick={() => setVisibile((prev) => !prev)}
        />
      </div>
    </div>
  );
});

CampoPassword.displayName = "CampoPassword";

export default CampoPassword;
