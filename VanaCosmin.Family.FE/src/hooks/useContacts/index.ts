export { checkPins, type PinCheck, pinCheck } from './checkPins';
export {
  type ContactsDraft,
  expectedContactsVersion,
  loadContacts,
  loadContactsData,
  mergeWithMemory,
  repairContacts,
  updateContacts,
  updateContactsData,
} from './contacts';
export {
  type Contacts,
  type ContactsData,
  decryptContactsData,
  encryptContactsData,
  encryptContactsFor,
  type InvitationPlans,
  type KnownVaults,
  openContacts,
  type SeenItems,
} from './contactsDocument';
export { ContactsError, type ContactsProblem, contactsProblemOf } from './contactsError';
export { type ContactsSnapshot, type ContactsStatus, contactsStore } from './contactsStore';
export { normalizeEmail } from './mergeContacts';
export {
  canShareWith,
  comparePerson,
  compareWithPin,
  isCompared,
  isStillCompared,
  lookupPerson,
  markVerified,
  ownFingerprint,
  type PersonChange,
  PersonKeysError,
  type PersonResolution,
  type PersonState,
  type PersonTarget,
  pinOnFirstUse,
  rejectFingerprint,
  type ResolvedPerson,
  resolvePerson,
  verifyPersonKeys,
} from './resolvePerson';
export { rememberContactsVersion } from './seenContacts';
export { keyChangedPath, useContacts, usePersonResolver } from './useContacts';
