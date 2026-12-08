import type { Service } from '@/data/services';
import { StackedServicesScroll } from './stacked-services-scroll';

export function FeaturedServices({ services }: { services?: Service[] }) {
  return <StackedServicesScroll services={services} />;
}
