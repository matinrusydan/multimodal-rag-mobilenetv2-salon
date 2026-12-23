import type { Service } from '@/data/services';
import { StackedServicesScroll } from './stacked-services-scroll';

export function FeaturedServices({ services }: { services?: Service[] }) {
  // The section picks four, featured first. Nothing to show beats outdated prices.
  return services?.length ? <StackedServicesScroll services={services} /> : null;
}
