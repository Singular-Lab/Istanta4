import { useMutation } from '@tanstack/react-query';
import Alert from '@/components/Base/Alert';
import ConfirmDialog from '@/components/Base/ConfirmDialog';
import { LavorazioneType } from '../types';

interface StartProcessingDialogProps {
    dialogOpen: boolean;
    setDialogOpen: (open: boolean) => void;
    lavorazione: LavorazioneType;
    mutationStartLavorazione: ReturnType<typeof useMutation>;
    idPromo: string;
    isManuale: boolean;
}

const StartProcessingDialog = ({ dialogOpen, setDialogOpen, lavorazione, mutationStartLavorazione, idPromo, isManuale }: StartProcessingDialogProps) => (
    <ConfirmDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Avvia lavorazione"
        icona="Zap"
        confirmVariant="primary"
        confirmLabel={mutationStartLavorazione.isPending ? 'Avvio...' : 'Avvia'}
        loading={mutationStartLavorazione.isPending}
        onConfirm={() => {
            setDialogOpen(false);
            mutationStartLavorazione.mutate({ idPromo });
        }}
        description={
            <div className="flex flex-col gap-3">
                <Alert variant="soft-primary">
                    Stai per avviare la lavorazione {isManuale ? 'manuale' : 'automatica'} per:
                    <div className="mt-1 font-semibold">
                        {lavorazione.nomeArea} - {lavorazione.nomeCanale}
                    </div>
                </Alert>
                <p>Questa azione non può essere annullata una volta confermata.</p>
                {!isManuale && (
                    <p className="text-xs text-slate-500">
                        Il kit predefinito non verrà eliminato.
                        Se si intende eliminare anche il kit design, è necessario farlo dalle impostazioni POP.
                    </p>
                )}
            </div>
        }
    />
);

export default StartProcessingDialog;
