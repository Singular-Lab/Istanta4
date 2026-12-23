import Dropzone from "@/components/Base/Dropzone";
import { RigaEspandibile, useEspandibile } from "@/components/Base/Espandibile";
import { FormLabel } from "@/components/Base/Form";
import Lucide from "@/components/Base/Lucide";
import type { ReactNode } from "react";

interface SettingsSectionProps {
  title: string;
  children: ReactNode;
  defaultExpanded?: boolean;
}

/** Gruppo di impostazioni del pannello: un titolo che apre e chiude i suoi campi, separato da una riga. */
export function SettingsSection({ title, children, defaultExpanded = true }: SettingsSectionProps) {
  const { aperto, setAperto, idContenuto } = useEspandibile(defaultExpanded);

  return (
    <section className="border-t border-slate-200">
      <h3>
        <RigaEspandibile aperto={aperto} onCambia={setAperto} controlla={idContenuto} freccia="fine" className="rounded-control py-3">
          <span className="title-card">{title}</span>
        </RigaEspandibile>
      </h3>
      {aperto && (
        <div id={idContenuto} className="space-y-4 pb-5 pt-1">
          {children}
        </div>
      )}
    </section>
  );
}

interface FormFieldProps {
  label: string;
  children: ReactNode;
  helperText?: string;
  required?: boolean;
}

/** Etichetta, campo e aiuto del pannello delle impostazioni. */
export function FormField({ label, children, helperText, required = false }: FormFieldProps) {
  return (
    <div>
      <FormLabel>
        {label}
        {required && <span className="ml-1 text-danger">*</span>}
      </FormLabel>
      {children}
      {helperText && <p className="mt-1.5 text-xs text-slate-500">{helperText}</p>}
    </div>
  );
}

interface FileUploadAreaProps {
  onFileSelect: (file: File) => void;
  title: string;
  allowedTypes?: string;
  description?: string;
  /** Peso massimo, per esempio "5MB". */
  maxSize?: string;
}

/** Area in cui trascinare o scegliere un file, bassa quanto basta a stare in un pannello. */
export function FileUploadArea({ onFileSelect, title, allowedTypes = "image/*", description, maxSize = "10MB" }: FileUploadAreaProps) {
  const opzioni = {
    url: "#", // Il file si legge qui: niente invio al server
    maxFiles: 1,
    maxFilesize: parseInt(maxSize),
    acceptedFiles: allowedTypes,
    addRemoveLinks: false,
    dictDefaultMessage: "",
    autoProcessQueue: false,
    init(this: { on: (evento: string, gestore: (file: File) => void) => void; removeAllFiles: () => void }) {
      this.on("addedfile", (file) => {
        onFileSelect(file);
        this.removeAllFiles();
      });
    },
  };

  return (
    <Dropzone options={opzioni as unknown as React.ComponentProps<typeof Dropzone>["options"]} getRef={() => {}}>
      <span className="flex items-center gap-3 text-left">
        <Lucide icon="Upload" aria-hidden="true" className="h-5 w-5 flex-none text-slate-500" />
        <span>
          <span className="block text-sm font-medium text-slate-700">{title}</span>
          <span className="block text-xs text-slate-500">
            {description || "Trascina qui il file o clicca per selezionarlo"}. Massimo {maxSize}
          </span>
        </span>
      </span>
    </Dropzone>
  );
}
