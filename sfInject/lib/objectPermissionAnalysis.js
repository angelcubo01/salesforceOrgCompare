import { isPermissionResourceApiName } from '../../shared/permissionsDiffCore.js';

export const OBJECT_PERMISSION_ANALYSIS_INTEGRATION = 'objectPermissionAnalysis';
export const OBJECT_PERMISSION_ANALYSIS_MESSAGE = 'sfInject:openObjectPermissionAnalysis';
export const SETUP_OBJECT_ID_RE = /^01I[A-Za-z0-9]{12}(?:[A-Za-z0-9]{3})?$/;

const SETUP_HOST_RE = /\.(?:salesforce-setup\.com|salesforce\.com|lightning\.force\.com)$/;
const OBJECT_MANAGER_PATH_RE = /^\/lightning\/setup\/ObjectManager\/([^/]+)\/(Details|FieldsAndRelationships)\/view\/?$/i;

export function parseObjectPermissionSetupPage(href) {
  try {
    const url = new URL(href);
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        !SETUP_HOST_RE.test(url.hostname)) return null;
    const match = url.pathname.match(OBJECT_MANAGER_PATH_RE);
    if (!match) return null;
    const objectKey = decodeURIComponent(match[1]);
    if (!SETUP_OBJECT_ID_RE.test(objectKey) && !isPermissionResourceApiName(objectKey)) return null;
    return {
      origin: url.origin,
      objectKey,
      view: match[2].toLowerCase() === 'details' ? 'object' : 'field'
    };
  } catch {
    return null;
  }
}
