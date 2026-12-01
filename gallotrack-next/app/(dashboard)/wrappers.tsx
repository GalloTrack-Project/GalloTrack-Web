'use client';
import React from 'react';
import DashboardPage from '@/components/DashboardPage';
import ProfilingPage from '@/components/ProfilingPage';
import MarketplacePage from '@/components/MarketplacePage';
import LineageDirectory from '@/components/LineageDirectory';
import BreedingHub from '@/components/BreedingHub';
import Modals from '@/components/Modals';
import { useFowl } from '@/lib/contexts/fowl-context';
import { useUI } from '@/lib/contexts/ui-context';
import { useAuth } from '@/lib/contexts/auth-context';
import { useRouter } from 'next/navigation';
import { useBreedsView } from '@/lib/hooks/use-breeds-view';
import { useOpenFowlProfile } from '@/lib/hooks/use-open-fowl-profile';
import FowlProfileUrlSync from '@/components/profile/FowlProfileUrlSync';

export function DashboardPageWrapper() {
  return <DashboardPage />;
}

export function ProfilingPageWrapper() {
  return <ProfilingPage />;
}

export function MarketplacePageWrapper() {
  const fowl = useFowl();
  const ui = useUI();
  const router = useRouter();
  const { isAdmin } = useAuth();
  const { openFowlProfile } = useOpenFowlProfile();

  const navigate = (page: string, subTab?: string) => {
    if (subTab) ui.setProfilingSubTab(subTab as never);
    router.push(`/${page}`);
  };

  return (
    <MarketplacePage
      fowls={fowl.fowls}
      matchHistory={fowl.matchHistory}
      search={fowl.search}
      setSearch={fowl.setSearch}
      debouncedSearch={fowl.debouncedSearch}
      genderFilter={ui.inventoryGenderFilter}
      setGenderFilter={ui.setInventoryGenderFilter}
      statusFilter={ui.inventoryStatusFilter}
      setStatusFilter={ui.setInventoryStatusFilter}
      setCurrentPage={(v: string) => navigate(v)}
      setProfilingSubTab={(v: string) => ui.setProfilingSubTab(v as never)}
      onRestore={(id) => fowl.handleRestoreFowlOnly(id)}
      canRestoreDeceased={isAdmin}
      setSelectedFowlForDetails={openFowlProfile}
    />
  );
}

export function LineageDirectoryWrapper() {
  const fowl = useFowl();
  const { openFowlProfile } = useOpenFowlProfile();
  return (
    <LineageDirectory
      fowls={fowl.fowls}
      matchHistory={fowl.matchHistory}
      pairingAnalytics={fowl.pairingAnalytics}
      search={fowl.search}
      setSearch={fowl.setSearch}
      debouncedSearch={fowl.debouncedSearch}
      setSelectedFowlForDetails={openFowlProfile}
    />
  );
}

export function BreedingHubWrapper() {
  const fowl = useFowl();
  const { openFowlProfile } = useOpenFowlProfile();
  return (
    <BreedingHub
      fowls={fowl.fowls}
      matchHistory={fowl.matchHistory}
      pairingAnalytics={fowl.pairingAnalytics}
      setSelectedFowlForDetails={openFowlProfile}
    />
  );
}

export function ModalsWrapper() {
  const store = useFowl();
  const ui = useUI();
  const { breedsViewOpen, openBreeds } = useBreedsView();
  const { closeFowlProfile, openFowlProfile } = useOpenFowlProfile();

  const handleFowlDetailsChange = (fowl: typeof ui.selectedFowlForDetails) => {
    if (fowl) openFowlProfile(fowl);
    else closeFowlProfile();
  };

  const handleAddBreedsFromEdit = () => {
    if (!ui.editingFowl) return;
    store.saveEditDraft(ui.editingFowl.id);
    ui.setBreedFlow({
      target: { kind: 'edit', fowlId: ui.editingFowl.id },
      autoOpenAddForm: true,
    });
    openBreeds();
  };

  const {
    currentUserId,
    authChecked,
    userActive,
    handleLogout,
    handleSendResetLink,
    forgotEmail,
    setForgotEmail,
    forgotLoading,
    forgotSent,
    forgotError,
    setForgotSent,
  } = useAuth();
  const canCreateBreed = !authChecked || (Boolean(currentUserId) && userActive);
  return (
    <>
      <FowlProfileUrlSync />
    <Modals
      selectedFowlForDetails={ui.selectedFowlForDetails}
        setSelectedFowlForDetails={handleFowlDetailsChange}
      selectedFowlForDeceased={ui.selectedFowlForDeceased}
      setSelectedFowlForDeceased={ui.setSelectedFowlForDeceased}
      handleMarkFowlDeceased={store.handleMarkFowlDeceased}
      deathReasonInput={store.deathReasonInput}
      setDeathReasonInput={store.setDeathReasonInput}
      deathReasonNote={store.deathReasonNote}
      setDeathReasonNote={store.setDeathReasonNote}
      selectedFowlForArchive={ui.selectedFowlForArchive}
      setSelectedFowlForArchive={ui.setSelectedFowlForArchive}
      handleArchiveFowlWithReason={store.handleArchiveFowlWithReason}
      archiveReasonInput={store.archiveReasonInput}
      setArchiveReasonInput={store.setArchiveReasonInput}
      archiveReasonNote={store.archiveReasonNote}
      setArchiveReasonNote={store.setArchiveReasonNote}
      pendingPermanentDelete={ui.pendingPermanentDelete}
      setPendingPermanentDelete={ui.setPendingPermanentDelete}
      handlePermanentDelete={store.handlePermanentDelete}
      permanentDeleting={ui.permanentDeleting}
      editingFowl={breedsViewOpen ? null : ui.editingFowl}
      setEditingFowl={ui.setEditingFowl}
      handleUpdateFowl={store.handleUpdateFowl}
      onAddBreeds={handleAddBreedsFromEdit}
      canCreateBreed={canCreateBreed}
      refreshStrains={store.refreshStrains}
      restoreEditDraft={store.restoreEditDraft}
      clearEditDraft={store.clearEditDraft}
      showLogoutModal={ui.showLogoutModal}
      setShowLogoutModal={ui.setShowLogoutModal}
      handleLogout={handleLogout}
      showForgotPasswordModal={ui.showForgotPasswordModal}
      setShowForgotPasswordModal={(v: boolean) => {
        ui.setShowForgotPasswordModal(v);
        if (!v) setForgotSent(false);
      }}
      handleSendResetLink={handleSendResetLink}
      forgotEmail={forgotEmail}
      setForgotEmail={setForgotEmail}
      forgotLoading={forgotLoading}
      forgotSent={forgotSent}
      forgotError={forgotError}
      matchHistory={store.matchHistory}
      loading={store.loading}
      getAgeParts={store.getAgeParts}
      getAgeLabel={store.getAgeLabel}
      getAgeExact={store.getAgeExact}
      getAgeMetrics={store.getAgeMetrics}
      generationOf={store.generationOf}
      generationPurity={store.generationPurity}
        canEditPhoto={!ui.editingFowl?.user_id || String(ui.editingFowl.user_id) === currentUserId}
      generationInfo={store.generationInfo}
      bloodlineOf={store.bloodlineOf}
      getSiblingRelations={store.getSiblingRelations}
      getMilestoneInfo={store.getMilestoneInfo}
      getArchiveBadgeStyle={store.getArchiveBadgeStyle}
      autoComputeGrowthStage={store.autoComputeGrowthStage}
      fowls={store.fowls}
      pairingAnalytics={store.pairingAnalytics}
      availableStrains={store.availableStrains}
      customStrainNames={store.customStrainNames}
      deleteCustomStrain={store.deleteCustomStrain}
      editName={store.editName}
      setEditName={store.setEditName}
      editBreed={store.editBreed}
      setEditBreed={store.setEditBreed}
      editGender={store.editGender}
      setEditGender={store.setEditGender}
      editColorCategory={store.editColorCategory}
      setEditColorCategory={store.setEditColorCategory}
      editColor={store.editColor}
      setEditColor={store.setEditColor}
      editBehaviorTrait={store.editBehaviorTrait}
      setEditBehaviorTrait={store.setEditBehaviorTrait}
      editEyeVariant={store.editEyeVariant}
      setEditEyeVariant={store.setEditEyeVariant}
      editAge={store.editAge}
      setEditAge={store.setEditAge}
      editBirthdate={store.editBirthdate}
      setEditBirthdate={store.setEditBirthdate}
      editGrowthStage={store.editGrowthStage}
      setEditGrowthStage={store.setEditGrowthStage}
      editWeight={store.editWeight}
      setEditWeight={store.setEditWeight}
      editHeight={store.editHeight}
      setEditHeight={store.setEditHeight}
      editLegColor={store.editLegColor}
      setEditLegColor={store.setEditLegColor}
      availableLegColors={store.availableLegColors}
      customLegColorNames={store.customLegColorNames}
      deleteCustomLegColor={store.deleteCustomLegColor}
      editSire={store.editSire}
      setEditSire={store.setEditSire}
      editDam={store.editDam}
      setEditDam={store.setEditDam}
      editSirePct={store.editSirePct}
      setEditSirePct={store.setEditSirePct}
      editDamPct={store.editDamPct}
      setEditDamPct={store.setEditDamPct}
      editBirdCode={store.editBirdCode}
      setEditBirdCode={store.setEditBirdCode}
      editWingBand={store.editWingBand}
      setEditWingBand={store.setEditWingBand}
      editDeclaredComposition={store.editDeclaredComposition}
      setEditDeclaredComposition={store.setEditDeclaredComposition}
      handleEditBirthdateChange={store.handleEditBirthdateChange}
      handleEditAgeChange={store.handleEditAgeChange}
      showPerFowlBreakdownModal={ui.showPerFowlBreakdownModal}
      setShowPerFowlBreakdownModal={ui.setShowPerFowlBreakdownModal}
      dateRangePreset={store.dateRangePreset}
    />
    </>
  );
}
