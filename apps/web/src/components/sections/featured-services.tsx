import type { Service } from '@/data/services';
import { StackedServicesScroll } from './stacked-services-scroll';

export function FeaturedServices({ services }: { services?: Service[] }) {
  let topServices: Service[] | undefined;

  if (services && services.length > 0) {
    const featured: Service[] = [];
    const others: Service[] = [];
    for (const service of services) {
      if (service.isFeatured) {
        featured.push(service);
      } else {
        others.push(service);
      }
    }
    topServices = [...featured, ...others].slice(0, 4);
  }

  return <StackedServicesScroll services={topServices} />;
}
