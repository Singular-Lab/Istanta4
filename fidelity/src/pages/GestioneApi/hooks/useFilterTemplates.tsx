import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRevalidator } from "react-router-dom";
import { ServerCall } from "../../../../lib/server_call";
import { useNotification } from "../../../context/NotificationContext";
import type { FilterCondition } from "../types";

// Payload per la creazione (formato camelCase atteso dal backend)
interface CreateFilterTemplatePayload {
  nome: string;
  slug: string;
  descrizione?: string;
  mode: 'refs' | 'refs-html' | 'files';
  renderType?: 'grid' | 'carousel' | 'list';
  templateIds?: string[];
  exportIds?: string[];
  filters: FilterCondition[][];
  autoScroll?: boolean;
  scrollSpeed?: number;
  showIndicators?: boolean;
  showNavButtons?: boolean;
}

// Payload per l'aggiornamento (formato camelCase atteso dal backend)
interface UpdateFilterTemplatePayload extends Partial<CreateFilterTemplatePayload> {
  id: string;
  is_active?: boolean;
}

interface RestoreFilterTemplatePayload {
  slug: string;
  version: number;
}

// Rotte della sessione: niente x-api-key (il server non restituisce più la chiave)
// e il token CSRF lo aggiunge ServerCall.
export function useFilterTemplates() {
  const queryClient = useQueryClient();
  const { showNotification } = useNotification();
  const { revalidate } = useRevalidator();

  // Create mutation
  const createMutation = useMutation({
    mutationFn: async (payload: CreateFilterTemplatePayload) => {
      return ServerCall.post('/external/filter-templates', payload, false);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['filter-templates'] });
      revalidate();
      showNotification({ titolo: "Template creato con successo" }, { variant: "success" });
    },
    onError: (error: any) => {
      showNotification({ titolo: "Errore durante la creazione", dettaglio: error?.message || 'Errore sconosciuto' }, { variant: "error" });
      throw error;
    }
  });

  // Update mutation
  const updateMutation = useMutation({
    mutationFn: async ({ id, ...payload }: UpdateFilterTemplatePayload) => {
      return ServerCall.put(`/external/filter-templates/${id}`, payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['filter-templates'] });
      revalidate();
      showNotification({ titolo: "Template aggiornato con successo" }, { variant: "success" });
    },
    onError: (error: any) => {
      showNotification({ titolo: "Errore durante l'aggiornamento", dettaglio: error?.message || 'Errore sconosciuto' }, { variant: "error" });
      throw error;
    }
  });

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      return ServerCall.delete(`/external/filter-templates/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['filter-templates'] });
      revalidate();
      showNotification({ titolo: "Template eliminato con successo" }, { variant: "success" });
    },
    onError: (error: any) => {
      showNotification({ titolo: "Errore durante l'eliminazione", dettaglio: error?.message || 'Errore sconosciuto' }, { variant: "error" });
      throw error;
    }
  });

  // Restore mutation
  const restoreMutation = useMutation({
    mutationFn: async ({ slug, version }: RestoreFilterTemplatePayload) => {
      return ServerCall.post(`/external/filter-templates/slug/${slug}/restore`, {
        target_version: version
      }, false);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['filter-templates'] });
      revalidate();
      showNotification({ titolo: "Versione ripristinata con successo" }, { variant: "success" });
    },
    onError: (error: any) => {
      showNotification({ titolo: "Errore durante il ripristino", dettaglio: error?.message || 'Errore sconosciuto' }, { variant: "error" });
      throw error;
    }
  });

  return {
    create: createMutation,
    update: updateMutation,
    deleteTemplate: deleteMutation,
    restore: restoreMutation,
    isCreating: createMutation.isPending,
    isUpdating: updateMutation.isPending,
    isDeleting: deleteMutation.isPending,
    isRestoring: restoreMutation.isPending
  };
}
