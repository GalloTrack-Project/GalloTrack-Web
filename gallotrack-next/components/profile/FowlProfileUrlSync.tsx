'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, X } from 'lucide-react';
import { useAuthOptional } from '@/lib/contexts/auth-context';
import { useFowl } from '@/lib/contexts/fowl-context';
import { useUI } from '@/lib/contexts/ui-context';
import { useT } from '@/lib/i18n';
import { focusFowlProfileOpener } from '@/lib/hooks/use-open-fowl-profile';

type ProfileError = 'invalid' | 'unauthorized' | null;

export default function FowlProfileUrlSync() {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const auth = useAuthOptional();
  const authChecked = auth?.authChecked ?? true;
  const { fowls, loading } = useFowl();
  const { selectedFowlForDetails, setSelectedFowlForDetails } = useUI();
  const [graceExpired, setGraceExpired] = useState(false);
  const [error, setError] = useState<ProfileError>(null);
  const previousProfile = useRef<string | null>(null);

  const profileRaw = searchParams.get('profile');
  const profileId = Number(profileRaw);
  const profileIsNumeric =
    profileRaw !== null && profileRaw !== '' && Number.isInteger(profileId) && profileId > 0;
  const profileFowl = useMemo(
    () => (profileIsNumeric ? fowls.find((fowl) => fowl.id === profileId) : undefined),
    [fowls, profileId, profileIsNumeric],
  );

  const replaceWithoutProfile = React.useCallback(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete('profile');
    router.replace(`${pathname}${url.search}`, { scroll: false });
  }, [pathname, router]);

  useEffect(() => {
    if (profileRaw === null) return;
    const timer = window.setTimeout(() => setGraceExpired(true), 3000);
    return () => window.clearTimeout(timer);
  }, [profileRaw]);

  useEffect(() => {
    if (profileRaw === null) {
      const hadProfile = previousProfile.current !== null;
      previousProfile.current = null;
      if (hadProfile && selectedFowlForDetails) {
        setSelectedFowlForDetails(null);
        focusFowlProfileOpener();
      }
      return;
    }

    previousProfile.current = profileRaw;

    if (!profileIsNumeric) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- URL query is external state; this is not a render loop.
      setError('invalid');
      setSelectedFowlForDetails(null);
      replaceWithoutProfile();
      return;
    }

    if (profileFowl) {
      setError(null);
      if (selectedFowlForDetails?.id !== profileFowl.id) {
        setSelectedFowlForDetails(profileFowl);
      }
      return;
    }

    const registryReady = fowls.length > 0 || (!loading && authChecked && graceExpired);
    if (!registryReady) return;

    setError('unauthorized');
    setSelectedFowlForDetails(null);
    replaceWithoutProfile();
  }, [
    authChecked,
    fowls.length,
    graceExpired,
    loading,
    profileFowl,
    profileIsNumeric,
    profileRaw,
    replaceWithoutProfile,
    selectedFowlForDetails,
    setSelectedFowlForDetails,
  ]);

  if (!error) return null;

  return (
    <div
      role="alert"
      className="border-border bg-card text-foreground fixed top-20 right-4 left-4 z-[80] flex items-start gap-3 rounded-xl border p-4 shadow-2xl sm:left-auto sm:w-96"
    >
      <AlertTriangle className="text-warning mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-sm font-semibold">
        {error === 'unauthorized'
          ? t('errors.profileUnauthorized')
          : t('errors.profileInvalidLink')}
      </p>
      <button
        type="button"
        onClick={() => setError(null)}
        aria-label={t('common.close')}
        className="text-muted-foreground hover:bg-muted hover:text-foreground -m-2 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
