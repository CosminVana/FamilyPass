import { normalizeGuid } from '~/crypto';
import { pinOnFirstUse, updateContacts } from '~/hooks/useContacts';
import {
  classifyMemberError,
  type MemberActionResult,
  removeFromVault,
} from '~/hooks/useVaultMembers';
import { summarizeVault } from '~/hooks/useVaultSummaries';
import { api, type ThunkResult } from '~/store';

import { rotateVault, type RotationOutcome } from './rotateVault';
import type { RotationLimits, RotationQuestion } from './rotation';

export type RotationAnswer = 'keep' | 'compared' | 'remove' | 'cancel';

export type AskAboutPerson = (question: RotationQuestion) => Promise<RotationAnswer>;

const removePerson =
  ({ vaultId, userId }: RotationQuestion): ThunkResult<Promise<MemberActionResult>> =>
  async (dispatch) => {
    try {
      const vaults = await dispatch(
        api.endpoints.vaults.initiate(undefined, { subscribe: false, forceRefetch: true }),
      ).unwrap();
      const vault = vaults.find((candidate) => normalizeGuid(candidate.id) === vaultId);
      if (!vault) return 'forbidden';
      const summary = summarizeVault(vault);
      if (summary.problem) return 'failed';
      return await dispatch(removeFromVault(summary, { userId, status: 'Active' }));
    } catch (error) {
      return classifyMemberError(error);
    }
  };

export const applyAnswer =
  (
    question: RotationQuestion,
    answer: Exclude<RotationAnswer, 'cancel'>,
  ): ThunkResult<Promise<MemberActionResult>> =>
  async (dispatch) => {
    if (answer === 'compared') return 'done';
    if (answer === 'remove') return dispatch(removePerson(question));
    const { reason, recipient } = question;
    if (reason !== 'unpinned' || !recipient) return 'failed';
    try {
      await dispatch(updateContacts((draft) => pinOnFirstUse(draft, recipient)));
      return 'done';
    } catch (error) {
      return classifyMemberError(error);
    }
  };

export const limitsWithout = (limits: RotationLimits, userId: string): RotationLimits => ({
  ...limits,
  removed: [...(limits.removed ?? []), userId],
  ...(limits.confirmed
    ? { confirmed: limits.confirmed.filter((id) => normalizeGuid(id) !== normalizeGuid(userId)) }
    : {}),
});

export const rotateWithQuestions =
  (
    vaultId: string,
    ask: AskAboutPerson,
    limits: RotationLimits = {},
    onStart?: (itemCount: number) => void,
  ): ThunkResult<Promise<RotationOutcome>> =>
  async (dispatch) => {
    let current = limits;
    for (;;) {
      const outcome = await dispatch(rotateVault(vaultId, current, onStart));
      if (outcome.result !== 'stopped' || !outcome.question) return outcome;
      const { question } = outcome;
      const answer = await ask(question);
      if (answer === 'cancel') return outcome;
      const applied = await dispatch(applyAnswer(question, answer));
      if (applied !== 'done') return { result: applied };
      if (answer === 'remove') current = limitsWithout(current, question.userId);
    }
  };
