'use client';

import { ExternalLinkIcon, Link2Icon } from 'lucide-react';
import { buildPartnerUrl } from 'shared';
import { QueryError } from '@/components/admin/query-error';
import { EmptyState, TableSkeleton } from '@/components/admin/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { usePartnerLinks } from '@/lib/api/partner-links';

/** Links stored as data that take a registration number (§7.2). */
export function VehiclePartnerLinks({
  registrationNumber,
}: {
  readonly registrationNumber: string;
}) {
  const query = usePartnerLinks({ isActive: true });
  const links = query.data?.data.filter(
    (link) => link.placeholderType === 'REGNR',
  );
  return (
    <Card className="rounded-soft">
      <CardHeader>
        <CardTitle>Partnerlänkar</CardTitle>
      </CardHeader>
      <CardContent>
        {links === undefined ? (
          query.error === null ? (
            <TableSkeleton rows={1} columns={2} />
          ) : (
            <QueryError
              error={query.error}
              fallback="Partnerlänkarna kunde inte visas."
              onRetry={() => {
                void query.refetch();
              }}
            />
          )
        ) : links.length === 0 ? (
          <EmptyState
            inline
            icon={Link2Icon}
            message="Inga partnerlänkar är konfigurerade än."
          />
        ) : (
          <div className="flex flex-wrap gap-2">
            {links.map((link) => (
              <Button
                key={link.id}
                asChild
                variant="secondary"
                size="lg"
                className="text-sm"
              >
                <a
                  href={buildPartnerUrl(link, registrationNumber)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {link.name}
                  <ExternalLinkIcon aria-hidden="true" />
                </a>
              </Button>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
