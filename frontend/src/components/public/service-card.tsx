import { ArrowUpRight } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import type { Service } from '@/lib/public/services';

export function ServiceCard({ service }: { readonly service: Service }) {
  return (
    <article className="service-card">
      <div className="service-card-media">
        <Image
          src={service.image.src}
          alt={service.image.alt}
          fill
          sizes="(max-width: 639px) 94vw, (max-width: 999px) 46vw, 32vw"
          className="object-cover"
        />
      </div>
      <div className="service-card-body">
        <p className="service-price">{service.fromPrice}</p>
        <h2>
          <Link
            href={`/tjanster/${service.slug}`}
            className="stretched-link"
            aria-label={`Läs mer om ${service.name}`}
          >
            {service.name}
            <ArrowUpRight aria-hidden="true" />
          </Link>
        </h2>
        <p>{service.shortDescription}</p>
      </div>
    </article>
  );
}
