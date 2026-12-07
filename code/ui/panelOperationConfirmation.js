import { confirmSfocOrgAction } from './sfocModal.js';

/** Reuse the panel confirmation and return a concrete reason on the chat path. */
export async function confirmPanelOperation(options, action, isSameSelection) {
  const { orgId } = action;
  const canProceed = async () => (!options.canProceed || await options.canProceed([orgId])) && isSameSelection();
  if (!(await canProceed())) return 'PERMISSION_OR_CONTEXT_CHANGED';
  const automatic = await options.canSkipConfirmation?.([orgId]);
  if (!automatic && !await (options.confirmAction || confirmSfocOrgAction)(action)) return 'USER_CANCELLED';
  if (!(await canProceed())) return 'PERMISSION_OR_CONTEXT_CHANGED';
  if (automatic && (!await options.canSkipConfirmation([orgId]) || !isSameSelection())) return 'PERMISSION_OR_CONTEXT_CHANGED';
  return '';
}
