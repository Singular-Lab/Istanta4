import { useMutation } from '@tanstack/react-query';
import Alert from '@/components/Base/Alert';
import ConfirmDialog from '@/components/Base/ConfirmDialog';
import { LavorazioneType } from '../types';

interface PubblicaKitRuntimeDialogProps {
    mutationPubblicaKitRuntime: ReturnType<typeof useMutation>;
    dialogOpen: boolean;
    setDialogOpen: (open: boolean) => void;
    lavorazione: LavorazioneType;
}

const PubblicaKitRuntimeDialog = ({ mutationPubblicaKitRuntime, dialogOpen, setDialogOpen, lavorazione }: PubblicaKitRuntimeDialogProps) => (
    <ConfirmDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Pubblica kit runtime"
        icona="FileCheck"
        confirmVariant="primary"
        confirmLabel="Pubblica"
        onConfirm={() => {
            setDialogOpen(false);
            mutationPubblicaKitRuntime.mutate(lavorazione.guidId);
        }}
        description={
            <div className="flex flex-col gap-3">
                <Alert variant="soft-info">
                    Stai per pubblicare il kit runtime per:
                    <div className="mt-1 font-semibold">
                        {lavorazione.nomeArea} - {lavorazione.nomeCanale}
                    </div>
                </Alert>
                <p>Questa azione non può essere annullata una volta confermata.</p>
            </div>
        }
    />
);

export default PubblicaKitRuntimeDialog;
