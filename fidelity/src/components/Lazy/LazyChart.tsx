import { ChartProps } from '@/components/Base/Chart';
import Skeleton from '@/components/Base/Skeleton';
import { Suspense, lazy } from 'react';

// Lazy loading del componente Chart
const Chart = lazy(() => import('@/components/Base/Chart'));

// Scheletro del grafico mentre si carica il modulo: il testo resta per gli screen reader
const ChartSkeleton = () => (
  <div role="status">
    <Skeleton className="h-64 rounded-card" />
    <span className="sr-only">Caricamento grafico...</span>
  </div>
);

// Wrapper con Suspense
const LazyChart = (props: ChartProps) => {
  return (
    <Suspense fallback={<ChartSkeleton />}>
      <Chart {...props} />
    </Suspense>
  );
};

export default LazyChart;
