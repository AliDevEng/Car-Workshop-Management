'use client';

import { useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { clearRecentSearches } from '@/lib/admin/recent-searches';
import { adminLoginUrl } from '@/lib/admin/return-to';

export function AuthEvents() {
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

  useEffect(() => {
    function handleUnauthorized(): void {
      queryClient.clear();
      clearRecentSearches(window.localStorage);
      const query = searchParams.toString();
      const currentPath = query === '' ? pathname : `${pathname}?${query}`;
      router.replace(adminLoginUrl(currentPath));
    }

    window.addEventListener('mrauto:unauthorized', handleUnauthorized);
    return () => {
      window.removeEventListener('mrauto:unauthorized', handleUnauthorized);
    };
  }, [pathname, queryClient, router, searchParams]);

  return null;
}
