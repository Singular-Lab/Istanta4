import { useMutation } from '@tanstack/react-query';
import Alert from '@/components/Base/Alert';
import ConfirmDialog from '@/components/Base/ConfirmDialog';
import { LavorazioneType } from '../types';

interface StartRevisionDialogProps {
    mutationAvvioRevisione: ReturnType<typeof useMutation>;
    dialogOpen: boolean;
    setDialogOpen: (open: boolean) => void;
    lavorazione: LavorazioneType;
}

const StartRevisionDialog = ({ mutationAvvioRevisione, dialogOpen, setDialogOpen, lavorazione }: StartRevisionDialogProps) => (
    <ConfirmDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Sottoponi a revisione"
        icona="FileCheck"
        confirmVariant="primary"
        confirmLabel="Sottoponi a revisione"
        onConfirm={() => {
            setDialogOpen(false);
            mutationAvvioRevisione.mutate(lavorazione.guidId);
        }}
        description={
            <div className="flex flex-col gap-3">
                <Alert variant="soft-info">
                    Stai per avviare la revisione per:
                    <div className="mt-1 font-semibold">
                        {lavorazione.nomeArea} - {lavorazione.nomeCanale}
                    </div>
                </Alert>
                <p>Questa azione non può essere annullata una volta confermata.</p>
                <p className="text-xs text-slate-500">
                    La revisione permetterà di verificare e approvare i file caricati.
                </p>
            </div>
        }
    />
);

export default StartRevisionDialog;
