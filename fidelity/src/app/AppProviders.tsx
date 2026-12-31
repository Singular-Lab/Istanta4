import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import i18next from 'i18next';
import type { ReactNode } from 'react';
import { HelmetProvider } from 'react-helmet-async';
import { I18nextProvider } from 'react-i18next';
import { Provider } from 'react-redux';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ContextMenuProvider } from '../context/ContextMenuContext';
import { LoadingProvider } from '../context/LoadingContext';
import { NotificationProvider } from '../context/NotificationContext';
import { PermissionProvider } from '../context/PermissionContext';
import { TimelineProvider } from '../context/TimeLinePromoContext';
import { UserProvider } from '../context/UserContext';
import type { createAppStore } from '../stores/store';

interface AppProvidersProps {
  children: ReactNode;
  queryClient: QueryClient;
  store: ReturnType<typeof createAppStore>;
}

export function AppProviders({ children, queryClient, store }: AppProvidersProps) {
  return (
    <I18nextProvider i18n={i18next}>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <HelmetProvider>
            <Provider store={store}>
              <NotificationProvider>
                <UserProvider>
                  <PermissionProvider>
                    <ContextMenuProvider>
                      <TimelineProvider range={90}>
                        <LoadingProvider>{children}</LoadingProvider>
                      </TimelineProvider>
                    </ContextMenuProvider>
                  </PermissionProvider>
                </UserProvider>
              </NotificationProvider>
            </Provider>
          </HelmetProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </I18nextProvider>
  );
}
