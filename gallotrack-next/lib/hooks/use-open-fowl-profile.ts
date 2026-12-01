'use client';

import { useCallback } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useUI } from '@/lib/contexts/ui-context';
import type { FowlRecord } from '@/lib/types';

let profileOpener: HTMLElement | null = null;

export function focusFowlProfileOpener(): void {
  const opener = profileOpener;
  profileOpener = null;
  if (!opener) return;
  window.requestAnimationFrame(() => {
    if (opener.isConnected) opener.focus();
  });
}

/**
 * Opens the shared chicken profile modal and mirrors it in `?profile=<id>`.
 * Closing removes the parameter without leaving the current app route.
 */
export function useOpenFowlProfile() {
  const router = useRouter();
  const pathname = usePathname();
  const { setSelectedFowlForDetails } = useUI();

  const openFowlProfile = useCallback(
    (fowl: FowlRecord, opener?: HTMLElement) => {
      if (!profileOpener) {
        profileOpener =
          opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
      }
      setSelectedFowlForDetails(fowl);
      if (typeof window === 'undefined') return;
      const url = new URL(window.location.href);
      url.searchParams.set('profile', String(fowl.id));
      router.push(`${pathname}${url.search}`, { scroll: false });
    },
    [pathname, router, setSelectedFowlForDetails],
  );

  const closeFowlProfile = useCallback(() => {
    setSelectedFowlForDetails(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('profile');
      router.replace(`${pathname}${url.search}`, { scroll: false });
    }
    focusFowlProfileOpener();
  }, [pathname, router, setSelectedFowlForDetails]);

  return { openFowlProfile, closeFowlProfile };
}
