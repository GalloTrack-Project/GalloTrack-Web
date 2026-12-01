'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';

/**
 * Legacy full-page profile URL. Keep the route reachable for old links, but
 * open the shared modal on Chicken Inventory instead of rendering a second
 * profile implementation.
 */
export default function ChickenProfileRedirectPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const rawId = params?.id ?? '';

  useEffect(() => {
    const destination = rawId
      ? `/catalog?profile=${encodeURIComponent(rawId)}`
      : '/catalog';
    router.replace(destination);
  }, [rawId, router]);

  return null;
}
