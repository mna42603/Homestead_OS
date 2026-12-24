import { splitGardenDocument } from '../src/gardenDocumentParts.js';

// Deterministic synthetic domain fixtures. This module never opens a database or network.
export const SCALE_YEARS = Object.freeze({ start: 2017, end: 2026, count: 10 });
export const scaleProfileAliases = Object.freeze({ large: '100k', stress: '1m' });
const smokeProfile = Object.freeze({ observations: 1000, animals: 50, sections: 10, equipment: 2, inventoryItems: 2, careRoutines: 5, documents: 2, seed: 0x5ca1e001 });
const largeProfile = Object.freeze({ observations: 100000, animals: 5000, sections: 1000, equipment: 50, inventoryItems: 50, careRoutines: 50, documents: 20, seed: 0x5ca1e100 });
const stressProfile = Object.freeze({ observations: 1000000, animals: 5000, sections: 1000, equipment: 50, inventoryItems: 50, careRoutines: 50, documents: 50, seed: 0x51a1e001 });
export const scaleProfiles = Object.freeze({
  smoke: smokeProfile,
  '100k': largeProfile,
  '1m': stressProfile,
  large: largeProfile,
  stress: stressProfile,
});

const stamp = '2026-09-18T12:00:00.000Z';
const seasonsPerYear = 2;
const date = index => new Date(Date.UTC(2017, 0, 1) + (index % 3548) * 86400000).toISOString().slice(0, 10);
const id = (kind, index) => `synthetic:${kind}:${String(index).padStart(7, '0')}`;
const lifecycleCycle = ['active', 'active', 'active', 'active', 'sold', 'deceased', 'archived'];

export function canonicalScaleProfile(profileName) {
  const canonical = scaleProfileAliases[profileName] ?? profileName;
  if (!scaleProfiles[canonical] || scaleProfileAliases[canonical]) throw new Error('Choose smoke, 100k or 1m.');
  return canonical;
}

export function resolveScaleProfile(profileName) {
  const name = canonicalScaleProfile(profileName);
  return { name, ...scaleProfiles[name] };
}

export function createScaleRng(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6D2B79F5;
    let next = Math.imul(state ^ (state >>> 15), 1 | state);
    next ^= next + Math.imul(next ^ (next >>> 7), 61 | next);
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
}

export function planScaleProfile(profileName) {
  const profile = resolveScaleProfile(profileName);
  const years = SCALE_YEARS.count;
  const plans = years * seasonsPerYear * profile.sections;
  const placements = plans;
  const harvests = (years - 1) * seasonsPerYear * profile.sections;
  const maintenancePlans = profile.equipment;
  const inventoryTransactions = profile.inventoryItems * years;
  const careHistory = profile.animals;
  const counted = {
    animals: profile.animals,
    sections: profile.sections,
    plans,
    placements,
    harvests,
    equipment: profile.equipment,
    maintenancePlans,
    inventoryItems: profile.inventoryItems,
    inventoryTransactions,
    careHistory,
    careRoutines: profile.careRoutines,
  };
  const fixedObservations = Object.values(counted).reduce((sum, value) => sum + value, 0);
  const remainingFill = profile.observations - fixedObservations;
  if (remainingFill < 3) throw new Error(`Profile ${profile.name} cannot fit the required ten-year domain mix.`);
  const expenses = Math.ceil(remainingFill / 10);
  const breeding = Math.ceil(remainingFill / 10);
  const health = remainingFill - expenses - breeding;
  return {
    profile: profile.name,
    observations: profile.observations,
    animals: profile.animals,
    sections: profile.sections,
    years,
    seed: profile.seed,
    documents: profile.documents,
    counted,
    fixedObservations,
    remainingFill,
    fill: { expenses, breeding, health },
    derivedWorkLinks: plans * 2 + maintenancePlans + profile.careRoutines,
  };
}

function animalLifecycle(index, rng) {
  if (index % 20 !== 0) return 'active';
  return lifecycleCycle[Math.floor(rng() * lifecycleCycle.length)];
}

export function* farmFixture(profileName, farm = 'farm:synthetic', actor = 'synthetic:owner') {
  const profile = resolveScaleProfile(profileName);
  const plan = planScaleProfile(profile.name);
  const rng = createScaleRng(profile.seed);
  const record = (owner, sourceKey, recordType, payload, businessCount = 1) => ({ owner, sourceKey, recordType, payload, businessCount });
  yield record('context', 'hearthland.context.registry.v1', 'context-registry', { schemaVersion: 1, productMode: 'single-farm-v1', installation: { id: 'synthetic:installation', label: 'Synthetic scale installation', createdAt: stamp }, households: [{ id: 'synthetic:household', installationId: 'synthetic:installation', name: 'Synthetic household', status: 'active', createdAt: stamp }], farms: [{ id: farm, householdId: 'synthetic:household', name: 'Synthetic scale farm', status: 'active', createdAt: stamp, archivedAt: null }], properties: [{ id: 'synthetic:property', farmContextId: farm, name: 'Synthetic market garden and herd', status: 'active', createdAt: stamp, archivedAt: null }], memberships: [{ id: 'synthetic:membership', participantId: actor, farmContextId: farm, roles: ['owner'], status: 'active', createdAt: stamp, archivedAt: null }], activeFarmContextId: farm, migratedLegacyAliases: [], updatedAt: stamp }, 0);
  yield record('identity', 'hearthland.identity.v1', 'identity-document', { schemaVersion: 1, farmContextId: farm, accounts: { [actor]: { id: actor, status: 'active', createdAt: stamp, updatedAt: stamp } }, participants: { [actor]: { id: actor, accountId: actor, farmContextId: farm, displayName: 'Synthetic scale owner', color: '#52734d', type: 'owner', status: 'active', updatedAt: stamp, inactiveLabel: 'Synthetic scale owner' } }, profiles: {}, migratedLegacyKeys: ['hearthland.participants.cache.v1', 'hearthland.auth.account.v1'], updatedAt: stamp }, 0);
  yield record('settings', 'hearthland.homestead.profile.v1', 'homestead-profile', { version: 2, farmContextId: farm, name: 'Synthetic scale farm', address: '', postalCode: '', propertyAcres: 100, latitude: null, longitude: null, hardinessZone: '', hardinessZoneSource: '', hardinessZoneDataYear: 2023, interests: ['garden', 'animals', 'property'], practices: { animals: [], garden: [], property: [] }, updatedAt: stamp, brandFont: 'hearthland', applyBrandTheme: false, brandPrimary: '#52734d', brandSecondary: '#c77552', brandBackground: '#faf8f2', brandSurface: '#ffffff', brandText: '#24362b', brandAccent: '#8c9f70', logoDataUrl: '' }, 0);

  const careLinks = [];
  let assignedCareRoutines = 0;
  for (let i = 0; i < profile.animals; i++) {
    const lifecycleStatus = animalLifecycle(i, rng);
    const archived = lifecycleStatus === 'archived';
    const careRoutines = [];
    if (assignedCareRoutines < profile.careRoutines && lifecycleStatus === 'active') {
      assignedCareRoutines += 1;
      const routineId = id('care-routine', i);
      const dueDate = '2026-09-18';
      careRoutines.push({
        id: routineId, kind: i % 2 ? 'inspection' : 'hoof-care', title: `Synthetic care check ${i}`, description: 'Synthetic routine animal care',
        dueDate, time: '', recurrence: 'none', intervalDays: null, recurrenceEndDate: null, recurrenceCount: null, reminderMinutes: null,
        assigneeIds: [actor], outputType: 'both', visibility: 'assigned', verificationRequired: i % 2 === 0, enabled: true, deleted: false,
        lifecycleHistory: [{ id: `${routineId}:created`, action: 'created', at: stamp, reason: 'Synthetic fixture' }],
      });
      careLinks.push({ taskId: id('care-task', assignedCareRoutines - 1), scheduleId: id('care-schedule', assignedCareRoutines - 1), eventId: id('care-event', assignedCareRoutines - 1), animalId: id('animal', i), routineId, day: dueDate, title: `Synthetic care check ${i}`, verificationRequired: i % 2 === 0 });
    }
    yield record('livestock', 'homestead.livestock.animals.full', 'animal', {
      schemaVersion: 1, trackingMode: 'individual', id: id('animal', i), name: `Synthetic animal ${i}`, speciesId: 'cattle', breedId: null, purposeIds: [], tag: `SYN-${i}`, age: '', sex: i % 5 ? 'female' : 'male', location: '', weight: '', status: i % 20 ? 'Healthy' : 'Watch',
      birth: { precision: 'exact', exactDate: new Date(Date.UTC(2014, 0, 1) + (i % 365) * 86400000).toISOString().slice(0, 10), rangeStart: null, rangeEnd: null }, breedDetail: { kind: 'unknown', description: null }, identifiers: [], careRoutines, intakeNotes: 'Synthetic capacity fixture',
      lifecycleStatus, archivedAt: archived ? stamp : null,
    }, 1 + careRoutines.length);
    yield record('livestock', 'homestead.livestock.history.v1', 'animal-history', {
      id: id('care-history', i), animalId: id('animal', i), kind: i % 3 ? 'Note' : 'Weight', date: date(i + 40), detail: i % 3 ? `Synthetic care note ${i}` : `Synthetic weight check ${800 + Math.floor(rng() * 200)} lb`,
    });
  }

  const areas = Array.from({ length: profile.sections }, (_, i) => ({ id: id('section', i), homesteadId: farm, name: `Synthetic market row ${i}`, description: '', typeId: 'permanent-no-till-bed', configurationSchemaVersion: 3, status: 'active', shape: 'rectangle', dimensions: { length: { value: 30, unit: 'ft', dimension: 'length', normalized: 30 }, width: { value: 4, unit: 'ft', dimension: 'length', normalized: 4 } }, quantity: 1, capacity: null, parentAreaId: null, mapLocationId: null, location: null, attributes: { 'sun-exposure': 'full-sun', 'growing-medium': 'soil', 'irrigation-method': 'drip' }, tags: [], userOverrides: {}, createdAt: stamp, updatedAt: stamp, archivedAt: null, source: { kind: 'user', sourceId: null } }));
  yield record('garden', 'hearthland.garden.growing-areas.v2', 'growing-area-repository', { schemaVersion: 3, catalogVersion: 'synthetic-fixture-v1', areas, catalogOverrides: [], migratedAt: stamp }, areas.length);

  const plans = [], placements = [], links = [];
  for (let year = SCALE_YEARS.start; year <= SCALE_YEARS.end; year++) for (let season = 0; season < seasonsPerYear; season++) for (let section = 0; section < profile.sections; section++) {
    const n = ((year - SCALE_YEARS.start) * seasonsPerYear + season) * profile.sections + section;
    const planId = id('plan', n), placementId = id('placement', n), areaId = id('section', section);
    const day = `${year}-${season ? '09' : '04'}-15`, finished = year < SCALE_YEARS.end;
    const harvestAmount = 60 + Math.floor(rng() * 30);
    const stages = ['transplant', 'harvest'].map((stageId, stageIndex) => {
      const taskId = id('task', n * 2 + stageIndex), scheduleId = id('schedule', n * 2 + stageIndex), eventId = id('event', n * 2 + stageIndex);
      const due = stageIndex ? `${year}-${season ? '11' : '06'}-15` : day;
      links.push({ taskId, scheduleId, eventId, planId, stageId, day: due, finished, title: `${stageId === 'transplant' ? 'Plant' : 'Harvest'} synthetic lettuce row ${section}` });
      return { id: id('stage', n * 2 + stageIndex), stageId, label: stageId, recommendedWindow: null, selectedDate: due, actualDate: finished ? due : null, enabled: true, taskId, scheduleId, calendarEventId: eventId };
    });
    plans.push({ id: planId, homesteadId: farm, growingAreaId: areaId, cropId: 'lettuce', varietyId: null, propagationMethodId: 'transplant', season: season ? 'fall' : 'spring', status: finished ? 'completed' : 'accepted', placementId, specimenIds: [], trackIndividualSpecimens: false, placementScope: 'whole-area', placementLabel: `Synthetic row ${section}`, quantity: 100, spacing: '12 in', recommendationSnapshot: {}, recommendationRuleVersion: 'synthetic-v1', recommendationCatalogVersion: 'synthetic-v1', stages, selectedAnchorStageId: 'transplant', shiftDays: 0, advisoryState: 'unknown', warnings: ['Synthetic capacity data; not growing advice.'], alternatives: [], userProceedWithDates: true, manualOverrideStageIds: [], companionPlanIds: [], predecessorPlanId: null, acceptedAt: stamp, createdAt: stamp, updatedAt: stamp });
    placements.push({ id: placementId, homesteadId: farm, growingAreaId: areaId, cropPlanId: planId, cropId: 'lettuce', varietyId: null, quantity: 100, spacing: '12 in', scope: 'whole-area', scopeLabel: `Synthetic row ${section}`, coordinates: null, plannedStartDate: day, plannedEndDate: stages[1].selectedDate, actualStartDate: finished ? day : null, actualEndDate: finished ? stages[1].selectedDate : null, status: finished ? 'completed' : 'planned', relationship: 'primary', relatedPlacementIds: [], history: [], sourceHistory: [{ id: id('seed-source', n), revision: 1, recordedAt: `${day}T12:00:00Z`, plantName: 'Lettuce', plantVersion: 'synthetic-v1', plantedQuantity: 100, growingAreaId: areaId, plantingDate: day, supplierId: 'synthetic:supplier', supplierName: 'Synthetic seed supplier', sourceKind: 'transplant', lot: id('lot', n), product: 'Synthetic lettuce transplant', acquiredOn: day, variety: '', notes: 'Synthetic source provenance', reason: 'Initial planting' }], results: finished ? [{ id: id('harvest', n), kind: 'harvest', date: stages[1].selectedDate, amount: harvestAmount, unit: 'count', attempted: null, notes: 'Synthetic harvest', recordedAt: stamp, sourceRevisionId: id('seed-source', n) }] : [], createdAt: stamp, updatedAt: stamp, archivedAt: null });
  }
  yield record('garden', 'hearthland.garden.records.v1', 'garden-records', { schemaVersion: 2, plans, placements, specimens: [], riskObservations: [], mitigationPlans: [] }, plans.length + placements.length + placements.filter(item => item.results.length).length);

  const maintenancePlans = [];
  for (let n = 0; n < profile.equipment; n++) {
    const assetId = id('equipment', n), planId = `maintenance-plan:synthetic:${n}`;
    yield record('accounting', 'hearthland.assets.v1', 'asset', { schemaVersion: 2, id: assetId, farmContextId: farm, householdId: 'synthetic:household', homesteadId: farm, categoryId: 'tractors-power', subtypeId: 'utility-tractor', assetTypeId: 'utility-tractor', configurationSchemaVersion: 2, name: `Synthetic field tractor ${n}`, description: 'Capacity fixture', assetTag: `SYN-T${n}`, manufacturer: '', model: '', serialNumber: '', vin: '', parentAssetId: null, relationshipType: null, currentLocationId: null, currentLocation: '', ownershipStatus: 'owned', lifecycleStatus: 'active', conditionRating: 'good', acquisitionDate: '2017-01-01', acquisitionVendor: 'Synthetic supplier', inServiceDate: '2017-01-01', acquisitionCostCents: null, currentEstimatedValueCents: null, attributes: {}, source: { owner: 'property', recordId: null }, maintenanceRecordIds: [], receiptIds: [], documentIds: [], history: [], createdAt: stamp, updatedAt: stamp, archivedAt: null });
    maintenancePlans.push({ schemaVersion: 1, id: planId, farmContextId: farm, assetId, title: `Synthetic tractor service ${n}`, instructions: 'Inspect and service according to the equipment manual.', intervalType: 'calendar', intervalValue: 30, intervalUnit: 'days', recurrenceAnchor: '2026-09-18', lastCompletedValue: null, lastCompletedDate: null, nextDueValue: null, nextDueDate: '2026-09-18', dueTime: '', warningThreshold: 7, categoryId: 'maintenance', priority: 'normal', estimatedMinutes: 30, assigneeIds: [actor], visibility: 'assigned', reminderMinutes: null, outputType: 'both', requiredParts: [], requiredTools: [], checklist: ['Inspect equipment'], enabled: true, verificationRequired: n % 2 === 0, source: { owner: 'property', recordId: null }, userOverrides: [], generation: 1, createdAt: stamp, updatedAt: stamp, archivedAt: null });
    links.push({ taskId: id('maintenance-task', n), scheduleId: id('maintenance-schedule', n), eventId: id('maintenance-event', n), planId, assetId, stageId: '1', day: '2026-09-18', finished: false, title: `Synthetic tractor service ${n}`, verificationRequired: n % 2 === 0 });
  }
  yield record('property', 'hearthland.property.maintenance.v1', 'maintenance-repository', { schemaVersion: 1, plans: maintenancePlans, history: [], readings: [], corrections: [] }, maintenancePlans.length);

  for (let n = 0; n < profile.inventoryItems; n++) {
    const itemId = `inventory:item:synthetic-${n}`;
    yield { ...record('inventory', '', 'inventory-item', { id: itemId, name: `Synthetic supplies ${n}`, quantityKind: 'count', canonicalUnit: 'count' }), nativeId: itemId };
    for (let year = SCALE_YEARS.start; year <= SCALE_YEARS.end; year++) {
      const transactionId = `inventory:transaction:synthetic-${n}-${year}`;
      yield { ...record('inventory', '', 'inventory-transaction', { id: transactionId, itemId, kind: year === SCALE_YEARS.start ? 'opening-balance' : 'consumption', direction: year === SCALE_YEARS.start ? 'increase' : 'decrease', quantity: { value: year === SCALE_YEARS.start ? 1000 : 10, unit: 'count', dimension: 'count', normalized: year === SCALE_YEARS.start ? 1000 : 10 }, occurredAt: `${year}-04-01T12:00:00Z`, reason: 'Synthetic stock history' }), nativeId: transactionId };
    }
  }

  function* emitWork(link) {
    const { taskId, scheduleId, eventId, day, finished, title } = link;
    const source = link.animalId ? 'livestock' : link.assetId ? 'property' : 'garden';
    const sourceRecordId = link.animalId ?? link.assetId ?? link.planId;
    const sourceRoutineId = link.animalId ? link.routineId : link.assetId ? link.planId : link.stageId;
    const common = { farmContextId: farm, title, description: 'Synthetic linked seasonal field work', source, sourceRecordId, sourceRoutineId, sourceEnabled: true, createdAt: stamp, updatedAt: stamp };
    const dedupKey = link.animalId ? `livestock:${link.animalId}:${link.routineId}:-:actionable` : link.assetId ? `property:${link.assetId}:${link.planId}:1:actionable` : `garden:${link.planId}:${link.stageId}:${day}`;
    const eventDedup = link.animalId ? `livestock:${link.animalId}:${link.routineId}:-:informational` : link.assetId ? dedupKey.replace(':actionable', ':informational') : `${dedupKey}:event`;
    yield record('tasks', 'homestead.chores.v1', 'chores', { ...common, id: taskId, occurrenceId: taskId, occurrenceNumber: 1, seriesId: null, title, done: finished, status: finished ? 'completed' : 'open', tone: 'sage', detail: common.description, dueDate: day, dueTime: '', time: '', startTime: '', timeZone: 'America/Chicago', estimatedMinutes: 20, assigneeIds: [actor], recurrence: 'none', recurrenceAnchorDay: 15, recurrenceIntervalDays: null, recurrenceEndDate: null, recurrenceCount: null, seriesArchived: false, recurrenceGenerated: false, sourceOutputType: 'both', dedupKey, generated: true, sourceControlledFields: ['title', 'description', 'dueDate'], userOverriddenFields: [], scheduleId, priority: 'normal', categoryId: link.animalId ? 'care' : link.assetId ? 'maintenance' : 'garden', visibility: 'assigned', reminderMinutes: null, archived: false, creatorId: actor, verificationRequired: link.verificationRequired ?? false, verificationState: 'not_required', syncStatus: 'current', primaryAssetId: link.assetId ?? null, relatedAssetIds: [], derivedCurrentLocationId: null, explicitLocationId: null, sourceLocationId: null, locationResolutionSource: 'none', assignmentAssetSnapshot: null, assignmentLocationSnapshot: null, assignmentCapturedAt: null, workInstructions: common.description, safetyNotes: '', accessNotes: '', managerNotes: '', requiredEquipment: [], requiredParts: [], checklist: link.assetId || link.animalId ? ['Inspect'] : [], durationAdjustments: [], completedAt: finished ? `${day}T12:00:00Z` : null, completedById: finished ? actor : null, completionHistory: finished ? [{ id: `${taskId}:completion`, taskId, occurrenceId: taskId, seriesId: null, completedAt: `${day}T12:00:00Z`, completedById: actor, previousState: 'open', resultingState: 'completed', source: 'module', notes: 'Synthetic historical completion', actualDurationMinutes: 20, checkedSteps: [], verificationState: 'not_required', assetSnapshot: null, locationSnapshot: null, locationResolutionSource: 'none', audit: { createdAt: `${day}T12:00:00Z` } }] : [], verificationHistory: [], auditHistory: [] }, 0);
    yield record('scheduling', 'hearthland.schedule.v2', 'schedule', { ...common, id: scheduleId, taskId, occurrenceId: taskId, occurrenceNumber: 1, dedupKey, category: link.animalId ? 'care' : link.assetId ? 'maintenance' : 'garden', dueDate: day, time: '', timeZone: 'America/Chicago', recurrence: 'none', recurrenceAnchorDay: 15, intervalDays: null, recurrenceEndDate: null, recurrenceCount: null, reminderMinutes: null, points: 0, assigneeIds: [actor], householdVisible: false, state: finished ? 'completed' : 'open', archived: false, completedAt: finished ? `${day}T12:00:00Z` : null, completedById: finished ? actor : null, generated: true, seriesId: null, userOverriddenFields: [] }, 0);
    yield record('calendar', 'hearthland.calendar.events.v1', 'calendar-events', { ...common, id: eventId, categoryId: link.animalId ? 'care' : link.assetId ? 'maintenance' : 'garden', startDate: day, startTime: '', timeZone: 'America/Chicago', endDate: day, endTime: '', allDay: true, participantIds: [actor], visibility: 'assigned', recurrence: 'none', reminderMinutes: null, sourceStageId: link.stageId ?? link.routineId ?? '1', outputType: 'both', dedupKey: eventDedup, generatedState: 'generated', sourceControlledFields: ['title', 'description', 'startDate', 'endDate'], userOverriddenFields: [], syncStatus: 'current', adapterVersion: link.animalId ? '1' : 'garden-plan-v1', generated: true, linkedTaskIds: [taskId], location: '', archived: false }, 0);
  }
  for (const link of links) yield* emitWork(link);
  for (const link of careLinks) yield* emitWork({ ...link, finished: false, stageId: link.routineId });

  for (let i = 0; i < plan.remainingFill; i++) {
    const occurred = date(i), animal = id('animal', i % profile.animals);
    if (i % 10 === 0) {
      const cents = 1000 + Math.floor(rng() * 9000);
      yield record('accounting', 'hearthland.expenses.v1', 'expense', { id: id('expense', i), farmContextId: farm, homesteadId: farm, expenseDate: occurred, vendor: 'Synthetic farm supplier', description: 'Synthetic feed and growing supplies', subtotalCents: cents, taxCents: 0, feesCents: 0, discountsCents: 0, totalCents: cents, currency: 'USD', paymentMethod: 'other', paymentAccount: '', receiptId: null, allocations: [], reviewClassification: 'needs-accountant-review', notes: 'Capacity fixture', confirmed: true, createdAt: stamp, updatedAt: stamp });
    } else if (i % 10 === 1) {
      yield record('livestock', 'homestead.livestock.breeding.v1', 'livestock-breeding-record', { schemaVersion: 1, id: id('breeding', i), operationId: id('breeding-operation', i), lifecycle: 'mammal-birth', speciesId: 'cattle', breedingGroupId: null, parentAnimalIds: [animal, id('animal', Math.floor((i % profile.animals) / 5) * 5)], parentGroupIds: [], exposureDate: occurred, serviceDate: occurred, expectedWindow: { start: new Date(Date.parse(`${occurred}T12:00:00Z`) + 276 * 86400000).toISOString().slice(0, 10), end: new Date(Date.parse(`${occurred}T12:00:00Z`) + 290 * 86400000).toISOString().slice(0, 10), basisDate: occurred, durationDays: 283, toleranceDays: 7 }, actionableFollowUp: { enabled: false, title: '', assigneeIds: [] }, status: 'complete', createdAt: stamp, updatedAt: stamp });
    } else {
      yield record('livestock', 'homestead.livestock.health.v1', 'livestock-health-record', { schemaVersion: 1, id: id('health', i), operationId: id('health-operation', i), kind: rng() < 0.66 ? 'symptoms' : 'veterinary-consultation', target: { type: 'animal', ids: [animal] }, occurredAt: occurred, symptoms: 'Synthetic routine observation', diagnosis: '', details: 'Synthetic ten-year capacity observation', medication: null, followUps: [], isolationLocation: '', veterinarian: '', mortality: null, privacy: 'sensitive-health', recordedByAccountId: actor, recordedAt: stamp });
    }
  }
}

export function* farmDocuments(profileName, farm = 'farm:synthetic') {
  const profile = resolveScaleProfile(profileName);
  for (let index = 0; index < profile.documents; index++) {
    const bytes = Buffer.from(`Synthetic inspection note ${index} for deterministic capacity acceptance on ${farm}.`);
    const animalIndex = index % profile.animals;
    yield {
      id: `synthetic-document:${index}`,
      owner: 'livestock',
      recordId: id('animal', animalIndex),
      fileName: `synthetic-inspection-${index}.txt`,
      mediaType: 'text/plain',
      privacyClass: 'household',
      category: 'inspection',
      safeCaption: 'Synthetic inspection',
      sourceDate: '2026-09-18',
      bytes,
    };
  }
}

export function* storedFarmFixture(profile, farm, actor) {
  for (const item of farmFixture(profile, farm, actor)) {
    const parts = splitGardenDocument(item.sourceKey, item.payload);
    for (let index = 0; index < parts.length; index++) yield { ...item, payload: parts[index], businessCount: index === 0 ? item.businessCount : 0 };
  }
}

function emptyInspection(profile) {
  return {
    profile,
    domainObservations: 0,
    businessObservations: 0,
    databaseRecords: 0,
    immutableRevisions: 0,
    embeddedDocumentBytes: 0,
    embeddedDocuments: {},
    payloadBytes: 0,
    largestPayloadBytes: 0,
    attachmentBytes: 0,
    documentCount: 0,
    owners: {},
    oversized: [],
    years: SCALE_YEARS.count,
  };
}

export function inspectFixture(profileName, partition = false) {
  const profile = canonicalScaleProfile(profileName);
  const planned = planScaleProfile(profile);
  const result = emptyInspection(profile);
  const source = partition ? storedFarmFixture(profile) : farmFixture(profile);
  for (const item of source) {
    const bytes = Buffer.byteLength(JSON.stringify(item.payload));
    result.domainObservations += item.businessCount;
    result.businessObservations += item.businessCount;
    result.databaseRecords += 1;
    result.immutableRevisions += 1;
    result.payloadBytes += bytes;
    result.largestPayloadBytes = Math.max(result.largestPayloadBytes, bytes);
    result.owners[item.owner] = (result.owners[item.owner] ?? 0) + 1;
    if (bytes > 900000) result.oversized.push({ owner: item.owner, recordType: item.recordType, bytes });
  }
  for (const item of farmFixture(profile)) {
    if (['garden-records', 'growing-area-repository', 'maintenance-repository'].includes(item.recordType)) {
      const bytes = Buffer.byteLength(JSON.stringify(item.payload));
      result.embeddedDocuments[item.recordType] = bytes;
      result.embeddedDocumentBytes += bytes;
    }
  }
  for (const document of farmDocuments(profile)) {
    result.documentCount += 1;
    result.attachmentBytes += document.bytes.length;
  }
  result.animals = planned.animals;
  result.sections = planned.sections;
  result.planned = planned;
  return result;
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('scale-farm-fixture.mjs')) {
  const inspectIndex = process.argv.indexOf('--inspect');
  if (inspectIndex >= 0) {
    const profile = process.argv[inspectIndex + 1] || 'smoke';
    const partition = process.argv.includes('--stored');
    const report = profile === '1m' && !process.argv.includes('--generate')
      ? { ...planScaleProfile(profile), generated: false, note: '1m generation is opt-in; scaling math is reported without materializing one million observations.' }
      : inspectFixture(profile, partition);
    console.log(JSON.stringify(report, null, 2));
  }
}
