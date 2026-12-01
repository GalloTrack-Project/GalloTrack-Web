'use client';
import React, { useEffect, useRef, useState } from 'react';
import RegistryPageHeader from '@/components/registry/RegistryPageHeader';
import { useFowl } from '@/lib/contexts/fowl-context';
import { useUI } from '@/lib/contexts/ui-context';
import { useAuthOptional } from '@/lib/contexts/auth-context';
import type { ProfilingSubTab } from '@/lib/types';
import { useRouter } from 'next/navigation';
import EncodeForm from '@/components/profiling/EncodeForm';
import FowlLists from '@/components/profiling/FowlLists';
import MatchLogsView from '@/components/match/MatchLogsView';
import RegistryNav from '@/components/profiling/RegistryNav';

import BreedsPage from '@/app/(dashboard)/breeds/page';
import { useBreedsView } from '@/lib/hooks/use-breeds-view';
import { useOpenFowlProfile } from '@/lib/hooks/use-open-fowl-profile';
import { toastMessage } from '@/lib/toast-bus';
import { SIRE_MATERIAL_MOVED_MESSAGE } from '@/lib/registry-labels';
import { useT } from '@/lib/i18n';

export default function ProfilingPage() {
  const { t } = useT();
  const fowl = useFowl();
  const ui = useUI();
  const router = useRouter();
  const { openFowlProfile } = useOpenFowlProfile();

  const {
    fowls,
    registrationType,
    setRegistrationType,
    registryLists,
    registryCounts,
    matchHistory,
    newName,
    setNewName,
    newBreed,
    setNewBreed,
    newGender,
    setNewGender,
    newColor,
    setNewColor,
    newBehaviorTrait,
    setNewBehaviorTrait,
    newBirthdate,
    handleNewBirthdateChange,
    age,
    handleAgeChange,
    newGrowthStage,
    setNewGrowthStage,
    height,
    setHeight,
    weight,
    setWeight,
    newLegColor,
    setNewLegColor,
    availableLegColors,
    customLegColorNames,
    deleteCustomLegColor,
    legColorQuery,
    setLegColorQuery,
    legColorOpen,
    setLegColorOpen,
    sireName,
    setSireName,
    damName,
    setDamName,
    birdCode,
    setBirdCode,
    suggestedBirdCode,
    previewBloodlineStats,
    wingBand,
    setWingBand,
    newDeclaredComposition,
    setNewDeclaredComposition,
    selectedImage,
    setSelectedImage,
    imagePreview,
    setImagePreview,
    strainQuery,
    setStrainQuery,
    strainOpen,
    setStrainOpen,
    availableStrains,
    customStrainNames,
    deleteCustomStrain,
    selectedStrains,
    addStrain,
    removeStrain,
    refreshStrains,
    loading,
    uploadingImage,
    nextNodeId,
    dataCompleteness,
    validationPassed,
    bloodlineVerified,
    computedBloodlinePct,
    offspringGenInfo,
    sireGenInfo,
    damGenInfo,
    sireGen,
    damGen,
    handleAddFowl,
    handleOpenEditModal,
    handleSetActiveStatus,

    generationPurity,
    autoCalcAge,
    getAutoCalcAge,
    saveCreateDraft,
    restoreCreateDraft,
    clearCreateDraft,
    resetCreateForm,
    saveEditDraft,
    selectCreatedBreed,
  } = fowl;

  const profilingSubTab = ui.profilingSubTab;
  const setProfilingSubTab = ui.setProfilingSubTab;
  const { breedsViewOpen, openBreeds, closeBreeds } = useBreedsView();
  const auth = useAuthOptional();
  const canCreateBreeds =
    !auth || !auth.authChecked || (Boolean(auth.currentUserId) && auth.userActive);

  // Handle redirect from legacy ?tab=sire-material or ?tab=sireMaterial
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const rawTab = params.get('tab');
    if (rawTab === 'sire-material' || rawTab === 'sireMaterial') {
      params.set('tab', 'offspring');
      params.set('class', 'breeding-stock');
      const newSearch = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}?${newSearch}`);
      toastMessage(SIRE_MATERIAL_MOVED_MESSAGE, 'info');
    }
  }, []);

  const [listTab, setListTab] = useState<ProfilingSubTab>('males');
  const [formOpen, setFormOpen] = useState(false);
  const urlReadyRef = useRef(false);

  const applyRegistryUrl = React.useCallback(() => {
    const params = new URLSearchParams(window.location.search);
    const legacyTab = params.get('tab');
    let tab = legacyTab;
    let view = params.get('view');
    let needsReplace = false;

    if (tab === 'form') {
      view = 'register';
      tab = 'cocks';
      needsReplace = true;
    } else if (tab === 'males') {
      tab = 'cocks';
      needsReplace = true;
    } else if (tab === 'females') {
      tab = 'hens';
      needsReplace = true;
    } else if (tab === 'matchForm') {
      tab = 'logs';
      needsReplace = true;
    } else if (tab === 'sire-material' || tab === 'sireMaterial') {
      tab = 'offspring';
      needsReplace = true;
    }

    if (tab !== 'cocks' && tab !== 'hens' && tab !== 'offspring' && tab !== 'logs') {
      tab = 'cocks';
      needsReplace = true;
    }

    const nextListTab: ProfilingSubTab =
      tab === 'hens'
        ? 'females'
        : tab === 'offspring'
          ? 'offspring'
          : tab === 'logs'
            ? 'matchForm'
            : 'males';
    const nextFormOpen = view === 'register';
    setListTab(nextListTab);
    setFormOpen(nextFormOpen);
    setProfilingSubTab(nextListTab);

    if (needsReplace) {
      params.set('tab', tab);
      if (nextFormOpen) params.set('view', 'register');
      else params.delete('view');
      const qs = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
    } else if (nextFormOpen && params.get('view') !== 'register') {
      params.set('view', 'register');
      const qs = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}?${qs}`);
    }
  }, [setProfilingSubTab]);

  useEffect(() => {
    applyRegistryUrl();
    urlReadyRef.current = true;
    const onPop = () => applyRegistryUrl();
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [applyRegistryUrl]);

  useEffect(() => {
    if (!urlReadyRef.current) return;
    if (profilingSubTab === 'form') {
      setProfilingSubTab(listTab);
      setFormOpen(true);
      const params = new URLSearchParams(window.location.search);
      params.set(
        'tab',
        listTab === 'females' ? 'hens' : listTab === 'matchForm' ? 'logs' : listTab,
      );
      params.set('view', 'register');
      router.push(`${window.location.pathname}?${params.toString()}`, { scroll: false });
    }
  }, [profilingSubTab, listTab, setProfilingSubTab, router]);

  const formViewActive = formOpen && !breedsViewOpen;
  const currentListTab =
    profilingSubTab === 'males' ||
    profilingSubTab === 'females' ||
    profilingSubTab === 'archived' ||
    profilingSubTab === 'deceased' ||
    profilingSubTab === 'offspring'
      ? profilingSubTab
      : null;

  const registryUrlTab = (tab: ProfilingSubTab) =>
    tab === 'females' ? 'hens' : tab === 'matchForm' ? 'logs' : tab === 'males' ? 'cocks' : tab;

  const registryHref = (tab: ProfilingSubTab, form: boolean) => {
    const params = new URLSearchParams(window.location.search);
    params.set('tab', registryUrlTab(tab));
    if (form) params.set('view', 'register');
    else params.delete('view');
    return `${window.location.pathname}?${params.toString()}`;
  };

  const openRegistration = () => {
    const origin = listTab === 'form' ? 'males' : listTab;
    setListTab(origin);
    setFormOpen(true);
    setProfilingSubTab(origin);
    router.push(registryHref(origin, true), { scroll: false });
  };

  const closeRegistration = () => {
    setFormOpen(false);
    const origin = listTab === 'form' ? 'males' : listTab;
    setProfilingSubTab(origin);
    router.replace(registryHref(origin, false), { scroll: false });
  };
  const breedsFromForm = Boolean(ui.breedFlow) || Boolean(ui.editingFowl) || formViewActive;
  const breedsBackLabel = breedsFromForm
    ? t('registry.backToRegistration')
    : t('registry.backToRegistry');

  useEffect(() => {
    if (!breedsViewOpen && ui.breedFlow) ui.setBreedFlow(null);
  }, [breedsViewOpen, ui.breedFlow, ui.setBreedFlow]);

  const handleBackFromBreeds = () => {
    ui.setBreedFlow(null);
    closeBreeds();
  };

  const handleAddBreedsFromForm = () => {
    saveCreateDraft();
    ui.setBreedFlow({ target: { kind: 'create' }, autoOpenAddForm: true });
    openBreeds();
  };

  const handleOpenBreedsHeader = () => {
    if (breedsViewOpen) {
      handleBackFromBreeds();
      return;
    }
    if (ui.editingFowl) saveEditDraft(ui.editingFowl.id);
    else if (formViewActive) saveCreateDraft();
    ui.setBreedFlow(null);
    openBreeds();
  };

  const handleBreedCreated = (name: string) => {
    const flow = ui.breedFlow;
    if (!flow) return;

    let selected = false;
    if (flow.target.kind === 'create') {
      selectCreatedBreed(flow.target, name);
      selected = true;
    } else if (ui.editingFowl && String(ui.editingFowl.id) === String(flow.target.fowlId)) {
      selectCreatedBreed(flow.target, name);
      selected = true;
    }

    toastMessage(
      selected ? t('registry.breedAddedSelected') : t('registry.breedCreated', { name }),
      'success',
    );
    ui.setBreedFlow(null);
    closeBreeds();
  };

  const handleCancelRegistration = () => {
    clearCreateDraft();
    resetCreateForm();
    ui.setBreedFlow(null);
    closeRegistration();
  };

  const handleBackToRegistry = () => {
    const dirty = Boolean(
      newName.trim() ||
        newBreed.trim() ||
        newGender.trim() ||
        newBirthdate.trim() ||
        birdCode.trim() ||
        wingBand.trim() ||
        sireName.trim() ||
        damName.trim() ||
        newColor.trim() ||
        selectedStrains.length ||
        selectedImage,
    );
    if (dirty && !window.confirm(t('registry.discardChangesPrompt'))) return;
    handleCancelRegistration();
  };

  useEffect(() => {
    if (!formViewActive) return;
    const previous = document.title;
    document.title = 'Register chicken - GalloTrack';
    return () => {
      document.title = previous;
    };
  }, [formViewActive]);

  const selectProfilingTab = (tab: ProfilingSubTab) => {
    if (breedsViewOpen) handleBackFromBreeds();
    setFormOpen(false);
    setListTab(tab);
    setProfilingSubTab(tab);
    router.replace(registryHref(tab, false), { scroll: false });
  };

  return (
    <div className="space-y-5">
      <RegistryPageHeader
        onOpenBreeds={handleOpenBreedsHeader}
        onRegister={openRegistration}
        onBackToRegistry={handleBackToRegistry}
        registerActive={formViewActive}
      />

      {!formViewActive && <div className="relative z-10 -mt-2 px-1 sm:px-2">
        <RegistryNav
          currentTab={formViewActive ? listTab : profilingSubTab}
          onSelectTab={selectProfilingTab}
          counts={{
            males: registryCounts.breedingMales,
            females: registryCounts.breedingFemales,
            offspring: registryCounts.nonBreeding,
            sireMaterial: registryCounts.sireMaterial,
          }}
        />
      </div>}

      {!breedsViewOpen && formViewActive && (
        <EncodeForm
          fowls={fowls}
          registrationType={registrationType}
          setRegistrationType={setRegistrationType}
          onAddBreeds={handleAddBreedsFromForm}
          canCreateBreed={canCreateBreeds}
          restoreDraft={restoreCreateDraft}
          onCancel={handleCancelRegistration}
          newName={newName}
          setNewName={setNewName}
          newBreed={newBreed}
          setNewBreed={setNewBreed}
          newGender={newGender}
          setNewGender={setNewGender}
          newColor={newColor}
          setNewColor={setNewColor}
          newBehaviorTrait={newBehaviorTrait}
          setNewBehaviorTrait={setNewBehaviorTrait}
          newBirthdate={newBirthdate}
          handleNewBirthdateChange={handleNewBirthdateChange}
          age={age}
          handleAgeChange={handleAgeChange}
          newGrowthStage={newGrowthStage}
          setNewGrowthStage={setNewGrowthStage}
          height={height}
          setHeight={setHeight}
          weight={weight}
          setWeight={setWeight}
          newLegColor={newLegColor}
          setNewLegColor={setNewLegColor}
          availableLegColors={availableLegColors}
          customLegColorNames={customLegColorNames}
          deleteCustomLegColor={deleteCustomLegColor}
          legColorQuery={legColorQuery}
          setLegColorQuery={setLegColorQuery}
          legColorOpen={legColorOpen}
          setLegColorOpen={setLegColorOpen}
          sireName={sireName}
          setSireName={setSireName}
          damName={damName}
          setDamName={setDamName}
          birdCode={birdCode}
          setBirdCode={setBirdCode}
          wingBand={wingBand}
          setWingBand={setWingBand}
          newDeclaredComposition={newDeclaredComposition}
          setNewDeclaredComposition={setNewDeclaredComposition}
          suggestedBirdCode={suggestedBirdCode}
          previewBloodlineStats={previewBloodlineStats}
          selectedImage={selectedImage}
          setSelectedImage={setSelectedImage}
          imagePreview={imagePreview}
          setImagePreview={setImagePreview}
          strainQuery={strainQuery}
          setStrainQuery={setStrainQuery}
          strainOpen={strainOpen}
          setStrainOpen={setStrainOpen}
          availableStrains={availableStrains}
          selectedStrains={selectedStrains}
          addStrain={addStrain}
          removeStrain={removeStrain}
          refreshStrains={refreshStrains}
          loading={loading}
          uploadingImage={uploadingImage}
          nextNodeId={nextNodeId}
          dataCompleteness={dataCompleteness}
          validationPassed={validationPassed}
          bloodlineVerified={bloodlineVerified}
          computedBloodlinePct={computedBloodlinePct}
          offspringGenInfo={offspringGenInfo}
          sireGenInfo={sireGenInfo}
          damGenInfo={damGenInfo}
          sireGen={sireGen}
          damGen={damGen}
          generationPurity={generationPurity}
          handleAddFowl={handleAddFowl}
          autoCalcAge={autoCalcAge}
          getAutoCalcAge={getAutoCalcAge}
        />
      )}

      {!breedsViewOpen && !formViewActive && currentListTab && (
        <FowlLists
          tab={currentListTab}
          fowls={fowls}
          matchHistory={matchHistory}
          loading={loading}
          query={ui.registrySearch}
          setQuery={ui.setRegistrySearch}
          sortKey={ui.registrySortBy[currentListTab] ?? 'identifier'}
          onSortChange={(k) => ui.setRegistrySort(currentListTab, k)}
          setProfilingSubTab={setProfilingSubTab}
          onGoToInventory={() => router.push('/catalog')}
          handleOpenEditModal={handleOpenEditModal}
          handleSetActiveStatus={handleSetActiveStatus}
          setSelectedFowlForDetails={openFowlProfile}
          setSelectedFowlForArchive={ui.setSelectedFowlForArchive}
          setSelectedFowlForDeceased={ui.setSelectedFowlForDeceased}
        />
      )}

      {!breedsViewOpen && !formViewActive && profilingSubTab === 'matchForm' && <MatchLogsView />}

      {breedsViewOpen && (
        <BreedsPage
          onBack={handleBackFromBreeds}
          backLabel={breedsBackLabel}
          autoOpenAddForm={Boolean(ui.breedFlow?.autoOpenAddForm)}
          canCreate={canCreateBreeds}
          onBreedCreated={ui.breedFlow ? handleBreedCreated : undefined}
        />
      )}
    </div>
  );
}
