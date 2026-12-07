'use client';
import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '@/lib/registry';
import type { DraftRestoreResult } from '@/lib/fowl-draft';
import { useUI } from './ui-context';
import { FowlFormStateProvider, useFowlFormState, useFowlFormStateOptional } from './fowl-form-context';
import { isOffspringRegistration, previewRegistrationIdentifier, type RegistrationType } from '@/lib/registration-type';
import {
  isMale as isMaleHelper,
  isFemale as isFemaleHelper,
  isFoundationStock,
  generationOfName as generationOfNameHelper,
  generationOf as generationOfHelper,
  generationPurity,
  generationInfo,
  parentBloodlinePct as parentBloodlinePctHelper,
  bloodlineOf,
  getAgeParts as getAgePartsHelper,
  getAgeLabel,
  getAgeExact,
  getAgeMetrics,
  autoComputeGrowthStage,
  getSiblingRelations as getSiblingRelationsHelper,
  getMilestoneInfo as getMilestoneInfoHelper,
  getArchiveBadgeStyle,
  matchSurvivability,
  STRAIN_LIST,
  LEG_COLOR_LIST,
  dateKeyOf,
  type DateRangeCustom,
  type DateRangePreset,
} from '@/lib/helpers';
import { generateBloodlineReport, generateFarmBloodlineSummary } from '@/lib/bloodlines';
import { findStrainName, mergeStrainNames, normalizeStrainSearch } from '@/lib/strain-options';
import {
  computeBloodlineComposition,
  getBloodlineStats,
  getFowlBloodlineStats,
  parseDeclaredComposition,
  planLineageRefresh,
  planLineageRefreshAfterDelete,
  type BloodlineComposition,
  type BloodlineStats,
  type LineageRefreshPatch,
} from '@/lib/bloodline-composition';
import {
  buildCodeSet,
  isValidBirdCode,
  nextFoundationCode,
  normalizeBirdCode,
  resolveBirdCodes,
  validateIdentifierFormat,
  formatBirdCodeForDisplay,
} from '@/lib/bird-code';
import { isValidWingBand, WING_BAND_ERROR } from '@/lib/wing-band';
import { generateColorReport } from '@/lib/color-genetics';
import { nameKey } from '@/lib/family-tree';
import { parentLinkIds } from '@/lib/lineage';
import { parentSexMismatchMessage, validateParentRoles } from '@/lib/parent-sex';
import { parentRoleLabel } from '@/lib/parent-role-labels';
import { generateBreedCompliance } from '@/lib/breed-standards';
import { useFowlAnalytics, type CrossbreedChartData, type PopulationHistory } from '@/lib/hooks/use-fowl-analytics';
import { validateFowlForm, validateMatchForm } from '@/lib/validation';
import * as fowlService from '@/lib/services/fowl-service';
import { deleteChickenPhotoPaths, uploadChickenPhoto } from '@/lib/services/chicken-photo-service';
import {
  CHICKEN_PHOTO_SETUP_MESSAGE,
  CHICKEN_PHOTO_UPLOAD_CANCELLED,
  isChickenPhotoSetupError,
} from '@/lib/chicken-photo';
import { archiveDraftIssue, archiveKindLabel, type ArchiveDraft } from '@/lib/lifecycle';
import * as matchService from '@/lib/services/match-service';
import * as mediaService from '@/lib/services/media-service';
import * as optionsService from '@/lib/services/options-service';
import * as matchOptionsService from '@/lib/services/match-options-service';
import type { PartnerSuggestion } from '@/lib/services/match-options-service';
import * as strainService from '@/lib/services/strain-service';
import * as breedingService from '@/lib/services/breeding-service';
import { useUnitPrefs, weightToStorage, heightToStorage, weightFromStorage, heightFromStorage } from '@/lib/units';
import type { BloodlineReport } from '@/lib/bloodlines';
import type {
  FowlRecord,
  DeclaredBreedShare,
  MatchRecord,
  MatchMedia,
  AgeParts,
  SiblingRelation,
  PairingAnalytics,
  BreedingPairRecord,
} from '@/lib/types';
import { toastMessage } from '@/lib/toast-bus';
import { captureVideoPoster, uploadKey } from '@/lib/media-format';
import { registryTabLists, getRegistryCounts, type RegistryLists, type RegistryCounts } from '@/lib/registry-roles';

/** Tracks whether the RPC fallback warning has already been logged this session. */
let hasWarnedRpcFallbackThisSession = false;

interface FowlContextValue {
  fowls: FowlRecord[];
  setFowls: React.Dispatch<React.SetStateAction<FowlRecord[]>>;
  activeFowls: FowlRecord[];
  sireMaterialFowls: FowlRecord[];
  maleActiveFowls: FowlRecord[];
  femaleActiveFowls: FowlRecord[];
  archivedFowls: FowlRecord[];
  deceasedFowls: FowlRecord[];
  /** Single-source Registry tab lists (status + role selectors, see lib/registry-roles.ts). */
  registryLists: RegistryLists;
  /** Single-source role and sex counts (see lib/registry-roles.ts getRegistryCounts). */
  registryCounts: RegistryCounts;
  matchHistory: MatchRecord[];
  setMatchHistory: React.Dispatch<React.SetStateAction<MatchRecord[]>>;
  matchMedia: Map<number, MatchMedia>;
  /** Pairing history for the farm — parents/partner links in bird profiles. */
  breedingPairs: BreedingPairRecord[];
  loading: boolean;
  setLoading: (v: boolean) => void;
  /** Set when the registry fetch failed — the UI must say so instead of showing an empty farm. */
  loadError: string | null;

  registrationType: RegistrationType; setRegistrationType: (v: RegistrationType) => void;
  newName: string; setNewName: (v: string) => void;
  newBreed: string; setNewBreed: (v: string) => void;
  newGender: string; setNewGender: (v: string) => void;
  newColor: string; setNewColor: (v: string) => void;
  newColorCategory: string; setNewColorCategory: (v: string) => void;
  newGrowthStage: string; setNewGrowthStage: (v: string) => void;
  newBehaviorTrait: string; setNewBehaviorTrait: (v: string) => void;
  newEyeVariant: string; setNewEyeVariant: (v: string) => void;
  newBirthdate: string; setNewBirthdate: (v: string) => void;
  sireName: string; setSireName: (v: string) => void;
  damName: string; setDamName: (v: string) => void;
  sirePct: number | string; setSirePct: (v: number | string) => void;
  damPct: number | string; setDamPct: (v: number | string) => void;
  weight: string; setWeight: (v: string) => void;
  height: string; setHeight: (v: string) => void;
  newLegColor: string; setNewLegColor: (v: string) => void;
  age: string; setAge: (v: string) => void;
  birdCode: string; setBirdCode: (v: string) => void;
  wingBand: string; setWingBand: (v: string) => void;
  newDeclaredComposition: DeclaredBreedShare[] | null;
  setNewDeclaredComposition: (v: DeclaredBreedShare[] | null) => void;
  search: string; setSearch: (v: string) => void;
  debouncedSearch: string;
  selectedImage: File | null; setSelectedImage: (f: File | null) => void;
  selectedPhotoThumbnail: File | null; setSelectedPhotoThumbnail: (f: File | null) => void;
  uploadingImage: boolean; setUploadingImage: (v: boolean) => void;
  photoUploadProgress: number; setPhotoUploadProgress: (v: number) => void;
  beginPhotoUpload: () => AbortSignal;
  endPhotoUpload: () => void;
  cancelPhotoUpload: () => void;
  imagePreview: string; setImagePreview: (v: string) => void;


  editName: string; setEditName: (v: string) => void;
  editBreed: string; setEditBreed: (v: string) => void;
  editGender: string; setEditGender: (v: string) => void;
  editColorCategory: string; setEditColorCategory: (v: string) => void;
  editColor: string; setEditColor: (v: string) => void;
  editBehaviorTrait: string; setEditBehaviorTrait: (v: string) => void;
  editEyeVariant: string; setEditEyeVariant: (v: string) => void;
  editAge: string; setEditAge: (v: string) => void;
  editBirthdate: string; setEditBirthdate: (v: string) => void;
  editGrowthStage: string; setEditGrowthStage: (v: string) => void;
  editWeight: string; setEditWeight: (v: string) => void;
  editHeight: string; setEditHeight: (v: string) => void;
  editLegColor: string; setEditLegColor: (v: string) => void;
  editSire: string; setEditSire: (v: string) => void;
  editDam: string; setEditDam: (v: string) => void;
  editSirePct: number | string; setEditSirePct: (v: number | string) => void;
  editDamPct: number | string; setEditDamPct: (v: number | string) => void;
  editBirdCode: string; setEditBirdCode: (v: string) => void;
  editWingBand: string; setEditWingBand: (v: string) => void;
  editDeclaredComposition: DeclaredBreedShare[] | null;
  setEditDeclaredComposition: (v: DeclaredBreedShare[] | null) => void;
  editPhotoFile: File | null; setEditPhotoFile: (f: File | null) => void;
  editPhotoThumbnail: File | null; setEditPhotoThumbnail: (f: File | null) => void;
  editPhotoRemoved: boolean; setEditPhotoRemoved: (v: boolean) => void;
  editPhotoUploadError: string | null; setEditPhotoUploadError: (v: string | null) => void;

  autoCalcAge: boolean; getAutoCalcAge: () => boolean;

  availableStrains: string[];
  setAvailableStrains: React.Dispatch<React.SetStateAction<string[]>>;
  customStrainNames: Set<string>;
  setCustomStrainNames: React.Dispatch<React.SetStateAction<Set<string>>>;
  deleteCustomStrain: (name: string) => Promise<void>;
  strainQuery: string; setStrainQuery: (v: string) => void;
  strainOpen: boolean; setStrainOpen: (v: boolean | ((o: boolean) => boolean)) => void;
  selectedStrains: string[];
  setSelectedStrains: React.Dispatch<React.SetStateAction<string[]>>;
  addStrain: (strain: string) => void;
  removeStrain: (index: number) => void;
  refreshStrains: () => Promise<void>;

  availableLegColors: string[];
  setAvailableLegColors: React.Dispatch<React.SetStateAction<string[]>>;
  customLegColorNames: Set<string>;
  setCustomLegColorNames: React.Dispatch<React.SetStateAction<Set<string>>>;
  deleteCustomLegColor: (name: string) => Promise<void>;
  legColorQuery: string; setLegColorQuery: (v: string) => void;
  legColorOpen: boolean; setLegColorOpen: (v: boolean | ((o: boolean) => boolean)) => void;

  pairingAnalytics: PairingAnalytics;
  crossbreedChartData: CrossbreedChartData;
  winRatePct: number;
  winsCount: number;
  lossesCount: number;
  monthLabels: string[];
  matchesByMonth: number[];
  winsByMonth: number[];
  activeSpark: number[];
  populationHistory: PopulationHistory;
  trendWinRate: (number | null)[];
  upcomingMilestones: { fowl: FowlRecord; info: NonNullable<ReturnType<typeof getMilestoneInfoHelper>> }[];
  dateRangeLabel: string;
  nextNodeId: string;
  dataCompleteness: number;
  validationPassed: boolean;
  bloodlineVerified: boolean;
  computedBloodlinePct: number;
  offspringGenInfo: { short: string; label: string; desc: string; tone: string };
  sireGenInfo: { short: string; label: string; desc: string; tone: string };
  damGenInfo: { short: string; label: string; desc: string; tone: string };
  sireGen: number;
  damGen: number;

  birdCodes: Map<string, string>;
  birdCodeOf: (f: FowlRecord) => string;
  suggestedBirdCode: string;
  previewComposition: BloodlineComposition;
  previewBloodlineStats: BloodlineStats | null;
  bloodlineStatsOf: (f: FowlRecord) => BloodlineStats | null;
  bloodlineStatsById: Map<string, BloodlineStats | null>;
  pendingRetryPatches: LineageRefreshPatch[] | null;
  retryPendingLineagePatches: () => Promise<number>;

  handleAddFowl: (
    e: React.FormEvent,
    options?: {
      onCreated?: (fowlId: number) => void;
      historicalEntryName?: string;
    },
  ) => Promise<void>;
  handleUpdateFowl: (e: React.FormEvent) => Promise<{ ok: boolean; error?: string }>;
  handleOpenEditModal: (fowl: FowlRecord) => void;
  handleArchiveFowlOnly: (id: number) => Promise<void>;
  handleArchiveFowlWithReason: (draft?: ArchiveDraft) => Promise<void>;
  handleRestoreFowlOnly: (id: number) => Promise<void>;
  handlePermanentDelete: () => Promise<void>;
  handleMarkFowlDeceased: () => Promise<void>;
  handleSetSireMaterial: (fowl: FowlRecord) => Promise<void>;
  handleSetActiveStatus: (fowl: FowlRecord) => Promise<void>;
  handleSetConditionStatus: (fowl: FowlRecord, value: string) => Promise<void>;
  handleSetBreedingRole: (fowl: FowlRecord, role: 'none' | 'breeder' | 'material') => Promise<void>;
  handlePromoteToBreeder: (
    fowl: FowlRecord,
    targetRole: 'Breeding Male' | 'Breeding Female',
    customCode?: string,
  ) => Promise<{ success: boolean; breederCode?: string; error?: string }>;
  handleSaveFowlNotes: (fowl: FowlRecord, notes: string) => Promise<void>;
  fetchDatabaseResources: () => Promise<void>;

  handleAgeChange: (val: string, genderVal?: string) => void;
  handleEditAgeChange: (val: string, genderVal?: string) => void;
  handleNewBirthdateChange: (val: string) => void;
  handleEditBirthdateChange: (val: string) => void;

  saveCreateDraft: () => boolean;
  restoreCreateDraft: () => DraftRestoreResult;
  clearCreateDraft: () => void;
  saveEditDraft: (fowlId: number | string) => boolean;
  restoreEditDraft: (fowlId: number | string) => DraftRestoreResult;
  clearEditDraft: (fowlId: number | string) => void;
  selectCreatedBreed: (
    target: { kind: 'create' } | { kind: 'edit'; fowlId: number | string },
    name: string,
  ) => void;
  resetCreateForm: () => void;

  generationOf: (f: FowlRecord) => number;
  parentBloodlinePct: (f: FowlRecord) => number;
  getSiblingRelations: (f: FowlRecord) => SiblingRelation[];
  getAgeParts: (bd?: string | null) => AgeParts | null;
  getAgeLabel: (parts: AgeParts) => string;
  getAgeExact: (parts: AgeParts) => string;
  getAgeMetrics: (parts: AgeParts) => string;
  generationPurity: (gen: number) => number;
  generationInfo: (gen: number) => { short: string; label: string; desc: string; tone: string };
  bloodlineOf: (f: FowlRecord, fowls?: FowlRecord[]) => number;
  getMilestoneInfo: (birthdate?: string | null, gender?: string) => ReturnType<typeof getMilestoneInfoHelper>;
  getArchiveBadgeStyle: (reason: string) => { label: string; bg: string };
  autoComputeGrowthStage: (ageMonths: number, gender: string) => string;
  matchSurvivability: (m: { post_fight_condition?: string; outcome?: string }) => number | null;
  isMale: (g?: string) => boolean;
  isFemale: (g?: string) => boolean;
  isFoundationStock: (name: string) => boolean;

  generateBloodlineReport: (fowl: FowlRecord) => BloodlineReport;
  getFarmBloodlineSummary: () => {
    strainDistribution: Record<string, number>;
    crossPatterns: { pattern: string; count: number; avgVigor: number; tier: string }[];
    avgPurity: number;
    avgHybridVigor: number;
    closeBreedingCount: number;
    lineBreedingCount: number;
    outcrossCount: number;
    totalFowls: number;
    strainRankings: { strain: string; count: number; avgWinRate: number | null }[];
    topCrosses: { pattern: string; tier: string; vigor: number }[];
  };

  deathReasonInput: string; setDeathReasonInput: (v: string) => void;
  deathReasonNote: string; setDeathReasonNote: (v: string) => void;
  archiveReasonInput: string; setArchiveReasonInput: (v: string) => void;
  archiveReasonNote: string; setArchiveReasonNote: (v: string) => void;
  breakdownTab: 'individual' | 'strain' | 'pairing';
  setBreakdownTab: (v: 'individual' | 'strain' | 'pairing') => void;
  dateRangePreset: DateRangePreset;
  setDateRangePreset: (v: DateRangePreset) => void;
  dateRangeCustom: DateRangeCustom;
  setDateRangeCustom: (v: DateRangeCustom) => void;
  dateRangeOpen: boolean;
  setDateRangeOpen: (v: boolean | ((o: boolean) => boolean)) => void;
}

const FowlContext = createContext<FowlContextValue | null>(null);

export function useFowl(): FowlContextValue {
  const ctx = useContext(FowlContext);
  if (!ctx) throw new Error('useFowl must be used within FowlProvider');
  const formState = useFowlFormState();
  return { ...ctx, ...formState };
}

export function useFowlOptional(): FowlContextValue | null {
  const ctx = useContext(FowlContext);
  const formState = useFowlFormStateOptional();
  if (!ctx) return null;
  return formState ? { ...ctx, ...formState } : (ctx as FowlContextValue);
}

function sanitizeInput(value: string): string {
  return value
    .replace(/[<>]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/\//g, '&#x2F;')
    .replace(/\\/g, '')
    .replace(/javascript:/gi, '')
    .replace(/on\w+=/gi, '')
    .trim();
}

export function FowlProviderInternal({ children }: { children: React.ReactNode }) {
  const ui = useUI();
  const formState = useFowlFormState();
  const unitPrefs = useUnitPrefs();
  const {
    registrationType,
    newName, newBreed, newGender,
    newColor, newColorCategory,
    newGrowthStage, newBehaviorTrait, newEyeVariant,
    newBirthdate,
    sireName, damName,
    sirePct, damPct,
    weight, height,
    newLegColor, age,
    birdCode,
    wingBand,
    newDeclaredComposition, setNewDeclaredComposition,
    selectedStrains, refreshStrains,
    selectedImage, selectedPhotoThumbnail,
    setUploadingImage, setPhotoUploadProgress, setPhotoUploadError,
    beginPhotoUpload, endPhotoUpload,

    editName, setEditName, editBreed, setEditBreed,
    editGender, setEditGender, editColorCategory, setEditColorCategory,
    editColor, setEditColor, editBehaviorTrait, setEditBehaviorTrait,
    editEyeVariant, setEditEyeVariant, editAge, setEditAge,
    editBirthdate, setEditBirthdate, editGrowthStage, setEditGrowthStage,
    editWeight, setEditWeight, editHeight, setEditHeight,
    editLegColor, setEditLegColor, editSire, setEditSire,
    editDam, setEditDam, editSirePct, setEditSirePct, editDamPct, setEditDamPct,
    editBirdCode, setEditBirdCode,
    editWingBand, setEditWingBand,
    editDeclaredComposition, setEditDeclaredComposition,
    editPhotoFile, setEditPhotoFile, editPhotoThumbnail, setEditPhotoThumbnail,
    editPhotoRemoved, setEditPhotoRemoved, setEditPhotoUploadError,
    availableStrains, setAvailableStrains, setCustomStrainNames,
    setStrainQuery,
    setSelectedStrains,
    setAvailableLegColors, setCustomLegColorNames,
    saveCreateDraft, restoreCreateDraft, clearCreateDraft,
    saveEditDraft, restoreEditDraft, clearEditDraft,
    selectCreatedBreed, resetCreateForm,
  } = formState;

  // Load system defaults for age on mount
  useEffect(() => {
    fetch('/api/admin/system-settings')
      .then((r) => r.json())
      .then((s) => {
        if (s.auto_calculate_age === false) setAutoCalcAge(false);
      })
      .catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Core data state ──
  const [fowls, setFowls] = useState<FowlRecord[]>([]);
  const [matchHistory, setMatchHistory] = useState<MatchRecord[]>([]);
  const [matchMedia, setMatchMedia] = useState<Map<number, MatchMedia>>(new Map());
  const [breedingPairs, setBreedingPairs] = useState<BreedingPairRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [autoCalcAge, setAutoCalcAge] = useState(true);

  // ── Derived lists ──
  const activeFowls = fowls.filter(f => f.status === 'Active' || !f.status || f.status === 'active');
  const sireMaterialFowls = fowls.filter(f => f.status === 'Sire Material');
  const archivedFowls = fowls.filter(f => f.status === 'Archived');
  const deceasedFowls = fowls.filter(f => f.status === 'Deceased');
  const maleActiveFowls = activeFowls.filter(f => isMaleHelper(f.gender));
  const femaleActiveFowls = activeFowls.filter(f => isFemaleHelper(f.gender));
  const registryLists = useMemo(() => registryTabLists(fowls), [fowls]);
  const registryCounts = useMemo(() => getRegistryCounts(fowls), [fowls]);

  // ── UI state ──
  const [deathReasonInput, setDeathReasonInput] = useState('Illness');
  const [deathReasonNote, setDeathReasonNote] = useState('');
  const [archiveReasonInput, setArchiveReasonInput] = useState('sold');
  const [archiveReasonNote, setArchiveReasonNote] = useState('');
  const [breakdownTab, setBreakdownTab] = useState<'individual' | 'strain' | 'pairing'>('individual');
  const [dateRangePreset, setDateRangePreset] = useState<DateRangePreset>('7d');
  const [dateRangeOpen, setDateRangeOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [dateRangeCustom, setDateRangeCustom] = useState<DateRangeCustom>(() => ({
    start: dateKeyOf(Date.now() - 7 * 24 * 60 * 60 * 1000),
    end: dateKeyOf(Date.now()),
  }));

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 60 * 1000);
    return () => clearInterval(id);
  }, []);

  // ── Analytics (memoized) ──
  const analytics = useFowlAnalytics(fowls, matchHistory, dateRangePreset, nowMs, activeFowls, dateRangeCustom);

  // ── Generation helpers for new fowl form ──
  const nextNodeId = `GT-${String(Math.max(0, ...fowls.map(f => f.id)) + 1).padStart(4, '0')}`;
  const effectiveBreed = selectedStrains.length > 0 ? selectedStrains.join(', ') : newBreed.trim();
  const completenessFields = [newName, effectiveBreed, newGender, age, height, weight, sireName, damName];
  const dataCompleteness = Math.round((completenessFields.filter(v => v && String(v).trim() !== '').length / completenessFields.length) * 100);
  const validationPassed = newName.trim() !== '' && effectiveBreed !== '' && newGender !== '' && age.trim() !== '';
  const sireGen = generationOfNameHelper(sireName, fowls, new Map<string, number>(), new Set<string>());
  const damGen = generationOfNameHelper(damName, fowls, new Map<string, number>(), new Set<string>());
  const hasAnyParent = sireName.trim() !== '' || damName.trim() !== '';
  const offspringGen = hasAnyParent ? Math.max(sireGen, damGen) + 1 : 0;
  const offspringGenInfo = generationInfo(offspringGen);
  const sireGenInfo = generationInfo(sireGen);
  const damGenInfo = generationInfo(damGen);

  const birdCodes = useMemo(() => resolveBirdCodes(fowls), [fowls]);
  const takenCodes = useMemo(() => {
    return buildCodeSet(Array.from(birdCodes.values()));
  }, [birdCodes]);
  const birdCodeOf = useCallback((f: FowlRecord) => birdCodes.get(String(f.id)) || normalizeBirdCode(f.bird_code), [birdCodes]);
  const suggestedBirdCode = useMemo(
    () =>
      previewRegistrationIdentifier({
        registrationType,
        gender: newGender,
        sireName,
        damName,
        fowls,
        taken: takenCodes,
      }),
    [registrationType, newGender, sireName, damName, fowls, takenCodes]
  );

  // ── Bloodline composition preview (hatian ng dugo per lahi) ──
  const previewComposition = useMemo<BloodlineComposition>(() => {
    const draft = {
      id: -1,
      name: newName.trim() || '__preview__',
      breed: effectiveBreed,
      gender: newGender,
      sire: sireName,
      dam: damName,
      declared_composition: newDeclaredComposition,
    } as FowlRecord;
    return computeBloodlineComposition(draft, fowls);
  }, [newName, effectiveBreed, newGender, sireName, damName, newDeclaredComposition, fowls]);
  const previewBloodlineStats = useMemo(() => getBloodlineStats(previewComposition), [previewComposition]);
  const computedBloodlinePct = previewBloodlineStats ? previewBloodlineStats.specificPct : 100;
  /**
   * "Lineage verified" used to mean "the breeder typed two purity numbers that
   * add to 100". The purity inputs are gone — the engine is the single source
   * now, so verified means: parents are named and at least one of them maps to
   * a registered ancestry we can compute a known share from.
   */
  const bloodlineVerified =
    hasAnyParent && previewBloodlineStats !== null && previewBloodlineStats.knownPct > 0;
  /**
   * Bloodline trace results for every registered bird, computed in one pass
   * whenever the registry changes. Consumers read from this map instead of
   * re-walking each bird's ancestry on every render.
   */
  const bloodlineStatsById = useMemo(() => {
    const map = new Map<string, BloodlineStats | null>();
    for (const f of fowls) map.set(String(f.id), getFowlBloodlineStats(f, fowls));
    return map;
  }, [fowls]);

  const bloodlineStatsOf = useCallback(
    (f: FowlRecord) => bloodlineStatsById.get(String(f.id)) ?? getFowlBloodlineStats(f, fowls),
    [bloodlineStatsById, fowls]
  );

  // ── Age/birthdate handlers (from formState) ──

  // ── Data fetching ──
  const fetchDatabaseResources = useCallback(async () => {
    setLoading(true);
    try {
      const [fowlData, matchData, strainNames, legColorNames, pairings] = await Promise.all([
        fowlService.fetchFowls(),
        matchService.fetchMatches(),
        strainService.fetchStrains(),
        strainService.fetchLegColors(),
        breedingService.fetchBreedingPairings(),
      ]);
      setFowls(fowlData);
      setMatchHistory(matchData);
      setMatchMedia(await mediaService.fetchMatchMedia(matchData));
      setBreedingPairs(pairings.data);
      const registeredStrains = mergeStrainNames(strainNames);
      setAvailableStrains(registeredStrains);
      setCustomStrainNames(
        new Set(
          registeredStrains.filter(
            (name) =>
              !STRAIN_LIST.some(
                (builtIn) => builtIn.toLowerCase() === name.toLowerCase(),
              ),
          ),
        ),
      );
      setAvailableLegColors(legColorNames);
      setCustomLegColorNames(new Set(legColorNames.filter(s => !LEG_COLOR_LIST.includes(s))));
      setLoadError(null);
    } catch (err) {
      // Keep whatever we already had on screen: wiping the lists here made a
      // failed request indistinguishable from a genuinely empty farm. The
      // banner in the dashboard layout reports this instead.
      console.error('Failed to fetch database resources:', err);
      const detail = err instanceof Error ? err.message : String(err ?? '');
      setLoadError(
        detail
          ? `Could not refresh the chicken registry (${detail}).`
          : 'Could not refresh the chicken registry — the network request failed.'
      );
    } finally {
      setLoading(false);
    }
  }, [selectedStrains]);

  const [pendingRetryPatches, setPendingRetryPatches] = useState<LineageRefreshPatch[] | null>(null);

  /**
   * Push a batch of planned lineage patches to the database. Shared by every
   * flow that invalidates stored bloodline compositions (create, edit,
   * permanent delete) so they all report and stop the same way.
   */
  const applyLineagePatches = useCallback(async (patches: LineageRefreshPatch[]): Promise<number> => {
    let refreshed = 0;
    const remaining: LineageRefreshPatch[] = [];
    const failedNames: string[] = [];
    for (let i = 0; i < patches.length; i++) {
      const { id, patch } = patches[i];
      const { error } = await fowlService.updateFowl(id, patch);
      if (error) {
        console.error('Failed to refresh lineage composition for fowl id', id, error);
        remaining.push(...patches.slice(i));
        const bird = fowls.find(f => f.id === id);
        failedNames.push(bird ? bird.name : `ID ${id}`);
        break;
      }
      refreshed++;
    }
    if (remaining.length > 0) {
      setPendingRetryPatches(remaining);
      toastMessage(
        `Lineage recomputation failed for ${failedNames.join(', ')}. ${remaining.length} descendant update(s) pending retry.`,
        'error'
      );
    } else {
      setPendingRetryPatches(null);
    }
    if (refreshed > 0) {
      toastMessage(
        `Bloodline recomputed for ${refreshed} chicken${refreshed === 1 ? '' : 's'}.`,
        'success'
      );
    }
    return refreshed;
  }, [fowls]);

  const retryPendingLineagePatches = useCallback(async (): Promise<number> => {
    if (!pendingRetryPatches || pendingRetryPatches.length === 0) return 0;
    const toRun = [...pendingRetryPatches];
    return await applyLineagePatches(toRun);
  }, [pendingRetryPatches, applyLineagePatches]);

  /**
   * Re-sync descendants after a chicken is created or edited: every child whose
   * stored bloodline drifted (or that still points at a renamed parent) gets
   * its own update, so the stored 50/50 percentages never go stale.
   */
  const refreshDescendantCompositions = useCallback(
    async (root: FowlRecord, previousName?: string | null): Promise<number> => {
      try {
        return await applyLineagePatches(planLineageRefresh({ root, previousName, fowls }));
      } catch (err) {
        console.error('Failed to refresh lineage composition:', err);
        return 0;
      }
    },
    [fowls, applyLineagePatches]
  );

  useEffect(() => {
    if (ui.currentPage !== 'login') {
      const controller = new AbortController();
      fetchDatabaseResources();
      return () => controller.abort();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui.currentPage]);

  // ── Strain/leg-color CRUD ──
  const deleteCustomStrain = useCallback(async (name: string): Promise<void> => {
    if (STRAIN_LIST.includes(name)) {
      toastMessage(`"${name}" is a built-in strain and can't be deleted.`, 'warning');
      return;
    }
    setAvailableStrains((prev) => prev.filter((s) => s !== name));
    setCustomStrainNames((prev) => { const n = new Set(prev); n.delete(name); return n; });
    setSelectedStrains((prev) => prev.filter((s) => s !== name));
    const result = await strainService.deleteStrain(name);
    if (result.error) {
      toastMessage(`Failed to delete "${name}" from database.`, 'error');
    } else {
      toastMessage(`Strain "${name}" deleted.`, 'success');
    }
  }, [ui]);

  const deleteCustomLegColor = useCallback(async (name: string): Promise<void> => {
    if (LEG_COLOR_LIST.includes(name)) {
      toastMessage(`"${name}" is a built-in leg color and can't be deleted.`, 'warning');
      return;
    }
    const result = await strainService.deleteLegColor(name);
    if (!result.error) {
      setAvailableLegColors((prev) => prev.filter((s) => s !== name));
      setCustomLegColorNames((prev) => { const n = new Set(prev); n.delete(name); return n; });
      toastMessage(`Leg color "${name}" deleted.`, 'success');
    }
  }, [ui]);

  // ── Fowl CRUD ──
  const handleAddFowl = useCallback(async (
    e: React.FormEvent,
    options?: {
      onCreated?: (fowlId: number) => void;
      historicalEntryName?: string;
    },
  ) => {
    e.preventDefault();

    const resolvedSelectedStrains = selectedStrains.map((strain) =>
      findStrainName(availableStrains, strain),
    );
    const resolvedTypedBreed = findStrainName(availableStrains, newBreed);
    const breedForSave =
      selectedStrains.length > 0
        ? resolvedSelectedStrains.every(Boolean)
          ? resolvedSelectedStrains.join(', ')
          : ''
        : (resolvedTypedBreed ?? '');
    if (!breedForSave) {
      toastMessage('Choose a registered breed or add it as a new one.', 'error');
      return;
    }

    // 1. Upfront Form & Format Validation
    const validation = validateFowlForm({
      name: newName,
      breed: effectiveBreed,
      gender: newGender,
      weight,
      height,
      sirePct,
      damPct,
      birdCode,
    });
    if (!validation.success) {
      toastMessage(`Validation Error: ${validation.errors[0]}`, 'error');
      return;
    }

    // Unique name check
    const newKey = nameKey(sanitizeInput(newName));
    if (newKey && fowls.some((f) => nameKey(f.name) === newKey)) {
      toastMessage(`A chicken named "${newName.trim()}" already exists. Pick a unique name.`, 'error');
      return;
    }

    // Wing band validation
    const bandValue = wingBand.trim();
    if (bandValue && !isValidWingBand(bandValue)) {
      toastMessage(WING_BAND_ERROR, 'error');
      return;
    }
    if (bandValue && fowls.some((f) => (f.wing_band || '').trim().toLowerCase() === bandValue.toLowerCase())) {
      toastMessage(`Wing Band "${bandValue}" is already in use. Pick another.`, 'error');
      return;
    }

    const submittedCode = normalizeBirdCode(birdCode);
    const isOffspring = isOffspringRegistration(registrationType);
    const role: 'sire' | 'dam' | 'offspring' = isOffspring ? 'offspring' : isFemaleHelper(newGender) ? 'dam' : 'sire';

    if (isOffspring) {
      const sireBird = fowls.find((f) => f.name.trim().toLowerCase() === sireName.trim().toLowerCase());
      const damBird = fowls.find((f) => f.name.trim().toLowerCase() === damName.trim().toLowerCase());
      if (!sireBird || !damBird) {
        toastMessage('Select a registered Cock (father) and a registered Hen (mother) for an offspring.', 'error');
        return;
      }

      // Role/sex rule: a sire must be a cock, a dam must be a hen.
      const parentSexError = validateParentRoles({ sire: sireName, dam: damName }, fowls);
      if (parentSexError) {
        toastMessage(parentSexError, 'error');
        return;
      }
    }

    if (submittedCode) {
      const formatCheck = validateIdentifierFormat(submittedCode, role);
      if (!formatCheck.valid) {
        toastMessage(`Identifier Format Error: ${formatCheck.error}`, 'error');
        return;
      }
      if (!isValidBirdCode(submittedCode)) {
        toastMessage(`Invalid Chicken Identifier: use letters, numbers only.`, 'error');
        return;
      }
      if (takenCodes.has(submittedCode.toLowerCase())) {
        toastMessage(`Chicken Identifier "${submittedCode}" is already in use. Never reuse an identifier.`, 'error');
        return;
      }
    }

    const activeUserId = (await supabase.auth.getUser()).data.user?.id;
    if (!activeUserId) {
      toastMessage('Authentication Error: Active session user ID not detected.', 'error');
      return;
    }

    if (Boolean(selectedImage) !== Boolean(selectedPhotoThumbnail)) {
      const message = 'The photo is still processing. Wait a moment and try again.';
      setPhotoUploadError(message);
      toastMessage(message, 'error');
      return;
    }
    setPhotoUploadError(null);

    setLoading(true);
    let uploadedPhotoPaths: string[] = [];
    let insertedFowlId: number | null = null;

    try {
      // 2. Fetch freshest list of codes
      let freshFowls = await fowlService.fetchFowls();
      let pool = freshFowls.length > 0 ? freshFowls : fowls;

      // 3. Compute next code (short window to INSERT)
      const deriveCode = async (candidatePool: FowlRecord[]): Promise<string> => {
        if (submittedCode) return submittedCode;

        const poolCodes = resolveBirdCodes(candidatePool);
        const poolTaken = buildCodeSet(Array.from(poolCodes.values()));

        const sireBird = candidatePool.find((f) => f.name.trim().toLowerCase() === sireName.trim().toLowerCase());
        const damBird = candidatePool.find((f) => f.name.trim().toLowerCase() === damName.trim().toLowerCase());
        const sireCode = isOffspring && sireBird
          ? sireBird.bird_code || poolCodes.get(String(sireBird.id))
          : null;
        const damCode = isOffspring && damBird
          ? damBird.bird_code || poolCodes.get(String(damBird.id))
          : null;

        let resolved = '';
        try {
          const rpcRes = await fowlService.getNextIdentifier(role, sireCode, damCode);
          if (rpcRes.error) {
            if (!hasWarnedRpcFallbackThisSession) {
              hasWarnedRpcFallbackThisSession = true;
              console.warn(`get_next_fowl_identifier RPC error: ${rpcRes.error}. Falling back to client-side code generator.`);
            }
          } else if (rpcRes.code && !poolTaken.has(rpcRes.code.toLowerCase())) {
            resolved = rpcRes.code;
          }
        } catch (rpcErr) {
          if (!hasWarnedRpcFallbackThisSession) {
            hasWarnedRpcFallbackThisSession = true;
            console.warn('get_next_fowl_identifier RPC exception. Falling back to client-side code generator:', rpcErr);
          }
        }

        if (!resolved) {
          resolved = previewRegistrationIdentifier({
            registrationType,
            gender: newGender,
            sireName,
            damName,
            fowls: candidatePool,
            taken: poolTaken,
          });
        }
        return resolved;
      };

      let codeToUse = await deriveCode(pool);

      // 5. Construct payload & INSERT with up to 2 retries on unique violation
      const autoParts = autoCalcAge ? getAgePartsHelper(newBirthdate) : null;
      const breedValue = sanitizeInput(breedForSave);
      const composition = computeBloodlineComposition(
        {
          id: -1,
          name: sanitizeInput(newName),
          breed: breedValue,
          gender: newGender || 'Rooster',
          sire: sireName.trim() ? sanitizeInput(sireName) : 'Foundation Stock',
          dam: damName.trim() ? sanitizeInput(damName) : 'Foundation Stock',
        } as FowlRecord,
        pool
      );
      const compositionStats = getBloodlineStats(composition);
      const sireValue = sireName.trim() ? sanitizeInput(sireName) : 'Foundation Stock';
      const damValue = damName.trim() ? sanitizeInput(damName) : 'Foundation Stock';
      const sPct = isFoundationStock(sireValue) ? 100 : 50;
      const dPct = isFoundationStock(damValue) ? 100 : 50;

      const payload: Record<string, unknown> = {
        user_id: activeUserId,
        name: sanitizeInput(newName),
        breed: breedValue,
        gender: newGender || 'Rooster',
        color: newColor,
        color_category: newColorCategory,
        growth_stage: autoParts ? autoComputeGrowthStage(autoParts.totalMonths, newGender || 'Rooster') : newGrowthStage,
        behavior_trait: newBehaviorTrait,
        eye_variant: newEyeVariant,
        birthdate: newBirthdate || null,
        age: autoParts
          ? `${autoParts.totalMonths} Months`
          : age && !isNaN(Number(age))
          ? `${Number(age)} Months`
          : 'N/A',
        weight: weight ? weightToStorage(weight, unitPrefs.weightUnit) : '',
        height: height ? heightToStorage(height, unitPrefs.heightUnit) : '',
        leg_color: newLegColor.trim() ? newLegColor.trim() : 'N/A',
        sire: sireValue,
        dam: damValue,
        ...parentLinkIds({ user_id: activeUserId }, sireValue, damValue, pool),
        sire_pct: sPct,
        dam_pct: dPct,
        bloodline_pct: compositionStats?.specificPct ?? computedBloodlinePct,
        bloodline_composition: composition,
        bird_code: codeToUse,
        wing_band: bandValue || null,
        status: options?.historicalEntryName ? 'Archived' : 'Active',
        archive_kind: options?.historicalEntryName ? 'retired' : undefined,
        archive_reason: options?.historicalEntryName ? 'Historical entry profile' : undefined,
        notes: options?.historicalEntryName
          ? `Created from historical match entry "${options.historicalEntryName}".`
          : undefined,
        image_url: '',
      };

      if (!isOffspring && newDeclaredComposition && newDeclaredComposition.length > 0) {
        payload.declared_composition = newDeclaredComposition;
      }

      const MAX_RETRIES = 2;
      let attempt = 0;
      let insertResult: { error?: string; id?: number } = { error: 'Unknown insertion state' };

      while (attempt <= MAX_RETRIES) {
        payload.bird_code = codeToUse;

        insertResult = await fowlService.insertFowl(payload);
        if (!insertResult.error) {
          break;
        }

        if (!fowlService.isChickenCodeUniqueViolation(insertResult.error)) {
          // Do not retry on other errors
          break;
        }

        attempt++;
        if (attempt <= MAX_RETRIES) {
          const refetched = await fowlService.fetchFowls();
          if (refetched.length > 0) {
            freshFowls = refetched;
            pool = freshFowls;
          }
          codeToUse = await deriveCode(pool);
        }
      }

      if (insertResult.error) {
        if (fowlService.isChickenCodeUniqueViolation(insertResult.error)) {
          toastMessage(
            'Could not register chicken: identifier was taken by another concurrent registration. Please try again.',
            'error'
          );
        } else {
          toastMessage(`Database Error: ${insertResult.error}`, 'error');
        }
        return;
      }

      insertedFowlId = insertResult.id ?? null;
      if (selectedImage && selectedPhotoThumbnail && insertResult.id != null) {
        setUploadingImage(true);
        setPhotoUploadProgress(0);
        setPhotoUploadError(null);
        const photoSignal = beginPhotoUpload();

        const rollbackNewFowl = async (baseMessage: string) => {
          const rollback = await fowlService.deleteFowl(insertResult.id!);
          if (rollback.error) {
            console.error('[chicken-photo] failed to roll back chicken after photo failure', {
              fowlId: insertResult.id,
              error: rollback.error,
            });
            setPhotoUploadError(
              `${baseMessage} The chicken was saved without a photo; open Edit to retry.`,
            );
            return false;
          }
          insertedFowlId = null;
          setPhotoUploadError(baseMessage);
          return true;
        };

        try {
          const photoResult = await uploadChickenPhoto(
            insertResult.id,
            selectedImage,
            selectedPhotoThumbnail,
            setPhotoUploadProgress,
            photoSignal,
          );
          endPhotoUpload();

          if (photoResult.error === CHICKEN_PHOTO_UPLOAD_CANCELLED) {
            toastMessage('Photo upload cancelled. The chicken was registered without a photo.', 'success');
          } else if (photoResult.error) {
            const message = photoResult.error;
            toastMessage(message, 'error');
            await rollbackNewFowl(message);
            setUploadingImage(false);
            setPhotoUploadProgress(0);
            return;
          } else if (photoResult.fullPath && photoResult.thumbPath) {
            uploadedPhotoPaths = [photoResult.fullPath, photoResult.thumbPath];
            const photoRow = await fowlService.updateFowl(insertResult.id, {
              photo_path: photoResult.fullPath,
              photo_thumb_path: photoResult.thumbPath,
              image_url: '',
            });
            if (photoRow.error) {
              await deleteChickenPhotoPaths(insertResult.id, uploadedPhotoPaths);
              uploadedPhotoPaths = [];
              const message = photoRow.error;
              toastMessage(message, 'error');
              await rollbackNewFowl(message);
              setUploadingImage(false);
              setPhotoUploadProgress(0);
              return;
            }
            // The DB now references these objects; the catch must not delete them.
            uploadedPhotoPaths = [];
          } else {
            const message = 'Photo upload failed: the server did not return photo paths.';
            toastMessage(message, 'error');
            await rollbackNewFowl(message);
            setUploadingImage(false);
            setPhotoUploadProgress(0);
            return;
          }
        } catch (photoError) {
          endPhotoUpload();
          await deleteChickenPhotoPaths(insertResult.id, uploadedPhotoPaths);
          uploadedPhotoPaths = [];
          const message =
            photoError instanceof Error ? photoError.message : String(photoError);
          console.error('[chicken-photo] unexpected create upload error', {
            fowlId: insertResult.id,
            error: message,
          });
          toastMessage(message, 'error');
          await rollbackNewFowl(message);
          setUploadingImage(false);
          setPhotoUploadProgress(0);
          return;
        }

        setUploadingImage(false);
        setPhotoUploadProgress(0);
      }

      // ── Success: show final ID, clean up form & trigger sync ──
      const finalDisplayCode = formatBirdCodeForDisplay(codeToUse);
      const finalIdLabel =
        role === 'sire' && !finalDisplayCode.toLowerCase().startsWith('cock')
          ? `${parentRoleLabel('sire')} ${finalDisplayCode}`
          : role === 'dam' && !finalDisplayCode.toLowerCase().startsWith('hen')
            ? `${parentRoleLabel('dam')} ${finalDisplayCode}`
            : finalDisplayCode;
      toastMessage(`Chicken registered successfully (ID: ${finalIdLabel}).`, 'success');

      const createdGender = newGender || 'Rooster';
      resetCreateForm();
      clearCreateDraft();

      if (insertResult.id != null) {
        await refreshDescendantCompositions({ ...payload, id: insertResult.id } as FowlRecord, null);
      }
      fetchDatabaseResources();
      if (insertResult.id != null) options?.onCreated?.(insertResult.id);
      ui.setProfilingSubTab(isMaleHelper(createdGender) ? 'males' : 'females');
    } catch (err: unknown) {
      if (uploadedPhotoPaths.length > 0 && insertedFowlId != null) {
        await deleteChickenPhotoPaths(insertedFowlId, uploadedPhotoPaths);
      }
      toastMessage(`Registration Failure: ${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setLoading(false);
      setUploadingImage(false);
    }
  }, [registrationType, newName, newBreed, newGender, newBirthdate, age, weight, height, newLegColor, sireName, damName, sirePct, damPct, birdCode, wingBand, newDeclaredComposition, setNewDeclaredComposition, takenCodes, newColor, newColorCategory, newGrowthStage, newBehaviorTrait, newEyeVariant, selectedImage, selectedPhotoThumbnail, beginPhotoUpload, endPhotoUpload, computedBloodlinePct, selectedStrains, availableStrains, refreshDescendantCompositions, fetchDatabaseResources, clearCreateDraft, resetCreateForm, setPhotoUploadError, ui, fowls, autoCalcAge, unitPrefs]);



  const handleSetSireMaterial = useCallback(async (fowl: FowlRecord) => {
    setLoading(true);
    const result = await fowlService.setSireMaterial(fowl.id);
    if (result.error) {
      toastMessage(`Failed to designate ${fowl.name} as Breeding Stock: ${result.error}`, 'error');
    } else {
      toastMessage(`${fowl.name} is now designated as Breeding Stock.`, 'success');
      if (ui.selectedFowlForDetails?.id === fowl.id) ui.setSelectedFowlForDetails(null);
      fetchDatabaseResources();
    }
    setLoading(false);
  }, [fetchDatabaseResources, ui]);

  const handleSetConditionStatus = useCallback(async (fowl: FowlRecord, value: string) => {
    setLoading(true);
    const result = await fowlService.setConditionStatus(fowl.id, value);
    if (result.error) {
      toastMessage(`Failed to update ${fowl.name}'s condition: ${result.error}`, 'error');
    } else {
      toastMessage(`${fowl.name}'s condition set to ${value}.`, 'success');
      fetchDatabaseResources();
    }
    setLoading(false);
  }, [fetchDatabaseResources]);

  const handleSetBreedingRole = useCallback(
    async (fowl: FowlRecord, role: 'none' | 'breeder' | 'material') => {
      setLoading(true);
      const result = await fowlService.setBreedingRole(fowl.id, role);
      if (result.error) {
        toastMessage(`Failed to update ${fowl.name}'s breeding role: ${result.error}`, 'error');
      } else {
        const label = role === 'none' ? 'no breeding role' : role === 'breeder' ? 'Breeder' : 'Material';
        toastMessage(`${fowl.name} is now recorded as ${label}.`, 'success');
        fetchDatabaseResources();
      }
      setLoading(false);
    },
    [fetchDatabaseResources],
  );

  const handlePromoteToBreeder = useCallback(
    async (
      fowl: FowlRecord,
      targetRole: 'Breeding Male' | 'Breeding Female',
      customCode?: string,
    ): Promise<{ success: boolean; breederCode?: string; error?: string }> => {
      const isMaleTarget = targetRole === 'Breeding Male';
      if (
        (isMaleTarget && !isMaleHelper(fowl.gender)) ||
        (!isMaleTarget && !isFemaleHelper(fowl.gender))
      ) {
        const error = parentSexMismatchMessage(isMaleTarget ? 'sire' : 'dam', fowl);
        toastMessage(error, 'error');
        return { success: false, error };
      }

      setLoading(true);
      const takenCodes = buildCodeSet(
        fowls.map((f) => f.chicken_code || f.bird_code).filter(Boolean) as string[],
      );
      const assignedCode =
        (customCode || '').trim() || nextFoundationCode(isMaleTarget ? 'Male' : 'Female', takenCodes);
      const birthCode = (fowl.birth_code || fowl.bird_code || fowl.chicken_code || '').trim();

      const result = await fowlService.promoteToBreeder(fowl.id, {
        targetRole,
        breederCode: assignedCode,
        birthCode,
      });

      if (result.error) {
        toastMessage(`Failed to promote ${fowl.name}: ${result.error}`, 'error');
        setLoading(false);
        return { success: false, error: result.error };
      }

      setFowls((prev) =>
        prev.map((f) =>
          f.id === fowl.id
            ? {
                ...f,
                registry_role: targetRole,
                breeding_role: 'breeder',
                bird_code: assignedCode,
                chicken_code: assignedCode,
                birth_code: birthCode,
                status: 'Active',
                activity_status: 'active',
              }
            : f,
        ),
      );

      toastMessage(
        `${fowl.name} promoted to ${targetRole} (${assignedCode})! Birth code preserved as ${birthCode}.`,
        'success',
      );
      await fetchDatabaseResources();
      setLoading(false);
      return { success: true, breederCode: assignedCode };
    },
    [fowls, fetchDatabaseResources, setFowls],
  );

  const handleSaveFowlNotes = useCallback(async (fowl: FowlRecord, notes: string) => {
    setLoading(true);
    const result = await fowlService.updateFowl(fowl.id, { notes });
    if (result.error) {
      toastMessage(`Failed to save notes: ${result.error}`, 'error');
    } else {
      toastMessage(`Notes saved for ${fowl.name}.`, 'success');
      fetchDatabaseResources();
    }
    setLoading(false);
  }, [fetchDatabaseResources]);

  const handleSetActiveStatus = useCallback(async (fowl: FowlRecord) => {
    setLoading(true);
    const result = await fowlService.setFowlActive(fowl.id);
    if (result.error) {
      toastMessage(`Failed to return ${fowl.name} to Active: ${result.error}`, 'error');
    } else {
      toastMessage(`${fowl.name} is back to Active status.`, 'success');
      if (ui.selectedFowlForDetails?.id === fowl.id) ui.setSelectedFowlForDetails(null);
      fetchDatabaseResources();
    }
    setLoading(false);
  }, [fetchDatabaseResources, ui]);

  const handleArchiveFowlWithReason = useCallback(async (draft?: ArchiveDraft) => {
    if (!ui.selectedFowlForArchive) return;
    const d: ArchiveDraft = {
      kind: draft?.kind ?? archiveReasonInput,
      note: draft?.note ?? archiveReasonNote,
      retiredScope: draft?.retiredScope ?? null,
      returnDate: draft?.returnDate ?? null,
    };
    const issue = archiveDraftIssue(d);
    if (issue) {
      toastMessage(issue, 'error');
      return;
    }
    setLoading(true);
    const result = await fowlService.archiveFowl(ui.selectedFowlForArchive.id, {
      kind: d.kind,
      note: d.note,
      retiredScope: d.retiredScope,
      returnDate: d.returnDate,
    });
    if (result.error) {
      toastMessage(result.error, 'error');
    } else {
      toastMessage(
        `${ui.selectedFowlForArchive.name} archived — ${archiveKindLabel(d.kind)}.`,
        'warning',
      );
      setArchiveReasonNote('');
      if (ui.selectedFowlForDetails?.id === ui.selectedFowlForArchive.id) ui.setSelectedFowlForDetails(null);
      ui.setSelectedFowlForArchive(null);
      fetchDatabaseResources();
    }
    setLoading(false);
  }, [archiveReasonInput, archiveReasonNote, fetchDatabaseResources, ui]);

  const handleArchiveFowlOnly = useCallback(async (id: number) => {
    setLoading(true);
    const result = await fowlService.archiveFowl(id);
    if (result.error) {
      toastMessage(result.error, 'error');
    } else {
      toastMessage('Chicken archived successfully.', 'warning');
      if (ui.selectedFowlForDetails?.id === id) ui.setSelectedFowlForDetails(null);
      fetchDatabaseResources();
    }
    setLoading(false);
  }, [fetchDatabaseResources, ui]);

  const handleRestoreFowlOnly = useCallback(async (id: number) => {
    setLoading(true);
    const result = await fowlService.restoreFowl(id);
    if (result.error) {
      toastMessage(result.error, 'error');
    } else {
      toastMessage('Node successfully restored to active family registry.', 'success');
      if (ui.selectedFowlForDetails?.id === id) ui.setSelectedFowlForDetails(null);
      fetchDatabaseResources();
    }
    setLoading(false);
  }, [fetchDatabaseResources, ui]);

  /**
   * UNUSED / UNREACHABLE IN CURRENT UI:
   * handlePermanentDelete is not invoked by any active user-facing button in the registry
   * (ui.pendingPermanentDelete is never populated by standard UI actions; birds are soft-lifecycle
   * via Archived or Deceased). Preserved for admin/maintenance parity; do not wire without approval.
   */
  const handlePermanentDelete = useCallback(async () => {
    const deleted = ui.pendingPermanentDelete;
    if (!deleted) return;
    ui.setPermanentDeleting(true);
    const photoPaths = [deleted.photo_path, deleted.photo_thumb_path].filter(
      (path): path is string => Boolean(path),
    );
    if (photoPaths.length > 0) {
      await deleteChickenPhotoPaths(deleted.id, photoPaths);
    }
    const result = await fowlService.deleteFowl(deleted.id);
    if (result.error) {
      toastMessage(result.error, 'error');
    } else {
      toastMessage(`${deleted.name} permanently deleted.`, 'success');
      if (ui.selectedFowlForDetails?.id === deleted.id) ui.setSelectedFowlForDetails(null);
      ui.setPendingPermanentDelete(null);
      setFowls(prev => prev.filter(f => f.id !== deleted.id));
      // The database already dropped the FK links (sire_id/dam_id, match.fowl_id)
      // and cascaded photos/status history, so the stored bloodline compositions
      // of every descendant are now wrong — rebuild them, then re-sync matches,
      // media and pairings so no orphaned rows linger on screen.
      await applyLineagePatches(planLineageRefreshAfterDelete({ deleted, fowls }));
      await fetchDatabaseResources();
    }
    ui.setPermanentDeleting(false);
  }, [ui, setFowls, applyLineagePatches, fowls, fetchDatabaseResources]);

  const handleMarkFowlDeceased = useCallback(async () => {
    if (!ui.selectedFowlForDeceased) return;
    const typedCause = deathReasonNote.replace(/[<>&"]/g, '').trim();
    if (deathReasonInput === 'Other' && !typedCause) {
      toastMessage('Type the cause of death before confirming (Other).', 'error');
      return;
    }
    const finalCause = deathReasonInput === 'Other' ? typedCause : deathReasonInput;
    setLoading(true);
    const result = await fowlService.markFowlDeceased(ui.selectedFowlForDeceased.id, finalCause);
    if (result.error) {
      toastMessage(result.error, 'error');
    } else {
      toastMessage('Chicken node recorded under mortality archive log.', 'error');
      setDeathReasonNote('');
      if (ui.selectedFowlForDetails?.id === ui.selectedFowlForDeceased.id) ui.setSelectedFowlForDetails(null);
      ui.setSelectedFowlForDeceased(null);
      fetchDatabaseResources();
    }
    setLoading(false);
  }, [deathReasonInput, deathReasonNote, fetchDatabaseResources, ui]);

  const handleOpenEditModal = useCallback((fowl: FowlRecord) => {
    ui.setEditingFowl(fowl);
    setEditName(fowl.name);
    setEditBreed(fowl.breed);
    setEditGender(fowl.gender);
    setEditColorCategory(fowl.color_category || '');
    setEditColor(fowl.feather_color || fowl.color || '');
    setEditBehaviorTrait(fowl.trait || fowl.behavior_trait || '');
    setEditEyeVariant(fowl.eye_variant || 'Standard Eye');
    const parsedAge = fowl.age ? Number(fowl.age.replace(/[^0-9.]/g, '')) : 0;
    setEditAge(fowl.age ? fowl.age.replace(' Months', '') : '');
    setEditBirthdate(fowl.birthdate || '');
    setEditGrowthStage(fowl.growth_stage || autoComputeGrowthStage(isNaN(parsedAge) ? 0 : parsedAge, fowl.gender));
    setEditWeight(weightFromStorage(fowl.weight, unitPrefs.weightUnit));
    setEditHeight(heightFromStorage(fowl.height, unitPrefs.heightUnit));
    setEditLegColor(fowl.leg_color || 'N/A');
    setEditSire(fowl.sire || '');
    setEditDam(fowl.dam || '');
    setEditSirePct(isFoundationStock(fowl.sire || '') ? 100 : (fowl.sire_pct ?? 0));
    setEditDamPct(isFoundationStock(fowl.dam || '') ? 100 : (fowl.dam_pct ?? 0));
    setEditBirdCode(birdCodeOf(fowl));
    setEditWingBand(fowl.wing_band || '');
    setEditDeclaredComposition(parseDeclaredComposition(fowl.declared_composition));
    setEditPhotoFile(null);
    setEditPhotoThumbnail(null);
    setEditPhotoRemoved(false);
    setEditPhotoUploadError(null);
  }, [ui, birdCodeOf, setEditDeclaredComposition, unitPrefs, setEditPhotoUploadError]);

  // Mirror edit values into sessionStorage while the modal is open so a
  // refresh or the Breed Registry round trip can restore them exactly.
  useEffect(() => {
    if (!ui.editingFowl) return;
    saveEditDraft(ui.editingFowl.id);
  }, [ui.editingFowl, saveEditDraft]);

  const handleUpdateFowl = useCallback(async (e: React.FormEvent): Promise<{ ok: boolean; error?: string }> => {
    e.preventDefault();
    if (!ui.editingFowl) return { ok: false, error: 'No chicken selected.' };
    setLoading(true);
    const failUpdate = (message: string) => {
      toastMessage(message, 'error');
      return { ok: false, error: message };
    };

    try {
      const sPct = editSirePct === '' || editSirePct === null || isNaN(Number(editSirePct)) ? 0 : Number(editSirePct);
      const dPct = editDamPct === '' || editDamPct === null || isNaN(Number(editDamPct)) ? 0 : Number(editDamPct);
      const editSireGen = generationOfNameHelper(editSire, fowls, new Map<string, number>(), new Set<string>());
      const editDamGen = generationOfNameHelper(editDam, fowls, new Map<string, number>(), new Set<string>());
      const editHasAnyParent = editSire.trim() !== '' || editDam.trim() !== '';
      const calculatedBloodline = 100;
      const editAutoParts = autoCalcAge ? getAgePartsHelper(editBirthdate) : null;

      // Validate identifier
      const submittedCode = String(editBirdCode ?? '').replace(/\s+/g, '');
      const originalCode = normalizeBirdCode(ui.editingFowl.bird_code);
      const codeToUse = submittedCode || originalCode;

      if (!isValidBirdCode(codeToUse)) {
        return failUpdate('Invalid Chicken Identifier: use letters, numbers only (max 24 chars).');
      }

      const hasSire = !!editSire.trim() && editSire.trim().toLowerCase() !== 'foundation stock';
      const hasDam = !!editDam.trim() && editDam.trim().toLowerCase() !== 'foundation stock';
      const isOffspring = hasSire || hasDam;
      const role: 'sire' | 'dam' | 'offspring' = isOffspring ? 'offspring' : isFemaleHelper(editGender) ? 'dam' : 'sire';

      if (codeToUse.toLowerCase() !== originalCode.toLowerCase()) {
        const formatCheck = validateIdentifierFormat(codeToUse, role);
        if (!formatCheck.valid) {
          return failUpdate(`Identifier Format Error: ${formatCheck.error}`);
        }

        const editingId = String(ui.editingFowl.id);
        const duplicateCode = Array.from(birdCodes.entries()).some(
          ([id, code]) => editingId !== id && code.toLowerCase() === codeToUse.toLowerCase()
        );
        if (duplicateCode) {
          return failUpdate(`Chicken Identifier "${codeToUse}" is already in use by another chicken. Pick another.`);
        }
      }

      // ── Unique name: one chicken per name (excluding the record being edited) ──
      const editKey = nameKey(sanitizeInput(editName));
      if (editKey && fowls.some((f) => f.id !== ui.editingFowl?.id && nameKey(f.name) === editKey)) {
        return failUpdate(`A chicken named "${editName.trim()}" already exists. Pick a unique name.`);
      }

      // ── Wing Banding: physical band number, unique across the farm ──
      const editBand = editWingBand.trim();
      const originalEditBand = (ui.editingFowl.wing_band || '').trim();
      const editBandChanged = editBand.toLowerCase() !== originalEditBand.toLowerCase();
      if (editBandChanged) {
        if (editBand && !isValidWingBand(editBand)) {
          return failUpdate(WING_BAND_ERROR);
        }
        const duplicateBand = fowls.some(
          (f) => f.id !== ui.editingFowl?.id && (f.wing_band || '').trim().toLowerCase() === editBand.toLowerCase()
        );
        if (editBand && duplicateBand) {
          return failUpdate(`Wing Band "${editBand}" is already in use. Pick another.`);
        }
      }

      const originalEditBreed = (ui.editingFowl.breed || '').trim();
      const registeredEditBreed = findStrainName(availableStrains, editBreed);
      const editBreedChanged =
        normalizeStrainSearch(editBreed) !== normalizeStrainSearch(originalEditBreed);
      const editBreedForSave =
        registeredEditBreed ?? (!editBreedChanged ? originalEditBreed : '');
      if (!editBreedForSave) {
        return failUpdate('Choose a registered breed or add it as a new one.');
      }

      const editComposition = computeBloodlineComposition(
        {
          id: ui.editingFowl.id,
          name: sanitizeInput(editName),
          breed: sanitizeInput(editBreedForSave),
          gender: editGender,
          sire: editSire.trim() ? sanitizeInput(editSire) : 'Foundation Stock',
          dam: editDam.trim() ? sanitizeInput(editDam) : 'Foundation Stock',
          declared_composition: !isOffspring ? editDeclaredComposition : null,
        } as FowlRecord,
        fowls
      );
      const editCompositionStats = getBloodlineStats(editComposition);

      const editSireValue = editSire.trim() ? sanitizeInput(editSire) : 'Foundation Stock';
      const editDamValue = editDam.trim() ? sanitizeInput(editDam) : 'Foundation Stock';
      const editing = ui.editingFowl;

      // Role/sex rule on changed parent fields; untouched legacy links stay editable.
      const editParentSexError = validateParentRoles(
        { sire: editSireValue, dam: editDamValue },
        fowls,
        {
          child: { id: editing.id, user_id: editing.user_id },
          previous: { sire: editing.sire, dam: editing.dam },
        }
      );
      if (editParentSexError) {
        return failUpdate(editParentSexError);
      }
      const resolvedParents = parentLinkIds(
        { id: editing.id, user_id: editing.user_id },
        editSireValue,
        editDamValue,
        fowls
      );
      // An unchanged parent name keeps its existing link even when the name is
      // ambiguous; only a renamed side is re-resolved (and may drop to null).
      const keptSireId =
        resolvedParents.sire_id ??
        (nameKey(editSireValue) === nameKey(editing.sire) ? editing.sire_id ?? null : null);
      const keptDamId =
        resolvedParents.dam_id ??
        (nameKey(editDamValue) === nameKey(editing.dam) ? editing.dam_id ?? null : null);

      if (Boolean(editPhotoFile) !== Boolean(editPhotoThumbnail)) {
        const message = 'The photo is still processing. Wait a moment and try again.';
        setEditPhotoUploadError(message);
        setUploadingImage(false);
        setPhotoUploadProgress(0);
        return failUpdate(message);
      }

      let nextPhotoPath = editing.photo_path ?? null;
      let nextPhotoThumbPath = editing.photo_thumb_path ?? null;
      let uploadedPhotoPaths: string[] = [];
      const photoChanged = Boolean(editPhotoFile || editPhotoRemoved);
      const previousPhotoPaths = [editing.photo_path, editing.photo_thumb_path];

      if (editPhotoFile && editPhotoThumbnail) {
        setUploadingImage(true);
        setPhotoUploadProgress(0);
        setEditPhotoUploadError(null);
        const photoSignal = beginPhotoUpload();
        const photoResult = await uploadChickenPhoto(
          editing.id,
          editPhotoFile,
          editPhotoThumbnail,
          setPhotoUploadProgress,
          photoSignal,
        );
        endPhotoUpload();
        if (photoResult.error === CHICKEN_PHOTO_UPLOAD_CANCELLED) {
          setUploadingImage(false);
          setPhotoUploadProgress(0);
          return { ok: false, error: '' };
        }
        if (photoResult.error) {
          setUploadingImage(false);
          setPhotoUploadProgress(0);
          setEditPhotoUploadError(photoResult.error);
          return failUpdate(photoResult.error);
        }
        nextPhotoPath = photoResult.fullPath ?? null;
        nextPhotoThumbPath = photoResult.thumbPath ?? null;
        uploadedPhotoPaths = [nextPhotoPath, nextPhotoThumbPath].filter(
          (path): path is string => Boolean(path),
        );
      } else if (editPhotoRemoved) {
        nextPhotoPath = null;
        nextPhotoThumbPath = null;
      }

      const payload: Record<string, unknown> = {
        name: sanitizeInput(editName),
        breed: sanitizeInput(editBreedForSave),
        gender: editGender,
        color: editColor,
        color_category: editColorCategory,
        growth_stage: editAutoParts ? autoComputeGrowthStage(editAutoParts.totalMonths, editGender || 'Rooster') : editGrowthStage,
        behavior_trait: editBehaviorTrait,
        eye_variant: editEyeVariant,
        birthdate: editBirthdate || null,
        age: editAutoParts
          ? `${editAutoParts.totalMonths} Months`
          : editAge && !isNaN(Number(editAge))
          ? `${Number(editAge)} Months`
          : 'N/A',
        weight: editWeight ? weightToStorage(editWeight, unitPrefs.weightUnit) : '',
        height: editHeight ? heightToStorage(editHeight, unitPrefs.heightUnit) : '',
        leg_color: editLegColor.trim() ? editLegColor.trim() : 'N/A',
        sire: editSireValue,
        dam: editDamValue,
        sire_id: keptSireId,
        dam_id: keptDamId,
        sire_pct: sPct,
        dam_pct: dPct,
        bloodline_pct: editCompositionStats?.specificPct ?? calculatedBloodline,
        bloodline_composition: editComposition,
        bird_code: codeToUse,
        wing_band: editBand || null
      };

      // Only include declared_composition if changed, preventing missing-column error on ordinary edits
      const prevDeclared = parseDeclaredComposition(ui.editingFowl.declared_composition);
      const prevJson = JSON.stringify(prevDeclared ?? null);
      const targetDeclared = (!isOffspring && editDeclaredComposition && editDeclaredComposition.length > 0)
        ? editDeclaredComposition
        : null;
      const targetJson = JSON.stringify(targetDeclared);
      if (prevJson !== targetJson) {
        payload.declared_composition = targetDeclared;
      }

      if (photoChanged) {
        payload.photo_path = nextPhotoPath;
        payload.photo_thumb_path = nextPhotoThumbPath;
        payload.image_url = '';
      }

      const result = await fowlService.updateFowl(ui.editingFowl.id, payload);
      if (result.error) {
        if (uploadedPhotoPaths.length > 0) {
          await deleteChickenPhotoPaths(ui.editingFowl.id, uploadedPhotoPaths);
        }
        if (isChickenPhotoSetupError(result.error)) {
          throw new Error(CHICKEN_PHOTO_SETUP_MESSAGE);
        }
        throw new Error(result.error);
      }

      if (photoChanged) {
        const keep = new Set(uploadedPhotoPaths);
        const stale = previousPhotoPaths.filter(
          (path): path is string => Boolean(path) && !keep.has(path as string),
        );
        if (stale.length > 0) {
          await deleteChickenPhotoPaths(ui.editingFowl.id, stale);
        }
        setEditPhotoFile(null);
        setEditPhotoThumbnail(null);
        setEditPhotoRemoved(false);
        setEditPhotoUploadError(null);
      }

      if (codeToUse.toLowerCase() !== originalCode.toLowerCase()) {
        const { data: { user } } = await supabase.auth.getUser();
        await supabase.from('fowl_status_history').insert([{
          fowl_id: ui.editingFowl.id,
          field: 'bird_code',
          old_value: originalCode || null,
          new_value: codeToUse,
          reason: 'Manual identifier override',
          note: `Identifier updated from ${originalCode || 'None'} to ${codeToUse}`,
          changed_by: user?.id ?? null,
        }]);
      }

      toastMessage('GalloTrack Node object updated in cloud cluster.', 'success');
      const editedRoot = {
        ...ui.editingFowl,
        name: String(payload.name),
        breed: String(payload.breed),
        gender: String(payload.gender),
        sire: String(payload.sire),
        dam: String(payload.dam),
        bloodline_pct: Number(payload.bloodline_pct),
        bloodline_composition: payload.bloodline_composition as BloodlineComposition,
        declared_composition: (!isOffspring && editDeclaredComposition && editDeclaredComposition.length > 0)
          ? editDeclaredComposition
          : null,
      } as FowlRecord;
      await refreshDescendantCompositions(editedRoot, ui.editingFowl.name);
      clearEditDraft(ui.editingFowl.id);
      ui.setEditingFowl(null);
      fetchDatabaseResources();
      return { ok: true };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      const photoSetupFailure =
        message === CHICKEN_PHOTO_SETUP_MESSAGE ||
        /photo_|chicken-photos|bucket\s+not\s+found/i.test(message);
      const displayMessage = photoSetupFailure
        ? CHICKEN_PHOTO_SETUP_MESSAGE
        : `Update Cluster Failure: ${message}`;
      toastMessage(displayMessage, 'error');
      return { ok: false, error: displayMessage };
    } finally {
      setLoading(false);
      setUploadingImage(false);
      setPhotoUploadProgress(0);
    }
  }, [editName, editBreed, editGender, editColor, editColorCategory, editGrowthStage, editBehaviorTrait, editEyeVariant, editBirthdate, editAge, editWeight, editHeight, editLegColor, editSire, editDam, editSirePct, editDamPct, editBirdCode, editWingBand, editDeclaredComposition, editPhotoFile, editPhotoThumbnail, editPhotoRemoved, setEditPhotoUploadError, beginPhotoUpload, endPhotoUpload, birdCodes, fowls, availableStrains, refreshDescendantCompositions, fetchDatabaseResources, clearEditDraft, ui, autoCalcAge, unitPrefs]);

  // ── Local helper wrappers ──
  const generationOfLocal = useCallback((f: FowlRecord) => generationOfHelper(f, fowls), [fowls]);
  const parentBloodlinePctLocal = useCallback((f: FowlRecord) => parentBloodlinePctHelper(f, fowls), [fowls]);
  const getSiblingRelationsLocal = useCallback((f: FowlRecord) => getSiblingRelationsHelper(f, fowls), [fowls]);

  const value: FowlContextValue = {
    ...formState,
    deleteCustomStrain,
    deleteCustomLegColor,
    fowls, setFowls, activeFowls, sireMaterialFowls, maleActiveFowls, femaleActiveFowls, archivedFowls, deceasedFowls, registryLists, registryCounts,
    matchHistory, setMatchHistory, matchMedia, breedingPairs, loading, setLoading, loadError,
    pairingAnalytics: analytics.pairingAnalytics,
    crossbreedChartData: analytics.crossbreedChartData,
    winRatePct: analytics.winRatePct,
    winsCount: analytics.winsCount,
    lossesCount: analytics.lossesCount,
    monthLabels: analytics.monthLabels,
    matchesByMonth: analytics.matchesByMonth,
    winsByMonth: analytics.winsByMonth,
    activeSpark: analytics.activeSpark,
    populationHistory: analytics.populationHistory,
    trendWinRate: analytics.trendWinRate,
    upcomingMilestones: analytics.upcomingMilestones,
    dateRangeLabel: analytics.dateRangeLabel,
    nextNodeId,
    dataCompleteness, validationPassed, bloodlineVerified, computedBloodlinePct,
    birdCodes, birdCodeOf, suggestedBirdCode, previewComposition, previewBloodlineStats, bloodlineStatsOf, bloodlineStatsById,
    pendingRetryPatches, retryPendingLineagePatches,
    offspringGenInfo, sireGenInfo, damGenInfo, sireGen, damGen,
    handleAddFowl, handleUpdateFowl,
    handleOpenEditModal, handleArchiveFowlOnly, handleArchiveFowlWithReason,
    handleRestoreFowlOnly, handlePermanentDelete, handleMarkFowlDeceased,
    handleSetSireMaterial, handleSetActiveStatus,
    handleSetConditionStatus, handleSetBreedingRole, handlePromoteToBreeder, handleSaveFowlNotes,
    fetchDatabaseResources, refreshStrains,
    saveCreateDraft, restoreCreateDraft, clearCreateDraft,
    saveEditDraft, restoreEditDraft, clearEditDraft,
    selectCreatedBreed, resetCreateForm,
    generationOf: generationOfLocal,
    parentBloodlinePct: parentBloodlinePctLocal,
    getSiblingRelations: getSiblingRelationsLocal,
    getAgeParts: getAgePartsHelper,
    getAgeLabel,
    getAgeExact,
    getAgeMetrics,
    generationPurity,
    generationInfo,
    bloodlineOf,
    getMilestoneInfo: getMilestoneInfoHelper,
    getArchiveBadgeStyle,
    autoComputeGrowthStage,
    matchSurvivability,
    isMale: isMaleHelper,
    isFemale: isFemaleHelper,
    isFoundationStock,
    generateBloodlineReport: (fowl: FowlRecord) => {
      const report = generateBloodlineReport(fowl, fowls, matchHistory);
      const colorReport = generateColorReport(
        fowl.leg_color || '',
        fowl.color_category || '',
        fowls.find(f => f.name === fowl.sire)?.leg_color,
        fowls.find(f => f.name === fowl.dam)?.leg_color,
        fowls.find(f => f.name === fowl.sire)?.color_category,
        fowls.find(f => f.name === fowl.dam)?.color_category
      );
      const regWeight = (fowl.structural_weight !== undefined && fowl.structural_weight !== null && fowl.structural_weight !== '')
        ? String(fowl.structural_weight)
        : (fowl.weight || '');
      const regHeight = (fowl.structural_height !== undefined && fowl.structural_height !== null && fowl.structural_height !== '')
        ? String(fowl.structural_height)
        : (fowl.height || '');
      const breedCompliance = generateBreedCompliance(
        fowl.breed || '',
        regWeight,
        regHeight,
        fowl.leg_color || '',
        fowl.color_category || '',
        fowl.gender,
        fowl.registry_role
      );
      return { ...report, colorReport, breedCompliance };
    },
    getFarmBloodlineSummary: () => generateFarmBloodlineSummary(fowls, matchHistory),
    deathReasonInput, setDeathReasonInput,
    deathReasonNote, setDeathReasonNote,
    archiveReasonInput, setArchiveReasonInput,
    archiveReasonNote, setArchiveReasonNote,
    breakdownTab, setBreakdownTab,
    dateRangePreset, setDateRangePreset,
    dateRangeCustom, setDateRangeCustom,
    dateRangeOpen, setDateRangeOpen,
  };

  return <FowlContext.Provider value={value}>{children}</FowlContext.Provider>;
}

export function FowlProviderWrapper({ children }: { children: React.ReactNode }) {
  return (
    <FowlFormStateProvider>
      <FowlProviderInternal>{children}</FowlProviderInternal>
    </FowlFormStateProvider>
  );
}

