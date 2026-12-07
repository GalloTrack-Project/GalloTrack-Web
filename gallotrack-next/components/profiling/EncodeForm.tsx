'use client';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import type { FowlRecord, DeclaredBreedShare } from '@/lib/types';
import {
  validateDeclaredComposition,
  computePedigreeComposition,
  type BloodlineStats,
  type BloodlineComposition,
} from '@/lib/bloodline-composition';
import ParentSelector from '@/components/modals/ParentSelector';
import ComboboxInput from '@/components/ui/ComboboxInput';
import BloodlineBreakdown from '@/components/BloodlineBreakdown';
import DeclaredCompositionEditor from './DeclaredCompositionEditor';
import { useUnitPrefs, weightUnitLabel, heightUnitLabel } from '@/lib/units';
import {
  formatBirdCodeForDisplay,
  validateIdentifierFormat,
  checkParentageMatch,
  normalizeBirdCode,
} from '@/lib/bird-code';
import { isFoundationStock, isCustomOption, normalizeOptionValue, isMale, isFemale } from '@/lib/helpers';
import { parentRoleLabel } from '@/lib/parent-role-labels';
import { isOffspringRegistration, type RegistrationType } from '@/lib/registration-type';
import { GENDER_CLASS_OPTIONS } from '@/lib/gender-class';
import { useRegistryOptions } from '@/lib/hooks/use-registry-options';
import { mergeOptions } from '@/lib/lifecycle';
import { isActiveStatus, validateOffspringBirthdate } from '@/lib/registry-roles';
import {
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  Edit3,
  Lock,
  Plus,
  RotateCcw,
  X,
  AlertTriangle,
} from 'lucide-react';
import { useT } from '@/lib/i18n';
import ChickenPhotoField from '@/components/ChickenPhotoField';
import { useFowlFormStateOptional } from '@/lib/contexts/fowl-form-context';
import { findStrainName, mergeStrainNames, strainMatchesQuery } from '@/lib/strain-options';
import { createRegisteredBreed } from '@/lib/services/strain-service';
import { toastMessage } from '@/lib/toast-bus';
import type { DraftRestoreResult } from '@/lib/fowl-draft';
import { ValidationSummaryPanel } from './validation/ValidationSummaryPanel';
import { ValidationErrorSummary } from './validation/ValidationErrorSummary';
import { focusValidationField } from './validation/focus-validation-field';
import { Z_LAYERS } from '@/lib/ui-layers';
import type { StatusTone, ValidationFieldItem } from './validation/types';

type Props = {
  fowls: FowlRecord[];
  registrationType?: RegistrationType;
  setRegistrationType?: (v: RegistrationType) => void;
  newName: string;
  setNewName: (v: string) => void;
  newBreed: string;
  setNewBreed: (v: string) => void;
  newGender: string;
  setNewGender: (v: string) => void;
  newColor?: string;
  setNewColor?: (v: string) => void;
  newBehaviorTrait?: string;
  setNewBehaviorTrait?: (v: string) => void;
  newBirthdate: string;
  handleNewBirthdateChange: (val: string) => void;
  age: string;
  handleAgeChange: (val: string) => void;
  newGrowthStage: string;
  setNewGrowthStage: (v: string) => void;
  height: string;
  setHeight: (v: string) => void;
  weight: string;
  setWeight: (v: string) => void;
  newLegColor: string;
  setNewLegColor: (v: string) => void;
  availableLegColors: string[];
  customLegColorNames: Set<string>;
  deleteCustomLegColor: (name: string) => Promise<void>;
  legColorQuery: string;
  setLegColorQuery: (v: string) => void;
  legColorOpen: boolean;
  setLegColorOpen: (v: boolean | ((o: boolean) => boolean)) => void;
  sireName: string;
  setSireName: (v: string) => void;
  damName: string;
  setDamName: (v: string) => void;
  birdCode: string;
  setBirdCode: (v: string) => void;
  wingBand: string;
  setWingBand: (v: string) => void;
  newDeclaredComposition?: DeclaredBreedShare[] | null;
  setNewDeclaredComposition?: (v: DeclaredBreedShare[] | null) => void;
  suggestedBirdCode: string;
  previewBloodlineStats: BloodlineStats | null;
  selectedImage: File | null;
  setSelectedImage: (f: File | null) => void;
  imagePreview: string;
  setImagePreview: (v: string) => void;
  strainQuery: string;
  setStrainQuery: (v: string) => void;
  strainOpen: boolean;
  setStrainOpen: (v: boolean | ((o: boolean) => boolean)) => void;
  availableStrains: string[];
  selectedStrains: string[];
  addStrain: (strain: string, options?: { newlyRegistered?: boolean }) => void;
  removeStrain: (index: number) => void;
  refreshStrains: () => Promise<void>;
  loading: boolean;
  uploadingImage: boolean;
  nextNodeId: string;
  dataCompleteness: number;
  validationPassed: boolean;
  bloodlineVerified: boolean;
  computedBloodlinePct: number;
  offspringGenInfo: { short: string; label: string };
  sireGenInfo: { short: string; label: string };
  damGenInfo: { short: string; label: string };
  sireGen: number;
  damGen: number;
  generationPurity: (gen: number) => number;
  handleAddFowl: (e: React.FormEvent) => void;
  autoCalcAge: boolean;
  getAutoCalcAge: () => boolean;
  canEditPhoto?: boolean;
  /** Opens the Breed Registry without leaving the registration form. */
  onAddBreeds?: () => void;
  /** Whether this account can create breeds in the shared registry. */
  canCreateBreed?: boolean;
  /** Restores a saved registration draft on mount. */
  restoreDraft?: () => DraftRestoreResult;
  /** Clears the draft and leaves the registration form. */
  onCancel?: () => void;
};

export default function EncodeForm({
  fowls,
  registrationType: controlledRegistrationType,
  setRegistrationType: controlledSetRegistrationType,
  newName, setNewName,
  newBreed, setNewBreed,
  newGender, setNewGender,
  newBirthdate, handleNewBirthdateChange,
  age, handleAgeChange,
  newGrowthStage, setNewGrowthStage,
  height, setHeight,
  weight, setWeight,
  setNewLegColor,
  availableLegColors,
  customLegColorNames,
  deleteCustomLegColor,
  legColorQuery, setLegColorQuery,
  legColorOpen, setLegColorOpen,
  sireName, setSireName,
  damName, setDamName,
  birdCode, setBirdCode,
  wingBand, setWingBand,
  newDeclaredComposition,
  setNewDeclaredComposition,
  suggestedBirdCode, previewBloodlineStats,
  selectedImage, setSelectedImage,
  setImagePreview,
  strainQuery, setStrainQuery,
  strainOpen, setStrainOpen,
  availableStrains,
  selectedStrains, addStrain, removeStrain, refreshStrains,
  loading, uploadingImage,
  nextNodeId, dataCompleteness,
  validationPassed, bloodlineVerified,
  computedBloodlinePct, offspringGenInfo,
  sireGenInfo, damGenInfo,
  sireGen, damGen,
  generationPurity,
  handleAddFowl,
  autoCalcAge,
  getAutoCalcAge,
  canEditPhoto = true,
  onAddBreeds,
  canCreateBreed = true,
  restoreDraft,
  onCancel,
  newColor = '',
  setNewColor,
  newBehaviorTrait = '',
  setNewBehaviorTrait,
}: Props) {
  const { t } = useT();
  const unitPrefs = useUnitPrefs();
  const photoForm = useFowlFormStateOptional();
  const [localRegistrationType, setLocalRegistrationType] = useState<RegistrationType>('new');
  const activeRegistrationType = controlledRegistrationType ?? localRegistrationType;
  const setActiveRegistrationType = controlledSetRegistrationType ?? setLocalRegistrationType;
  const registrationIsOffspring = isOffspringRegistration(activeRegistrationType);
  const hasAnyParent = sireName.trim() !== '' || damName.trim() !== '';
  const strainInputRef = useRef<HTMLDivElement>(null);
  const strainDropdownRef = useRef<HTMLDivElement>(null);
  const strainInputElRef = useRef<HTMLInputElement>(null);
  const legColorInputRef = useRef<HTMLDivElement>(null);
  const [strainDropdownPos, setStrainDropdownPos] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null);
  const [legColorDropdownPos, setLegColorDropdownPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const [isManualOverride, setIsManualOverride] = useState(false);
  const [strainError, setStrainError] = useState<string | null>(null);
  const [strainHint, setStrainHint] = useState<string | null>(null);
  const [activeStrainIndex, setActiveStrainIndex] = useState(-1);
  const [strainAnnouncement, setStrainAnnouncement] = useState('');
  const [strainLoading, setStrainLoading] = useState(false);
  const [creatingBreed, setCreatingBreed] = useState(false);
  const [photoProcessing, setPhotoProcessing] = useState(false);
  const [registrationAttempted, setRegistrationAttempted] = useState(false);
  const [draftNotice, setDraftNotice] = useState<{ photoSelected: boolean } | null>(null);
  const draftRestoredRef = useRef(false);

  useEffect(() => {
    if (draftRestoredRef.current) return;
    draftRestoredRef.current = true;
    const result = restoreDraft?.();
    if (result?.restored) {
      setDraftNotice({ photoSelected: result.photoSelected });
    }
  }, [restoreDraft]);

  const birthdateValidation = useMemo(
    () =>
      validateOffspringBirthdate(
        newBirthdate,
        registrationIsOffspring ? sireName : '',
        registrationIsOffspring ? damName : '',
        fowls,
      ),
    [newBirthdate, registrationIsOffspring, sireName, damName, fowls],
  );

  const hasSire = !!sireName.trim() && sireName.trim().toLowerCase() !== 'foundation stock';
  const hasDam = !!damName.trim() && damName.trim().toLowerCase() !== 'foundation stock';
  const isOffspring = registrationIsOffspring;
  const currentRole: 'sire' | 'dam' | 'offspring' = registrationIsOffspring
    ? 'offspring'
    : newGender === 'Hen' || newGender === 'Female'
      ? 'dam'
      : 'sire';
  const hasLineageParents = registrationIsOffspring && hasAnyParent;

  const registeredSires = fowls.filter(
    (f) => isActiveStatus(f) && isMale(f.gender) && (f.name || '').trim() && !isFoundationStock(f.name),
  );
  const registeredDams = fowls.filter(
    (f) => isActiveStatus(f) && isFemale(f.gender) && (f.name || '').trim() && !isFoundationStock(f.name),
  );
  const selectedSireFowl = fowls.find(
    (f) => f.name.trim().toLowerCase() === sireName.trim().toLowerCase(),
  );
  const selectedDamFowl = fowls.find(
    (f) => f.name.trim().toLowerCase() === damName.trim().toLowerCase(),
  );
  const bothParentsRegistered = Boolean(selectedSireFowl && selectedDamFowl);
  const pairOffspringCount = bothParentsRegistered
    ? fowls.filter(
        (f) =>
          f.sire.trim().toLowerCase() === sireName.trim().toLowerCase() &&
          f.dam.trim().toLowerCase() === damName.trim().toLowerCase(),
      ).length
    : 0;
  const identifierReady =
    Boolean(suggestedBirdCode) &&
    (registrationIsOffspring ? bothParentsRegistered : Boolean(newGender.trim()));
  const identifierMessage = identifierReady
    ? ''
    : registrationIsOffspring
      ? !sireName.trim() || !damName.trim()
        ? t('registry.identifierSelectParents')
        : t('registry.identifierNeedRegisteredParents')
      : !newGender.trim()
        ? t('registry.identifierSelectGender')
        : t('registry.identifierPending');

  function changeRegistrationType(next: RegistrationType) {
    if (next === activeRegistrationType) return;
    setActiveRegistrationType(next);
    setIsManualOverride(false);
    setBirdCode('');
  }

  function changeSire(value: string) {
    setSireName(value);
    setIsManualOverride(false);
    setBirdCode('');
  }

  function changeDam(value: string) {
    setDamName(value);
    setIsManualOverride(false);
    setBirdCode('');
  }

  function changeGender(value: string) {
    setNewGender(value);
    setIsManualOverride(false);
    setBirdCode('');
  }
  const breedOptions = useMemo(() => mergeStrainNames(availableStrains), [availableStrains]);
  const registeredTypedBreed = findStrainName(availableStrains, newBreed);
  const effectiveBreed =
    selectedStrains.length > 0
      ? selectedStrains.join(', ')
      : (registeredTypedBreed ?? '');
  const typedStrain = strainQuery.trim();
  const matchingStrains = breedOptions.filter((strain) =>
    strainMatchesQuery(strain, typedStrain),
  );
  const hasExactStrainMatch = findStrainName(availableStrains, typedStrain) !== null;
  const breedsLoading =
    (loading || strainLoading) && availableStrains.length === 0;

  useEffect(() => {
    const trimmed = newBreed.trim();
    if (!trimmed) return;
    const match = findStrainName(breedOptions, trimmed);
    if (match && match !== newBreed) setNewBreed(match);
  }, [breedOptions, newBreed, setNewBreed]);

  const focusStrainField = () => {
    const input = strainInputElRef.current;
    if (!input) return;
    input.focus();
    input.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  };

  const handleStrainChange = (value: string) => {
    setStrainQuery(value);
    setActiveStrainIndex(-1);
    setStrainHint(null);
    const trimmed = value.trim();
    const registered = findStrainName(availableStrains, trimmed);
    setStrainQuery(registered ?? value);
    setNewBreed(registered ?? value);
    setStrainOpen(true);
    if (trimmed) setStrainError(null);
    setStrainAnnouncement(
      trimmed && !registered ? t('registry.noMatchingBreedPressEnter') : '',
    );
  };

  const addSelectedStrain = (
    strain: string,
    options?: { newlyRegistered?: boolean },
  ) => {
    const trimmed = strain.trim();
    if (!trimmed) return;
    const alreadySelected = selectedStrains.some(
      (value) => value.toLowerCase() === trimmed.toLowerCase(),
    );
    addStrain(trimmed, options);
    if (!alreadySelected) {
      setStrainAnnouncement(
        t('registry.strainAddedAnnouncement', { strain: trimmed }),
      );
    }
  };

  const handleAddTypedBreed = async () => {
    const trimmed = strainQuery.trim();
    if (!trimmed || creatingBreed) return;
    if (!canCreateBreed) {
      setStrainHint(t('registry.askOwnerToRegisterBreed'));
      setStrainAnnouncement(t('registry.askOwnerToRegisterBreed'));
      return;
    }

    const existing = findStrainName(availableStrains, trimmed);
    if (existing) {
      addSelectedStrain(existing);
      setStrainError(null);
      setStrainHint(null);
      setStrainAnnouncement('');
      setStrainOpen(false);
      return;
    }

    setCreatingBreed(true);
    const result = await createRegisteredBreed(trimmed);
    if (!result.ok || !result.name) {
      setStrainError(t('registry.breedCreateFailed'));
      setCreatingBreed(false);
      return;
    }

    await refreshStrains();
    addSelectedStrain(result.name, { newlyRegistered: true });
    setNewBreed('');
    setStrainError(null);
    setStrainHint(null);
    setStrainAnnouncement(t('registry.breedAddedSelected'));
    toastMessage(t('registry.breedAddedSelected'), 'success');
    setStrainOpen(false);
    setCreatingBreed(false);
  };
  const removeSelectedStrain = (index: number) => {
    const strain = selectedStrains[index];
    if (!strain) return;
    removeStrain(index);
    setNewBreed('');
    setStrainQuery('');
    setStrainAnnouncement(
      t('registry.strainRemovedAnnouncement', { strain }),
    );
  };

  const toggleStrainOption = (strain: string) => {
    const selectedIndex = selectedStrains.findIndex(
      (value) => value.toLowerCase() === strain.toLowerCase(),
    );
    if (selectedIndex >= 0) {
      removeSelectedStrain(selectedIndex);
    } else {
      addSelectedStrain(strain);
    }
    setStrainQuery('');
    setStrainError(null);
    setStrainHint(null);
    setStrainOpen(false);
    setActiveStrainIndex(-1);
  };

  const commitStrain = (options: { focusOnError?: boolean } = {}) => {
    const trimmed = strainQuery.trim();
    if (!trimmed) {
      if (selectedStrains.length === 0) {
        setStrainError(t('registry.strainRequired'));
        if (options.focusOnError) focusStrainField();
      }
      setNewBreed('');
      setStrainQuery('');
      setStrainOpen(false);
      return;
    }
    if (loading) {
      setNewBreed(trimmed);
      setStrainOpen(false);
      return;
    }
    const registered = findStrainName(availableStrains, trimmed);
    if (!registered) {
      setStrainError(t('registry.chooseRegisteredBreedOrAdd'));
      setStrainAnnouncement(t('registry.noMatchingBreedPressEnter'));
      if (options.focusOnError) focusStrainField();
      setStrainOpen(true);
      return;
    }
    addSelectedStrain(registered);
    setStrainError(null);
    setStrainHint(null);
    setStrainOpen(false);
    setActiveStrainIndex(-1);
  };

  const handleStrainFocus = () => {
    setStrainOpen(true);
    setActiveStrainIndex(-1);
    void (async () => {
      setStrainLoading(true);
      try {
        await refreshStrains();
      } finally {
        setStrainLoading(false);
      }
    })();
  };

  const handleStrainBlur = () => {
    const trimmed = strainQuery.trim();
    const registered = findStrainName(availableStrains, trimmed);
    if (registered) {
      addSelectedStrain(registered);
      setStrainError(null);
      setStrainHint(null);
      setStrainAnnouncement('');
    } else if (trimmed) {
      setStrainHint(t('registry.noMatchingBreedPressEnter'));
      setStrainAnnouncement(t('registry.noMatchingBreedPressEnter'));
    } else {
      setStrainHint(null);
      setStrainAnnouncement('');
    }
    setStrainOpen(false);
    setActiveStrainIndex(-1);
  };

  const handleStrainKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!strainOpen) {
        setStrainOpen(true);
        setActiveStrainIndex(matchingStrains.length > 0 ? 0 : -1);
        return;
      }
      if (matchingStrains.length > 0) {
        setActiveStrainIndex((prev) => (prev + 1) % matchingStrains.length);
      }
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!strainOpen) {
        setStrainOpen(true);
        setActiveStrainIndex(matchingStrains.length > 0 ? matchingStrains.length - 1 : -1);
        return;
      }
      if (matchingStrains.length > 0) {
        setActiveStrainIndex(
          (prev) => (prev <= 0 ? matchingStrains.length - 1 : prev - 1),
        );
      }
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (
        strainOpen
        && activeStrainIndex >= 0
        && matchingStrains[activeStrainIndex]
      ) {
        toggleStrainOption(matchingStrains[activeStrainIndex]);
      } else if (typedStrain && !hasExactStrainMatch) {
        void handleAddTypedBreed();
      } else {
        commitStrain({ focusOnError: true });
      }
      return;
    }
    if (event.key === 'Backspace' && !strainQuery && selectedStrains.length > 0) {
      event.preventDefault();
      removeSelectedStrain(selectedStrains.length - 1);
      return;
    }
    if (event.key === 'Tab') {
      if (!strainQuery.trim() && selectedStrains.length === 0) {
        event.preventDefault();
        commitStrain({ focusOnError: true });
      } else {
        commitStrain();
      }
      return;
    }
    if (event.key === 'Escape') {
      setStrainOpen(false);
      setActiveStrainIndex(-1);
    }
  };

  const handleAddBreed = () => {
    setStrainOpen(false);
    onAddBreeds?.();
  };

  const pedigreeComposition = useMemo<BloodlineComposition | null>(() => {
    if (!hasLineageParents) return null;
    const draft = {
      id: -1,
      name: newName.trim() || '__preview__',
      breed: effectiveBreed,
      gender: newGender,
      sire: sireName,
      dam: damName,
    } as FowlRecord;
    return computePedigreeComposition(draft, fowls);
  }, [hasLineageParents, newName, effectiveBreed, newGender, sireName, damName, fowls]);

  const declaredValidation = useMemo(() => {
    if (!newDeclaredComposition || newDeclaredComposition.length === 0) {
      return { valid: true };
    }
    return validateDeclaredComposition(newDeclaredComposition, effectiveBreed, availableStrains, {
      isOffspring,
      pedigreeComposition,
    });
  }, [isOffspring, newDeclaredComposition, effectiveBreed, availableStrains, pedigreeComposition]);

  const requiredFields: ValidationFieldItem[] = [
    {
      key: 'name',
      label: t('registry.identifierName'),
      complete: newName.trim().length > 0,
      targetId: 'identifier-name',
    },
    {
      key: 'strain',
      label: t('registry.geneticStrain'),
      complete: selectedStrains.length > 0 || newBreed.trim().length > 0,
      targetId: 'genetic-strain',
    },
    {
      key: 'gender',
      label: t('registry.genderClass'),
      complete: newGender.trim().length > 0,
      targetId: 'gender-class',
    },
    {
      key: 'birthdate',
      label: t('registry.birthDate'),
      complete: newBirthdate.trim().length > 0,
      targetId: 'birth-date',
    },
    ...(registrationIsOffspring
      ? [
          {
            key: 'parentage' as const,
            label: t('registry.parentage'),
            complete: bothParentsRegistered,
            targetId: 'encode-sire',
          },
        ]
      : []),
  ];

  const missingFields = requiredFields.filter((field) => !field.complete);
  const missingCount = missingFields.length;
  const requiredComplete = missingCount === 0;
  const summaryTitle =
    missingCount === 1
      ? t('registry.cannotRegisterSummaryOne')
      : t('registry.cannotRegisterSummary', { count: String(missingCount) });
  const birthdateError = birthdateValidation.errors[0];
  const declaredError = !declaredValidation.valid
    ? ('error' in declaredValidation && declaredValidation.error) || t('registry.registerBlockedDetails')
    : undefined;

  const validationOk =
    requiredComplete
    && validationPassed
    && birthdateValidation.valid
    && declaredValidation.valid;

  const validationTone: StatusTone = validationOk
    ? 'success'
    : birthdateError || declaredError
      ? 'error'
      : requiredComplete
        ? 'pending'
        : 'warning';

  const validationLabel = validationOk
    ? t('registry.validationReady')
    : validationTone === 'error'
      ? t('registry.validationNeedsAttention')
      : validationTone === 'pending'
        ? t('registry.validationPending')
        : t('registry.requiredFieldsIncomplete');

  const validationHelper = validationOk
    ? t('registry.validationReadyHelper')
    : missingCount > 0
      ? missingCount === 1
        ? t('registry.registerBlockedOne')
        : t('registry.registerBlockedMissing', { count: String(missingCount) })
      : birthdateError || declaredError || t('registry.validationPendingHelper');

  const hasSireParent = registrationIsOffspring && sireName.trim().length > 0 && !isFoundationStock(sireName);
  const hasDamParent = registrationIsOffspring && damName.trim().length > 0 && !isFoundationStock(damName);
  const parentCount = Number(hasSireParent) + Number(hasDamParent);

  let lineageTone: StatusTone = 'neutral';
  let lineageLabel = t('registry.lineageNotRequired');
  let lineageHelper = t('registry.lineageFoundationHelper');

  if (parentCount === 1) {
    lineageTone = 'pending';
    lineageLabel = t('registry.lineagePartial');
    lineageHelper = t('registry.lineageWaitingFor', {
      parents: hasSireParent ? t('registry.damMother') : t('registry.sireFather'),
    });
  } else if (parentCount === 2) {
    lineageTone = bloodlineVerified ? 'success' : 'warning';
    lineageLabel = bloodlineVerified
      ? t('registry.lineageResolvedStatus')
      : t('registry.lineageUnresolved');
    lineageHelper = bloodlineVerified
      ? t('registry.lineageResolvedHelper')
      : t('registry.lineageUnresolvedHelper');
  }

  const registerBusy = loading || uploadingImage || photoProcessing;
  const registerLabel = photoProcessing
    ? t('registry.processingPhoto')
    : registerBusy
      ? t('registry.registering')
      : t('registry.registerBtn');

  const registerHelper = photoProcessing
    ? t('registry.registerBlockedProcessing')
    : registerBusy
      ? uploadingImage
        ? t('registry.registerBlockedUpload')
        : t('registry.registering')
      : missingCount > 0
        ? t('registry.completeRequiredFieldsHelper')
        : birthdateError
          ? birthdateError
          : declaredError
            ? declaredError
            : !validationPassed
              ? t('registry.validationPendingHelper')
              : t('registry.verifyBeforeRegistering');

  const handleFormSubmit = (event: React.FormEvent) => {
    if (photoProcessing || uploadingImage || loading) {
      event.preventDefault();
      return;
    }
    setRegistrationAttempted(true);
    const missingFields = requiredFields.filter((field) => !field.complete);
    if (missingFields.length > 0) {
      event.preventDefault();
      if (missingFields.some((field) => field.key === 'strain')) {
        setStrainError(t('registry.strainRequired'));
      }
      focusValidationField(missingFields[0].targetId);
      return;
    }
    if (selectedStrains.length > 0) {
      const allRegistered = selectedStrains.every(
        (strain) => findStrainName(availableStrains, strain) !== null,
      );
      if (!allRegistered) {
        event.preventDefault();
        setStrainError(t('registry.chooseRegisteredBreedOrAdd'));
        setStrainOpen(true);
        focusStrainField();
        return;
      }
      setStrainError(null);
    } else {
      const typedBreed = (strainQuery.trim() || newBreed.trim()).trim();
      if (!typedBreed) {
        event.preventDefault();
        setStrainError(t('registry.strainRequired'));
        focusStrainField();
        return;
      }
      if (!findStrainName(availableStrains, typedBreed)) {
        event.preventDefault();
        setStrainError(t('registry.chooseRegisteredBreedOrAdd'));
        setStrainAnnouncement(t('registry.noMatchingBreedPressEnter'));
        setStrainOpen(true);
        focusStrainField();
        return;
      }
      setStrainError(null);
    }
    if (!birthdateValidation.valid) {
      event.preventDefault();
      focusValidationField('birth-date');
      return;
    }
    if (!declaredValidation.valid) {
      event.preventDefault();
      focusValidationField('declared-percent-0');
      return;
    }
    handleAddFowl(event);
  };
  const nextIdLabel = useMemo(() => {
    const rawCode = formatBirdCodeForDisplay(birdCode.trim() || suggestedBirdCode);
    if (!rawCode) return currentRole === 'offspring' ? '— (Select parents)' : '—';
    if (currentRole === 'sire') {
      return rawCode.toLowerCase().startsWith('cock') ? rawCode : `${parentRoleLabel('sire')} ${rawCode}`;
    }
    if (currentRole === 'dam') {
      return rawCode.toLowerCase().startsWith('hen') ? rawCode : `${parentRoleLabel('dam')} ${rawCode}`;
    }
    return rawCode;
  }, [birdCode, suggestedBirdCode, currentRole]);

  const birthdateAgeParts = newBirthdate ? getAgePartsLocal(newBirthdate) : null;
  const ageDisplayValue =
    newBirthdate && autoCalcAge
      ? birthdateAgeParts
        ? String(birthdateAgeParts.totalMonths)
        : '-'
      : age || '-';

  useEffect(() => {
    if (!strainOpen) return;
    const update = () => {
      if (strainInputRef.current) {
        const r = strainInputRef.current.getBoundingClientRect();
        const gap = 6;
        const margin = 12;
        const spaceBelow = window.innerHeight - r.bottom - gap - margin;
        const spaceAbove = r.top - gap - margin;
        const openAbove = spaceBelow < 200 && spaceAbove > spaceBelow;
        const maxHeight = Math.max(72, Math.min(288, openAbove ? spaceAbove : spaceBelow));
        setStrainDropdownPos({
          top: openAbove
            ? Math.max(margin, r.top - gap - maxHeight)
            : r.bottom + gap,
          left: r.left,
          width: r.width,
          maxHeight,
        });
      }
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const insideInput = strainInputRef.current?.contains(target);
      const insideDropdown = strainDropdownRef.current?.contains(target);
      if (!insideInput && !insideDropdown) {
        setStrainOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => { window.removeEventListener('scroll', update, true); window.removeEventListener('resize', update); document.removeEventListener('mousedown', handleClickOutside); };
  }, [strainOpen]);

  useEffect(() => {
    if (!legColorOpen) return;
    const update = () => {
      if (legColorInputRef.current) {
        const r = legColorInputRef.current.getBoundingClientRect();
        setLegColorDropdownPos({ top: r.bottom + 6, left: r.left, width: r.width });
      }
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => { window.removeEventListener('scroll', update, true); window.removeEventListener('resize', update); };
  }, [legColorOpen]);

  const { rows: registryOptionRows } = useRegistryOptions();
  const baseColorOptions = useMemo(
    () => mergeOptions(registryOptionRows, 'feather_color'),
    [registryOptionRows]
  );
  const baseTraitOptions = useMemo(
    () => mergeOptions(registryOptionRows, 'trait'),
    [registryOptionRows]
  );
  const featherColorOptions = useMemo(
    () => mergeOptions(registryOptionRows, 'feather_color', newColor),
    [registryOptionRows, newColor]
  );
  const traitOptions = useMemo(
    () => mergeOptions(registryOptionRows, 'trait', newBehaviorTrait),
    [registryOptionRows, newBehaviorTrait]
  );
  const isCustomColor = isCustomOption(newColor, baseColorOptions.map((o) => o.value));
  const isCustomTrait = isCustomOption(newBehaviorTrait, baseTraitOptions.map((o) => o.value));

  return (
    <form
      noValidate
      onSubmit={handleFormSubmit}
      className="space-y-5"
      style={{ paddingBottom: 'var(--form-action-bar-height, 8rem)' }}
    >
      {draftNotice && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-primary/25 bg-accent-soft p-3 text-brand-red dark:text-brand-red"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-black uppercase tracking-wider">{t('registry.draftRestored')}</p>
            {draftNotice.photoSelected && (
              <p className="mt-0.5 text-xs font-semibold">{t('registry.photoReaddNotice')}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setDraftNotice(null)}
            aria-label={t('registry.dismissDraftNotice')}
            className="-m-1 flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-brand-red hover:bg-primary/10 dark:text-brand-red"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
      {registrationAttempted && missingCount > 0 && (
        <ValidationErrorSummary title={summaryTitle} items={missingFields} />
      )}
      <div className="bg-card border-border rounded-[20px] border p-6 shadow-lg shadow-primary/5 space-y-4 relative z-30 overflow-visible">
        <div className="flex items-center justify-between gap-2 border-b pb-2.5 border-border">
          <h3 className="font-black text-sm text-brand-red uppercase tracking-wider flex items-center space-x-2">
            <span className="w-7 h-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-black shrink-0">1</span>
            <span>{t('registry.step1Title')}</span>
          </h3>
          <span className="text-xs font-mono bg-accent-soft text-brand-red border border-primary/20 px-2.5 py-1 rounded-full font-black shrink-0">ID: {nextNodeId}</span>
        </div>
        <div role="radiogroup" aria-label={t('registry.registrationTypeQuestion')} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {([
            { value: 'new' as const, title: t('registry.newBird'), helper: t('registry.newBirdHelper') },
            { value: 'offspring' as const, title: t('registry.offspring'), helper: t('registry.offspringHelper') },
          ]).map((option) => {
            const selected = activeRegistrationType === option.value;
            return (
              <label
                key={option.value}
                className={`flex min-h-16 cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors focus-within:ring-2 focus-within:ring-primary/40 ${
                  selected
                    ? 'border-primary bg-accent-soft'
                    : 'border-border bg-card hover:border-primary/40'
                }`}
              >
                <input
                  type="radio"
                  name="registration-type"
                  value={option.value}
                  checked={selected}
                  onChange={() => changeRegistrationType(option.value)}
                  className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-primary"
                />
                <span className="min-w-0">
                  <span className="text-foreground block text-sm font-black">{option.title}</span>
                  <span className="text-muted-foreground mt-0.5 block text-xs font-semibold leading-relaxed">
                    {option.helper}
                  </span>
                </span>
              </label>
            );
          })}
        </div>

        {registrationIsOffspring ? (
          <div className="border-border space-y-3 rounded-lg border bg-muted/20 p-3">
            <div>
              <h4 className="text-foreground text-sm font-black">{t('registry.parentage')}</h4>
              <p className="text-muted-foreground mt-0.5 text-xs font-semibold">
                {t('registry.offspringParentageHelp')}
              </p>
            </div>
            {registeredSires.length === 0 || registeredDams.length === 0 ? (
              <div className="border-border rounded-md border border-dashed bg-card p-3">
                <p className="text-foreground text-sm font-bold">{t('registry.registerNewBirdFirst')}</p>
                <a
                  href="#identifier-name"
                  onClick={(event) => {
                    event.preventDefault();
                    changeRegistrationType('new');
                  }}
                  className="mt-1 inline-flex min-h-11 items-center text-xs font-black text-brand-red underline underline-offset-2 dark:text-brand-red"
                >
                  {t('registry.registerNewBirdFirstLink')}
                </a>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="encode-sire" className="text-muted-foreground mb-1.5 block text-xs font-bold tracking-wider uppercase">
                      {t('registry.sireFather')}
                    </label>
                    <ParentSelector
                      id="encode-sire"
                      value={sireName}
                      onChange={changeSire}
                      onPick={() => {}}
                      fowls={fowls}
                      preferredGender="Male"
                      placeholder={t('registry.sireSearchPlaceholder')}
                      allowExternal={false}
                    />
                  </div>
                  <div>
                    <label htmlFor="encode-dam" className="text-muted-foreground mb-1.5 block text-xs font-bold tracking-wider uppercase">
                      {t('registry.damMother')}
                    </label>
                    <ParentSelector
                      id="encode-dam"
                      value={damName}
                      onChange={changeDam}
                      onPick={() => {}}
                      fowls={fowls}
                      preferredGender="Female"
                      accent="amber"
                      placeholder={t('registry.damSearchPlaceholder')}
                      allowExternal={false}
                    />
                  </div>
                </div>
                {bothParentsRegistered && (
                  <p className="text-muted-foreground text-xs font-bold" data-testid="pair-summary">
                    {t('registry.pairSummary', {
                      sire: sireName.trim(),
                      dam: damName.trim(),
                      count: pairOffspringCount,
                    })}
                  </p>
                )}
              </>
            )}
          </div>
        ) : (
          <details className="border-border rounded-lg border bg-muted/20 p-3">
            <summary className="text-foreground flex min-h-11 cursor-pointer list-none items-center gap-2 text-xs font-black">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {t('registry.addExternalParents')}
            </summary>
            <div className="grid grid-cols-1 gap-3 pt-3 sm:grid-cols-2">
              <div>
                <label htmlFor="external-sire-name" className="text-muted-foreground mb-1.5 block text-xs font-bold tracking-wider uppercase">
                  {t('registry.externalSireName')}
                </label>
                <input
                  id="external-sire-name"
                  type="text"
                  value={sireName}
                  onChange={(event) => changeSire(event.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={t('registry.externalParentPlaceholder')}
                  className="border-input-border bg-card text-foreground placeholder:text-muted-foreground min-h-11 w-full rounded-md border p-3 text-sm font-semibold focus:border-primary focus:ring-4 focus:ring-primary/15"
                />
              </div>
              <div>
                <label htmlFor="external-dam-name" className="text-muted-foreground mb-1.5 block text-xs font-bold tracking-wider uppercase">
                  {t('registry.externalDamName')}
                </label>
                <input
                  id="external-dam-name"
                  type="text"
                  value={damName}
                  onChange={(event) => changeDam(event.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={t('registry.externalParentPlaceholder')}
                  className="border-input-border bg-card text-foreground placeholder:text-muted-foreground min-h-11 w-full rounded-md border p-3 text-sm font-semibold focus:border-primary focus:ring-4 focus:ring-primary/15"
                />
              </div>
            </div>
            <p className="text-muted-foreground mt-2 text-xs font-semibold">
              {t('registry.externalParentsHelp')}
            </p>
          </details>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-bold text-muted-foreground uppercase mb-1.5 tracking-wider" htmlFor="identifier-name">{t('registry.identifierName')}</label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className={`w-full p-3 border rounded-md text-sm bg-white dark:bg-input text-neutral-900 dark:text-foreground placeholder:text-muted-foreground dark:placeholder:text-muted-foreground focus:ring-4 transition-all font-semibold ${registrationAttempted && !newName.trim() ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-100 dark:focus:ring-rose-950/50' : 'border-input-border focus:border-primary focus:ring-primary/15'}`}
              placeholder={t('registry.identifierPlaceholder')}
              aria-invalid={registrationAttempted && !newName.trim()}
              aria-describedby={registrationAttempted && !newName.trim() ? 'identifier-name-error' : undefined}
              required
              id="identifier-name"
            />
            {registrationAttempted && !newName.trim() && (
              <p id="identifier-name-error" role="alert" className="mt-1.5 text-xs font-bold text-rose-700 dark:text-rose-300">
                {t('registry.requiredFieldInline', { field: t('registry.identifierName') })}
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-bold text-muted-foreground uppercase mb-1.5 tracking-wider" htmlFor="gender-class">{t('registry.genderClass')}</label>
            <select
              value={newGender}
              onChange={(e) => changeGender(e.target.value)}
              className={`w-full p-3 border rounded-md text-sm bg-muted font-extrabold focus:border-primary focus:ring-4 focus:ring-primary/10 transition-all cursor-pointer ${registrationAttempted && !newGender.trim() ? 'border-rose-500' : 'border-input-border'} ${newGender ? 'text-foreground' : 'text-muted-foreground font-normal'}`}
              aria-invalid={registrationAttempted && !newGender.trim()}
              aria-describedby={registrationAttempted && !newGender.trim() ? 'gender-class-error' : undefined}
              required
              id="gender-class"
            >
              <option value="" disabled className="bg-popover text-muted-foreground">{t('registry.selectGenderClass')}</option>
              {GENDER_CLASS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value} className="bg-popover text-popover-foreground">
                  {t(option.labelKey)}
                </option>
              ))}
            </select>
            {registrationAttempted && !newGender.trim() && (
              <p id="gender-class-error" role="alert" className="mt-1.5 text-xs font-bold text-rose-700 dark:text-rose-300">
                {t('registry.requiredFieldInline', { field: t('registry.genderClass') })}
              </p>
            )}
          </div>
        </div>
        {(() => {
          const sireBirdCode = selectedSireFowl
            ? selectedSireFowl.bird_code || String(selectedSireFowl.id)
            : hasSire
              ? sireName.trim()
              : null;
          const damBirdCode = selectedDamFowl
            ? selectedDamFowl.bird_code || String(selectedDamFowl.id)
            : hasDam
              ? damName.trim()
              : null;
          const manualIdentifier = isManualOverride && identifierReady;
          const formatCheck = birdCode.trim() ? validateIdentifierFormat(birdCode.trim(), currentRole) : null;
          const isDuplicate = birdCode.trim()
            ? fowls.some((f) => normalizeBirdCode(f.bird_code).toLowerCase() === normalizeBirdCode(birdCode).toLowerCase())
            : false;
          const parentCheck =
            currentRole === 'offspring' && birdCode.trim()
              ? checkParentageMatch(birdCode.trim(), sireBirdCode, damBirdCode)
              : { matches: true };
          const badge =
            currentRole === 'offspring'
              ? t('registry.autoBadgeOffspring')
              : currentRole === 'dam'
                ? t('registry.autoBadgeDam')
                : t('registry.autoBadgeSire');

          return (
            <div className="bg-slate-50/80 dark:bg-muted/40 space-y-2.5 rounded-lg border border-slate-200/80 p-4 dark:border-border">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-black tracking-wider text-slate-800 uppercase dark:text-card-foreground" htmlFor="chicken-code">
                  {t('registry.uniqueChickenId')}
                </label>
                {identifierReady && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsManualOverride((value) => !value);
                      if (manualIdentifier) setBirdCode('');
                    }}
                    className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-xs font-bold text-brand-red hover:underline dark:text-primary"
                  >
                    {manualIdentifier ? (
                      <>
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('registry.useAutoAssignedCode')}</span>
                      </>
                    ) : (
                      <>
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('registry.editIdManually')}</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              <div role="status" aria-live="polite" aria-atomic="true" data-testid="identifier-status">
                {!manualIdentifier ? (
                  <div
                    className={`flex min-h-14 flex-wrap items-center justify-between gap-2 rounded-md border p-3 ${
                      identifierReady
                        ? 'border-primary/30 bg-accent-soft text-foreground dark:border-primary/30 dark:bg-accent-soft dark:text-brand-red'
                        : 'border-border border-dashed bg-muted/30 text-muted-foreground'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Lock
                        className={`h-4 w-4 shrink-0 ${identifierReady ? 'text-primary dark:text-primary' : 'text-muted-foreground'}`}
                        aria-hidden="true"
                      />
                      <span className="text-xs font-bold tracking-wider uppercase">{t('registry.identifierLabel')}</span>
                      <span className="font-mono text-base font-extrabold tracking-wide">
                        {identifierReady ? formatBirdCodeForDisplay(suggestedBirdCode) : '—'}
                      </span>
                    </div>
                    {identifierReady ? (
                      <span className="rounded-full border border-primary/20 bg-accent-soft px-2 py-0.5 text-xs font-bold text-brand-red dark:border-primary/30 dark:bg-primary/15 dark:text-brand-red">
                        {badge}
                      </span>
                    ) : (
                      <span className="text-xs font-semibold">{identifierMessage}</span>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <input
                      type="text"
                      value={birdCode}
                      onChange={(e) => setBirdCode(e.target.value)}
                      className="w-full rounded-md border border-primary bg-white p-3 font-mono text-sm font-bold text-neutral-900 focus:ring-4 focus:ring-primary/15 dark:bg-input dark:text-foreground"
                      placeholder={formatBirdCodeForDisplay(suggestedBirdCode)}
                      id="chicken-code"
                    />
                    <div className="flex flex-col gap-1 text-xs font-semibold">
                      {birdCode.trim() ? (
                        <>
                          {formatCheck && !formatCheck.valid ? (
                            <span className="font-bold text-rose-600 dark:text-rose-400">{formatCheck.error}</span>
                          ) : isDuplicate ? (
                            <span className="font-bold text-rose-600 dark:text-rose-400">
                              {t('registry.idAlreadyInUse', { code: birdCode.trim() })}
                            </span>
                          ) : (
                            <span className="font-bold text-primary dark:text-primary">
                              {t('registry.validFormatForRole', { role: currentRole })}
                            </span>
                          )}
                          {!parentCheck.matches && parentCheck.warning && (
                            <span className="rounded border border-amber-200 bg-amber-50 p-1 font-bold text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
                              {parentCheck.warning}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-muted-foreground">{t('registry.formatHelpText')}</span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })()}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor="wing-band-id">
              {t('registry.wingBandId')} <span className="text-muted-foreground font-normal lowercase">{t('registry.wingBandSub')}</span>
            </label>
          </div>
          <input
            type="text"
            value={wingBand}
            onChange={(e) => setWingBand(e.target.value)}
            maxLength={50}
            className="w-full p-3 border border-input-border rounded-md text-sm bg-white dark:bg-input text-neutral-900 dark:text-foreground placeholder:text-muted-foreground dark:placeholder:text-muted-foreground focus:border-primary focus:ring-4 focus:ring-primary/15 transition-all font-mono font-bold"
            placeholder={t('registry.wingBandPlaceholder')}
            id="wing-band-id"
          />
          {(() => {
            const trimmedBand = wingBand.trim();
            const isBandDuplicate = trimmedBand
              ? fowls.some((f) => (f.wing_band || '').trim().toLowerCase() === trimmedBand.toLowerCase())
              : false;
            return (
              <div className="mt-1">
                {isBandDuplicate && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 font-bold mb-1">
                    {t('registry.wingBandDuplicate', { band: trimmedBand })}
                  </p>
                )}
                <p className="text-xs text-muted-foreground font-semibold">
                  {trimmedBand ? t('registry.wingBandHelpWithVal') : t('registry.wingBandHelpOptional')}
                </p>
              </div>
            );
          })()}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider" htmlFor="genetic-strain">
              {t('registry.geneticStrain')}
            </label>
            {onAddBreeds && (
              <button
                type="button"
                onClick={handleAddBreed}
                aria-label={t('registry.addBreed')}
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-md border border-primary/30 bg-accent-soft px-2.5 py-1.5 text-xs font-bold text-brand-red transition-colors hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:text-brand-red"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('registry.addBreed')}</span>
              </button>
            )}
          </div>
          <div className="relative" ref={strainInputRef}>
            <div
              className={`flex min-h-11 w-full flex-wrap items-center gap-1.5 rounded-md border bg-white p-1.5 transition-all focus-within:ring-4 dark:bg-input ${strainError ? 'border-rose-500 focus-within:border-rose-500 focus-within:ring-rose-100 dark:border-rose-700 dark:focus-within:ring-rose-950/50' : 'border-input-border focus-within:border-primary focus-within:ring-primary/15'}`}
            >
              {selectedStrains.map((s, i) => (
                <span
                  key={s}
                  className="inline-flex min-h-11 max-w-full items-center gap-1 rounded-md border border-primary/25 bg-accent-soft pl-3 text-xs font-bold text-brand-red dark:border-primary/25 dark:bg-accent-soft dark:text-brand-red"
                >
                  <span className="min-w-0 break-words">{s}</span>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeSelectedStrain(i);
                    }}
                    aria-label={t('registry.removeStrainAria', { strain: s })}
                    className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-brand-red transition-colors hover:bg-rose-500 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:text-brand-red"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </span>
              ))}
              <ComboboxInput
                ref={strainInputElRef}
                id="genetic-strain"
                value={strainQuery}
                onChange={(e) => handleStrainChange(e.target.value)}
                onFocus={handleStrainFocus}
                onClick={() => setStrainOpen(true)}
                onBlur={handleStrainBlur}
                onKeyDown={handleStrainKeyDown}
                aria-invalid={Boolean(strainError)}
                aria-describedby={
                  strainError
                    ? 'genetic-strain-error'
                    : strainHint
                      ? 'genetic-strain-hint'
                      : undefined
                }
                expanded={strainOpen}
                controls={strainOpen ? 'genetic-strain-listbox' : undefined}
                activeOptionId={
                  strainOpen && activeStrainIndex >= 0
                    ? `genetic-strain-option-${activeStrainIndex}`
                    : undefined
                }
                placeholder={
                  selectedStrains.length > 0
                    ? t('registry.addAnotherStrain')
                    : t('registry.strainPlaceholder')
                }
                className="min-h-11 min-w-[8rem] flex-1 border-0 bg-transparent px-1.5 py-2 text-sm font-semibold text-neutral-900 placeholder:text-muted-foreground focus:outline-none dark:text-foreground dark:placeholder:text-muted-foreground"
              />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setStrainOpen((o) => !o)}
                className="ml-auto flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-md border border-slate-200 bg-white text-muted-foreground transition-colors hover:text-success focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-border dark:bg-input"
                aria-label={t('registry.toggleStrainList')}
                aria-expanded={strainOpen}
                aria-controls={strainOpen ? 'genetic-strain-listbox' : undefined}
              >
                <ChevronDown className={`h-4 w-4 transition-transform ${strainOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
            </div>
            <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
              {strainAnnouncement}
            </div>
            {strainOpen && strainDropdownPos && createPortal(
              <div
                ref={strainDropdownRef}
                className="fixed flex flex-col overflow-hidden rounded-md border border-slate-200 bg-white shadow-2xl dark:border-border dark:bg-card"
                style={{
                  zIndex: Z_LAYERS.dropdown,
                  top: strainDropdownPos.top,
                  left: strainDropdownPos.left,
                  width: strainDropdownPos.width,
                  maxHeight: strainDropdownPos.maxHeight,
                }}
              >
                {typedStrain && !hasExactStrainMatch && !breedsLoading && (
                  <div className="border-b border-primary/20 bg-accent-soft p-1.5 dark:border-primary/20 dark:bg-accent-soft">
                    {canCreateBreed ? (
                      <button
                        type="button"
                        disabled={creatingBreed}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => void handleAddTypedBreed()}
                        className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-sm px-3 text-left text-xs font-bold text-brand-red transition-colors hover:bg-accent-soft disabled:cursor-wait disabled:opacity-60 dark:text-brand-red"
                      >
                        {creatingBreed
                          ? t('registry.breedsLoading')
                          : t('registry.addTypedBreed', { strain: typedStrain })}
                      </button>
                    ) : (
                      <p className="px-3 py-2 text-xs font-bold text-amber-800 dark:text-amber-300">
                        {t('registry.askOwnerToRegisterBreed')}
                      </p>
                    )}
                  </div>
                )}
                <div
                  id="genetic-strain-listbox"
                  role="listbox"
                  aria-label={t('registry.registeredBreeds')}
                  className="min-h-0 flex-1 overflow-y-auto"
                >
                  {breedsLoading ? (
                    <div role="status" className="px-4 py-3 text-xs font-semibold text-muted-foreground">
                      {t('registry.breedsLoading')}
                    </div>
                  ) : matchingStrains.length === 0 ? (
                    !typedStrain ? (
                      <div role="status" className="px-4 py-3 text-xs font-semibold text-muted-foreground">
                        {t('registry.noRegisteredBreeds')}
                      </div>
                    ) : null
                  ) : (
                    matchingStrains.map((s, index) => {
                      const selected = selectedStrains.some(
                        (value) => value.toLowerCase() === s.toLowerCase(),
                      );
                      return (
                        <button
                          key={s}
                          id={`genetic-strain-option-${index}`}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          tabIndex={-1}
                          onMouseDown={(e) => e.preventDefault()}
                          onMouseEnter={() => setActiveStrainIndex(index)}
                          onClick={() => toggleStrainOption(s)}
                          className={`flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-2.5 text-left text-sm font-bold transition-colors hover:bg-slate-50 dark:hover:bg-muted/50 ${index === activeStrainIndex ? 'bg-accent-soft' : ''} ${selected ? 'text-success dark:text-brand-red' : 'text-slate-600 dark:text-muted-foreground'}`}
                        >
                          <span className="min-w-0 break-words">{s}</span>
                          {selected && (
                            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-success dark:text-brand-red">
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              {t('registry.selected')}
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
                {typedStrain && !hasExactStrainMatch && !loading && (
                  <div className="border-t border-slate-200 bg-accent-soft p-1.5 dark:border-border dark:bg-accent-soft">
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => commitStrain({ focusOnError: true })}
                      className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-sm px-3 text-left text-xs font-bold text-brand-red transition-colors hover:bg-accent-soft dark:text-brand-red"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('registry.addAsNewBreed', { strain: typedStrain })}
                    </button>
                  </div>
                )}
                {onAddBreeds && (
                  <div className="border-t border-slate-200 bg-slate-50/80 p-1.5 dark:border-border dark:bg-muted/40">
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={handleAddBreed}
                      className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-sm px-3 text-left text-xs font-bold text-brand-red transition-colors hover:bg-accent-soft dark:text-primary"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('registry.manageBreeds')}
                    </button>
                  </div>
                )}
              </div>,
              document.body
            )}
          </div>
          {strainError ? (
            <p id="genetic-strain-error" role="alert" className="mt-1.5 flex items-center gap-1.5 rounded-sm border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
              <CircleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{strainError}</span>
            </p>
          ) : null}
          {!strainError && strainHint ? (
            <p
              id="genetic-strain-hint"
              role="status"
              className="mt-1.5 rounded-sm border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300"
            >
              {strainHint}
            </p>
          ) : null}
          </div>
          {!hasLineageParents && (
            <div className="sm:col-span-2 pt-1">
              <DeclaredCompositionEditor
                registeredBreed={effectiveBreed}
                availableBreeds={breedOptions}
                value={newDeclaredComposition ?? null}
                onChange={(val) => setNewDeclaredComposition?.(val)}
                hasParents={false}
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-muted-foreground uppercase mb-1.5 tracking-wider" htmlFor="feather-color">
              {t('registry.featherColor')}
              {isCustomColor && (
                <span className="text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded px-1.5 py-0.5 ml-2 normal-case tracking-normal">{t('registry.customBadge')}</span>
              )}
            </label>
            <input
              type="text"
              list="feather-color-options"
              name="gt-feather-color"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              value={newColor}
              onChange={(e) => setNewColor?.(e.target.value)}
              onBlur={() => {
                if (newColor) {
                  setNewColor?.(normalizeOptionValue(newColor, featherColorOptions.map((o) => o.value)));
                }
              }}
              placeholder={t('registry.featherColorPlaceholder')}
              className="w-full p-3 border border-input-border rounded-md text-sm bg-white dark:bg-input text-neutral-900 dark:text-foreground placeholder:text-muted-foreground dark:placeholder:text-muted-foreground focus:border-primary font-semibold transition-all"
              id="feather-color"
            />
            <datalist id="feather-color-options">
              {featherColorOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label || opt.value}
                </option>
              ))}
            </datalist>
          </div>
          <div>
            <label className="block text-xs font-bold text-muted-foreground uppercase mb-1.5 tracking-wider" htmlFor="behavior-trait">
              {t('registry.trait')}
              {isCustomTrait && (
                <span className="text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded px-1.5 py-0.5 ml-2 normal-case tracking-normal">{t('registry.customBadge')}</span>
              )}
            </label>
            <input
              type="text"
              list="trait-options"
              name="gt-behavior-trait"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              value={newBehaviorTrait}
              onChange={(e) => setNewBehaviorTrait?.(e.target.value)}
              onBlur={() => {
                if (newBehaviorTrait) {
                  setNewBehaviorTrait?.(normalizeOptionValue(newBehaviorTrait, traitOptions.map((o) => o.value)));
                }
              }}
              placeholder={t('registry.traitPlaceholder')}
              className="w-full p-3 border border-input-border rounded-md text-sm bg-white dark:bg-input text-neutral-900 dark:text-foreground placeholder:text-muted-foreground dark:placeholder:text-muted-foreground focus:border-primary font-semibold transition-all"
              id="behavior-trait"
            />
            <datalist id="trait-options">
              {traitOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label || opt.value}
                </option>
              ))}
            </datalist>
          </div>
        </div>
      </div>

      <div className="bg-card border-border rounded-[20px] border p-6 shadow-lg shadow-primary/5 space-y-5">
        <h3 className="font-black text-sm text-brand-red uppercase tracking-wider flex items-center space-x-2 border-b pb-2.5 border-border">
          <span className="w-7 h-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-black shrink-0">2</span>
          <span>{t('registry.step2Title')}</span>
        </h3>
        <div>
          <label className="block text-xs font-bold text-muted-foreground uppercase mb-1.5 tracking-wider" htmlFor="birth-date">
            {t('registry.birthDate')} <span className="text-success dark:text-brand-red font-black">{autoCalcAge ? t('registry.requiredAutoAge') : t('registry.requiredOnly')}</span>
          </label>
          <input
            type="date"
            value={newBirthdate}
            onChange={(e) => handleNewBirthdateChange(e.target.value)}
            max={new Date().toISOString().split('T')[0]}
            className={`w-full p-3 border rounded-md text-sm bg-white dark:bg-input text-neutral-900 dark:text-foreground font-semibold focus:ring-4 transition-all ${
              (registrationAttempted && !newBirthdate.trim()) || birthdateValidation.errors.length > 0
                ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-100 dark:focus:ring-rose-950/50'
                : 'border-input-border focus:border-primary focus:ring-primary/15'
            }`}
            aria-invalid={
              (registrationAttempted && !newBirthdate.trim()) || birthdateValidation.errors.length > 0
            }
            aria-describedby={
              (registrationAttempted && !newBirthdate.trim()) || birthdateValidation.errors.length > 0
                ? 'birth-date-error'
                : undefined
            }
            required
            id="birth-date"
          />
          {registrationAttempted && !newBirthdate.trim() && (
            <p id="birth-date-error" role="alert" className="mt-1.5 text-xs font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 rounded-sm px-2.5 py-1.5 flex items-center gap-1.5">
              <CircleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t('registry.requiredFieldInline', { field: t('registry.birthDate') })}</span>
            </p>
          )}
          {birthdateValidation.errors.map((err, i) => (
            <p key={`bd-err-${i}`} id={i === 0 ? 'birth-date-error' : undefined} className="mt-1.5 text-xs font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 rounded-sm px-2.5 py-1.5 flex items-center gap-1.5">
              <CircleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{err}</span>
            </p>
          ))}
          {birthdateValidation.warnings.map((warn, i) => (
            <p key={`bd-warn-${i}`} className="mt-1.5 text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900/60 rounded-sm px-2.5 py-1.5 flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{warn}</span>
            </p>
          ))}
          {(() => {
            if (!autoCalcAge) return null;
            const parts = getAgePartsLocal(newBirthdate);
            return parts ? (
              <p className="mt-1.5 text-xs font-bold text-brand-red dark:text-brand-red bg-accent-soft dark:bg-accent-soft border border-primary/20 rounded-sm px-2.5 py-1.5">
                {t('registry.autoAgeLabel', { label: getAgeLabelLocal(parts), exact: getAgeExactLocal(parts) })}
              </p>
            ) : (
              <p className="mt-1.5 text-xs text-muted-foreground font-semibold">{t('registry.birthDateDerivedHelp')}</p>
            );
          })()}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-bold text-muted-foreground uppercase mb-1.5 tracking-wider" htmlFor="age-mos">{t('registry.ageMos')} {newBirthdate && autoCalcAge && <span className="text-success dark:text-brand-red font-black">{t('registry.autoBadge')}</span>}</label>
            <input
              type="text"
              inputMode="numeric"
              value={ageDisplayValue}
              readOnly
              aria-readonly="true"
              aria-describedby="age-mos-help"
              className="w-full cursor-default rounded-md border border-input-border bg-muted/60 p-3 text-center text-sm font-extrabold text-neutral-900 focus:border-input-border focus:ring-0 focus-visible:outline-none dark:bg-muted/40 dark:text-foreground"
              required
              id="age-mos"
            />
            <p id="age-mos-help" className="mt-1.5 text-xs font-semibold text-muted-foreground">
              {t('registry.calculatedFromBirthDate')}
            </p>
          </div>
          <div>
            <label className="block text-xs font-bold text-muted-foreground uppercase mb-1.5 tracking-wider" htmlFor="growth-stage">{t('registry.growthStage')}</label>
            <select
              value={newGrowthStage}
              onChange={(e) => setNewGrowthStage(e.target.value)}
              className={`w-full p-3 border border-input-border rounded-md text-sm bg-muted font-extrabold focus:border-primary focus:ring-4 focus:ring-primary/10 transition-all cursor-pointer text-center ${newGrowthStage ? 'text-success dark:text-brand-red' : 'text-muted-foreground font-normal'}`}
            id="growth-stage">
              <option value="" disabled className="bg-popover text-muted-foreground">{t('registry.selectStage')}</option>
              <option value="Chick" className="bg-popover text-popover-foreground">{t('registry.stageChick')}</option>
              <option value="Stag" className="bg-popover text-popover-foreground">{t('registry.stageStag')}</option>
              <option value="Pullet" className="bg-popover text-popover-foreground">{t('registry.stagePullet')}</option>
              <option value="Bull Stag" className="bg-popover text-popover-foreground">{t('registry.stageBullStag')}</option>
              <option value="Cock" className="bg-popover text-popover-foreground">{t('registry.stageCock')}</option>
              <option value="Hen" className="bg-popover text-popover-foreground">{t('registry.stageHen')}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-muted-foreground uppercase mb-1.5 tracking-wider" htmlFor="height">{t('registry.height')} ({heightUnitLabel(unitPrefs.heightUnit)})</label>
            <input type="number" step="0.1" min="0" inputMode="decimal" onWheel={(e) => e.currentTarget.blur()} value={height} onChange={(e) => { const v = e.target.value; setHeight(v === '' ? '' : String(Math.round(Number(v) * 10) / 10)); }} className="no-spinner w-full p-3 border border-input-border rounded-md text-sm text-center font-extrabold bg-white dark:bg-input text-neutral-900 dark:text-foreground placeholder:text-muted-foreground dark:placeholder:text-muted-foreground focus:border-primary" placeholder="e.g. 45.0" id="height" />
          </div>
          <div>
            <label className="block text-xs font-bold text-muted-foreground uppercase mb-1.5 tracking-wider" htmlFor="weight">{t('registry.weight')} ({weightUnitLabel(unitPrefs.weightUnit)})</label>
            <input type="number" step="0.1" min="0" inputMode="decimal" onWheel={(e) => e.currentTarget.blur()} value={weight} onChange={(e) => { const v = e.target.value; setWeight(v === '' ? '' : String(Math.round(Number(v) * 10) / 10)); }} className="no-spinner w-full p-3 border border-input-border rounded-md text-sm text-center font-extrabold bg-white dark:bg-input text-neutral-900 dark:text-foreground placeholder:text-muted-foreground dark:placeholder:text-muted-foreground focus:border-primary" placeholder="e.g. 2.0" id="weight" />
          </div>
        </div>
        <div className="relative" ref={legColorInputRef}>
          <label className="block text-xs font-bold text-muted-foreground uppercase mb-1.5 tracking-wider" htmlFor="leg-color">{t('registry.legColor')}</label>
          <div className="relative">
            <ComboboxInput
              type="text"
              value={legColorQuery}
              onChange={(e) => { setLegColorQuery(e.target.value); setNewLegColor(e.target.value); setLegColorOpen(true); }}
              onFocus={() => setLegColorOpen(true)}
              onBlur={() => setTimeout(() => setLegColorOpen(false), 150)}
              expanded={legColorOpen}
              controls={legColorOpen ? 'leg-color-listbox' : undefined}
              placeholder={t('registry.legColorPlaceholder')}
              className={`w-full pl-3 pr-9 p-3 border border-input-border rounded-md text-sm bg-white dark:bg-input text-neutral-900 dark:text-foreground placeholder:text-muted-foreground dark:placeholder:text-muted-foreground focus:border-primary font-semibold transition-all ${legColorQuery ? 'text-neutral-900 dark:text-foreground' : 'text-muted-foreground dark:text-muted-foreground dark:placeholder:text-muted-foreground font-normal'}`}
              id="leg-color"
            />
            <button
              type="button"
              onClick={() => setLegColorOpen((o) => !o)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-sm border border-slate-200 dark:border-border bg-white dark:bg-input text-muted-foreground text-xs focus:border-primary cursor-pointer hover:text-success transition-colors"
              aria-label={t('registry.toggleLegColorList')}
            >
              ▾
            </button>
          </div>
          {legColorOpen && legColorDropdownPos && createPortal(
            <div
              id="leg-color-listbox"
              role="listbox"
              aria-label={t('registry.legColor')}
              className="fixed bg-white dark:bg-card border border-slate-200 dark:border-border rounded-md shadow-2xl overflow-hidden max-h-56 flex flex-col"
              style={{ zIndex: Z_LAYERS.dropdown, top: legColorDropdownPos.top, left: legColorDropdownPos.left, width: legColorDropdownPos.width }}
            >
              <div className="overflow-y-auto">
                {(() => {
                  const q = legColorQuery.trim().toLowerCase();
                  const matching = q
                    ? availableLegColors.filter((s) => s.toLowerCase().includes(q)).slice(0, 8)
                    : availableLegColors.slice(0, 8);
                  if (q && !availableLegColors.some((s) => s.toLowerCase() === q)) {
                    return (
                      <>
                          <button
                          type="button"
                          onMouseDown={(e) => { e.preventDefault(); setLegColorQuery(legColorQuery.trim()); setNewLegColor(legColorQuery.trim()); setLegColorOpen(false); }}
                          className="w-full text-left px-4 py-3 bg-accent-soft border-b border-slate-200 dark:border-border flex items-center justify-between gap-2 cursor-pointer hover:bg-accent-soft transition-colors"
                        >
                          <span className="text-sm font-black text-success dark:text-brand-red">{t('registry.saveNewLegColor', { color: legColorQuery.trim() })}</span>
                          <span className="text-xs font-mono text-success uppercase shrink-0">{t('registry.autoSavedBadge')}</span>
                        </button>
                        {matching.length > 0 && <div className="px-4 pt-2.5 pb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('registry.matchingColors')}</div>}
                        {matching.map((s) => (
                            <div key={s} className="flex items-center w-full group">
                              <button type="button" onMouseDown={(e) => { e.preventDefault(); setLegColorQuery(s); setNewLegColor(s); setLegColorOpen(false); }} className="flex-1 text-left px-4 py-2.5 text-sm font-bold text-slate-600 dark:text-muted-foreground hover:bg-slate-50 dark:hover:bg-muted/50 transition-colors cursor-pointer">
                                {s}
                              </button>
                              {customLegColorNames.has(s) && (
                                <button type="button" onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); deleteCustomLegColor(s); }} className="shrink-0 w-6 h-6 mr-2 rounded-full bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-danger hover:bg-rose-600 hover:text-white hover:border-rose-600 flex items-center justify-center text-xs font-bold transition-all cursor-pointer" title={t('registry.deleteColorTitle', { color: s })}>✕</button>
                              )}
                            </div>
                        ))}
                      </>
                    );
                  }
                  return matching.map((s) => (
                      <div key={s} className="flex items-center w-full group">
                        <button type="button" onMouseDown={(e) => { e.preventDefault(); setLegColorQuery(s); setNewLegColor(s); setLegColorOpen(false); }} className={`flex-1 text-left px-4 py-2.5 text-sm font-bold hover:bg-slate-50 dark:hover:bg-muted/50 transition-colors cursor-pointer ${s.toLowerCase() === legColorQuery.trim().toLowerCase() ? 'bg-accent-soft text-success dark:text-brand-red' : 'text-slate-600 dark:text-muted-foreground'}`}>
                          {s}
                        </button>
                        {customLegColorNames.has(s) && (
                          <button type="button" onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); deleteCustomLegColor(s); }} className="shrink-0 w-6 h-6 mr-2 rounded-full bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-danger hover:bg-rose-600 hover:text-white hover:border-rose-600 flex items-center justify-center text-xs font-bold transition-all cursor-pointer" title={t('registry.deleteColorTitle', { color: s })}>✕</button>
                        )}
                      </div>
                  ));
                })()}
                {legColorQuery.trim() === '' && availableLegColors.length === 0 && (
                  <div className="px-4 py-3 text-xs text-muted-foreground font-semibold">{t('registry.noLegColorsYet')}</div>
                )}
              </div>
            </div>,
            document.body
          )}
          <p className="mt-1.5 text-xs text-muted-foreground font-semibold">{t('registry.legColorHelp')}</p>
        </div>
      </div>

      <div className="bg-card border-border rounded-[20px] border p-6 shadow-lg shadow-primary/5 space-y-4">
        <h3 className="font-black text-sm text-brand-red uppercase tracking-wider flex items-center space-x-2 border-b pb-2.5 border-border">
          <span className="w-7 h-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-black shrink-0">3</span>
          <span>{t('registry.step3Title')}</span>
        </h3>
        {hasLineageParents && (() => {
          const sireChildren = sireName.trim() ? fowls.filter((f) => (f.sire || '').trim().toLowerCase() === sireName.trim().toLowerCase()) : [];
          const damChildren = damName.trim() ? fowls.filter((f) => (f.dam || '').trim().toLowerCase() === damName.trim().toLowerCase()) : [];
          const sireFullSibs = sireChildren.filter((c) => (c.dam || '').trim().toLowerCase() === (damName.trim().toLowerCase()));
          const hasData = sireChildren.length > 0 || damChildren.length > 0;
          if (!hasData) return null;
          return (
            <div className="bg-gradient-to-r from-sky-50 to-indigo-50 dark:from-sky-950/40 dark:to-indigo-950/40 border border-sky-100 dark:border-sky-900/50 rounded-lg p-4 space-y-2">
              <p className="text-xs font-black text-sky-700 dark:text-sky-300 uppercase tracking-widest">{t('registry.existingOffspringSiblings')}</p>
              <div className="grid grid-cols-2 gap-3">
                {sireChildren.length > 0 && (
                  <div className="bg-white/70 dark:bg-card/70 border border-sky-100 dark:border-sky-900/50 rounded-md p-3">
                    <p className="text-xs font-black text-info dark:text-sky-300 uppercase">{t('registry.sireOffspringHeader', { name: sireName.trim() })}</p>
                    <p className="text-lg font-black text-slate-800 dark:text-card-foreground">{sireChildren.length}</p>
                    <p className="text-xs text-muted-foreground font-semibold">
                      {t('registry.sireDamCount', {
                        sires: String(sireChildren.filter((c) => c.gender === 'Male').length),
                        dams: String(sireChildren.filter((c) => c.gender === 'Female').length),
                      })}
                    </p>
                    {sireFullSibs.length > 0 && (
                      <p className="text-xs font-bold text-success dark:text-brand-red mt-1">{t('registry.fullSiblingsNotice', { count: String(sireFullSibs.length) })}</p>
                    )}
                  </div>
                )}
                {damChildren.length > 0 && (
                  <div className="bg-white/70 dark:bg-card/70 border border-pink-100 dark:border-pink-900/50 rounded-md p-3">
                    <p className="text-xs font-black text-pink uppercase">{t('registry.damOffspringHeader', { name: damName.trim() })}</p>
                    <p className="text-lg font-black text-slate-800 dark:text-card-foreground">{damChildren.length}</p>
                    <p className="text-xs text-muted-foreground font-semibold">
                      {t('registry.sireDamCount', {
                        sires: String(damChildren.filter((c) => c.gender === 'Male').length),
                        dams: String(damChildren.filter((c) => c.gender === 'Female').length),
                      })}
                    </p>
                  </div>
                )}
              </div>
            </div>
          );
        })()}
        {hasLineageParents && (
          <div className="pt-1">
            <DeclaredCompositionEditor
              registeredBreed={effectiveBreed}
              availableBreeds={breedOptions}
              value={newDeclaredComposition ?? null}
              onChange={(val) => setNewDeclaredComposition?.(val)}
              hasParents={true}
              pedigreeComposition={pedigreeComposition}
            />
          </div>
        )}
        <div className="bg-gradient-to-r from-accent-soft to-background dark:from-accent-soft dark:to-background border border-primary/15 rounded-lg p-4 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
            <div className="min-w-0">
              <p className="text-xs font-black text-teal uppercase tracking-widest">{t('registry.lineageGeneration')}</p>
              <p className="text-xs text-muted-foreground font-semibold mt-0.5">{t('registry.lineageGenerationHelp')}</p>
            </div>
            <div className="shrink-0 sm:text-right">
              {hasLineageParents ? (
                <>
                  <span className="inline-flex items-center gap-1.5 bg-teal-700 text-white text-xs font-black px-2.5 py-1 rounded-full uppercase tracking-wider">{offspringGenInfo.short} · {offspringGenInfo.label}</span>
                  <p className="text-2xl font-black text-teal mt-1.5">{computedBloodlinePct}%</p>
                </>
              ) : (
                <p className="text-2xl font-black text-muted-foreground mt-1.5">—</p>
              )}
              <p className="text-xs text-muted-foreground font-bold uppercase tracking-wide">{bloodlineVerified ? t('registry.lineageResolved') : t('registry.awaitingParentsStatus')}</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-white/70 dark:bg-card/70 border border-sky-100 dark:border-sky-900/50 rounded-md p-3">
              <p className="text-xs font-black text-info dark:text-sky-300 uppercase tracking-wider">{t('registry.sireLineage')}</p>
              <p className="text-sm font-black text-slate-800 dark:text-card-foreground truncate">{sireName.trim() ? sireName : '—'}</p>
              <p className="text-xs font-bold text-muted-foreground mt-0.5">{sireName.trim() ? sireGenInfo.label : '—'}</p>
            </div>
            <div className="bg-white/70 dark:bg-card/70 border border-pink-100 dark:border-pink-900/50 rounded-md p-3">
              <p className="text-xs font-black text-pink uppercase tracking-wider">{t('registry.damLineage')}</p>
              <p className="text-sm font-black text-slate-800 dark:text-card-foreground truncate">{damName.trim() ? damName : '—'}</p>
              <p className="text-xs font-bold text-muted-foreground mt-0.5">{damName.trim() ? damGenInfo.label : '—'}</p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground font-semibold">{t('registry.generationLadderHelp')}</p>
        </div>
        <BloodlineBreakdown
          stats={previewBloodlineStats && previewBloodlineStats.knownPct > 0 ? previewBloodlineStats : null}
          title={t('registry.bloodlineSplitTitle')}
          subtitle={t('registry.bloodlineSplitSub')}
        />
        {!previewBloodlineStats || previewBloodlineStats.knownPct === 0 ? (
          <div className="bg-slate-50 dark:bg-muted/50 border border-dashed border-slate-200 dark:border-border rounded-lg p-4">
            <p className="text-xs font-black text-muted-foreground uppercase tracking-widest">
              {t('registry.bloodlineSplitEmptyTitle')}
            </p>
            <p className="text-xs text-muted-foreground font-semibold mt-1">
              {t('registry.bloodlineSplitEmptyHelp')}
            </p>
          </div>
        ) : null}
        <ChickenPhotoField
          name={newName || 'New chicken'}
          code={birdCode || suggestedBirdCode}
          pendingFile={photoForm?.selectedImage ?? selectedImage}
          pendingThumbnail={photoForm?.selectedPhotoThumbnail ?? null}
          uploading={photoForm?.uploadingImage ?? uploadingImage}
          uploadProgress={photoForm?.photoUploadProgress ?? 0}
          uploadError={photoForm?.photoUploadError ?? null}
          canEdit={canEditPhoto}
          onPendingChange={(files) => {
            const setFull = photoForm?.setSelectedImage ?? setSelectedImage;
            setFull(files?.full ?? null);
            photoForm?.setSelectedPhotoThumbnail(files?.thumbnail ?? null);
            photoForm?.setPhotoUploadError(null);
            setImagePreview('');
          }}
          onRemove={() => {
            (photoForm?.setSelectedImage ?? setSelectedImage)(null);
            photoForm?.setSelectedPhotoThumbnail(null);
            photoForm?.setPhotoUploadError(null);
            setImagePreview('');
          }}
          onCancelUpload={photoForm?.cancelPhotoUpload}
          onProcessingChange={setPhotoProcessing}
        />
      </div>

      <ValidationSummaryPanel
        nextIdLabel={nextIdLabel}
        requiredFields={requiredFields}
        dataCompleteness={dataCompleteness}
        validationTone={validationTone}
        validationLabel={validationLabel}
        validationHelper={validationHelper}
        lineageTone={lineageTone}
        lineageLabel={lineageLabel}
        lineageHelper={lineageHelper}
        registerBusy={registerBusy}
        registerLabel={registerLabel}
        registerHelper={registerHelper}
        stickyActions
        footer={
          onCancel ? (
            <button
              type="button"
              onClick={onCancel}
              aria-label={t('registry.cancelRegistration')}
              className="bg-accent-soft text-brand-red border-primary/30 hover:bg-primary/10 hover:text-brand-red focus-visible:ring-primary focus-visible:ring-offset-background flex min-h-11 w-full min-w-32 cursor-pointer items-center justify-center rounded-full border px-4 py-2.5 text-xs font-black whitespace-nowrap tracking-widest uppercase transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none sm:min-w-40"
            >
              {t('common.cancel')}
            </button>
          ) : undefined
        }
      />
    </form>
  );
}

type AgePartsLocal = { years: number; months: number; days: number; totalMonths: number };

function getAgePartsLocal(birthdate: string): AgePartsLocal | null {
  if (!birthdate) return null;
  const bd = new Date(birthdate);
  if (isNaN(bd.getTime())) return null;
  const now = new Date();
  let years = now.getFullYear() - bd.getFullYear();
  let months = now.getMonth() - bd.getMonth();
  let days = now.getDate() - bd.getDate();
  if (days < 0) { months--; days += 30; }
  if (months < 0) { years--; months += 12; }
  return { years, months, days, totalMonths: years * 12 + months };
}

function getAgeLabelLocal(p: AgePartsLocal): string {
  if (p.years > 0) return `${p.years}y ${p.months}m`;
  if (p.months > 0) return `${p.months}m ${p.days}d`;
  return `${p.days}d`;
}

function getAgeExactLocal(p: AgePartsLocal): string {
  return `${p.years}y ${p.months}m ${p.days}d`;
}

