/**
 * Logi i18n fragment owned by one workstream ("wave2": comparisons and security).
 * Keys MUST exist in both es and en (enforced by tests/i18nParity.test.js).
 * Key namespace convention: logi.wave2.<surface>.<actionId>.{label,description}
 */
export const logiWave2Es = {
  // Comparador (diffs)
  'logi.wave2.comparator.explain_change.label': 'Explicar el cambio',
  'logi.wave2.comparator.explain_change.description': 'Explica qué cambia entre las dos versiones y el riesgo de desplegarlo. Se envía el diff por bloques (hunks), sin el contenido completo del archivo.',
  'logi.wave2.comparator.access_delta.label': 'Acceso ganado y perdido',
  'logi.wave2.comparator.access_delta.description': 'Para perfiles y permission sets: resume los permisos que se ganan y los que se pierden entre ambas versiones del XML.',
  'logi.wave2.comparator.release_notes.label': 'Notas de versión',
  'logi.wave2.comparator.release_notes.description': 'Redacta notas de versión en Markdown a partir del diff, listas para copiar.',

  // Analizador de permisos
  'logi.wave2.permissionDiff.explain_effective_access.label': 'Explicar el acceso efectivo',
  'logi.wave2.permissionDiff.explain_effective_access.description': 'Explica qué puede hacer el perfil, permission set, objeto o usuario analizado y de qué origen procede cada acceso.',
  'logi.wave2.permissionDiff.flag_risky_permissions.label': 'Marcar permisos de riesgo',
  'logi.wave2.permissionDiff.flag_risky_permissions.description': 'Detecta accesos delicados (por ejemplo Modify All Records o View All Records) y explica por qué importan. No cubre los permisos de sistema como Modify All Data.',

  // Acceso a objetos y campos
  'logi.wave2.permissionAccess.explain_pending_changes.label': 'Explicar cambios pendientes',
  'logi.wave2.permissionAccess.explain_pending_changes.description': 'Explica qué concederían o retirarían los cambios en cola antes de aplicarlos. No aplica nada.',
  'logi.wave2.permissionAccess.least_privilege.label': 'Sugerir mínimo privilegio',
  'logi.wave2.permissionAccess.least_privilege.description': 'Propone cómo reducir el acceso al recurso seleccionado. Solo genera una sugerencia: los cambios los haces tú en la matriz.',

  // Comparar tipo de metadata
  'logi.wave2.metadataTypeCompare.summarize_drift.label': 'Resumir diferencias',
  'logi.wave2.metadataTypeCompare.summarize_drift.description': 'Resume la deriva del tipo de metadata entre ambas orgs: miembros que faltan en un lado y miembros que difieren.',

  // Comparar Custom Settings
  'logi.wave2.customSettingsCompare.summarize_drift.label': 'Resumir diferencias',
  'logi.wave2.customSettingsCompare.summarize_drift.description': 'Resume las diferencias de la Custom Setting entre ambas orgs. Los valores de campos sensibles se ocultan antes de enviarlos.',

  // Comparar Custom Metadata
  'logi.wave2.customMetadataCompare.summarize_drift.label': 'Resumir diferencias',
  'logi.wave2.customMetadataCompare.summarize_drift.description': 'Resume las diferencias del Custom Metadata Type entre ambas orgs. Los valores de campos sensibles se ocultan antes de enviarlos.',

  // Comparar cobertura Apex
  'logi.wave2.apexCoverage.summarize_drift.label': 'Resumir diferencias',
  'logi.wave2.apexCoverage.summarize_drift.description': 'Resume cómo difiere la cobertura Apex entre ambas orgs: retrocesos, clases solo en un lado y clases bajo el 75 %.',

  // Dependencias de picklist
  'logi.wave2.fieldDependency.summarize_drift.label': 'Resumir diferencias',
  'logi.wave2.fieldDependency.summarize_drift.description': 'Resume las diferencias en las dependencias de picklist del objeto entre ambas orgs y su efecto al desplegar.',

  // Comparar registros
  'logi.wave2.recordCompare.meaningful_differences.label': 'Diferencias relevantes',
  'logi.wave2.recordCompare.meaningful_differences.description': 'Separa las diferencias con significado de negocio del ruido de campos de sistema (fechas de modificación, Id, propietario). Envía valores de registros: pide confirmación y enmascara emails, teléfonos e IBAN.'
};

export const logiWave2En = {
  // Comparator (diffs)
  'logi.wave2.comparator.explain_change.label': 'Explain the change',
  'logi.wave2.comparator.explain_change.description': 'Explains what changes between the two versions and how risky it is to deploy. The diff is sent by hunks, not the whole file.',
  'logi.wave2.comparator.access_delta.label': 'Access gained and lost',
  'logi.wave2.comparator.access_delta.description': 'For profiles and permission sets: summarises the permissions gained and lost between both XML versions.',
  'logi.wave2.comparator.release_notes.label': 'Release notes',
  'logi.wave2.comparator.release_notes.description': 'Writes Markdown release notes from the diff, ready to copy.',

  // Permission analyzer
  'logi.wave2.permissionDiff.explain_effective_access.label': 'Explain effective access',
  'logi.wave2.permissionDiff.explain_effective_access.description': 'Explains what the analysed profile, permission set, object or user can do and where each access comes from.',
  'logi.wave2.permissionDiff.flag_risky_permissions.label': 'Flag risky permissions',
  'logi.wave2.permissionDiff.flag_risky_permissions.description': 'Detects sensitive access (for example Modify All Records or View All Records) and explains why it matters. It does not cover system permissions such as Modify All Data.',

  // Object & field access
  'logi.wave2.permissionAccess.explain_pending_changes.label': 'Explain pending changes',
  'logi.wave2.permissionAccess.explain_pending_changes.description': 'Explains what the queued changes would grant or revoke before you apply them. It applies nothing.',
  'logi.wave2.permissionAccess.least_privilege.label': 'Suggest least privilege',
  'logi.wave2.permissionAccess.least_privilege.description': 'Suggests how to reduce access to the selected resource. It only drafts a suggestion: you make the changes in the matrix yourself.',

  // Metadata type compare
  'logi.wave2.metadataTypeCompare.summarize_drift.label': 'Summarize differences',
  'logi.wave2.metadataTypeCompare.summarize_drift.description': 'Summarises the drift of the metadata type between both orgs: members missing on one side and members that differ.',

  // Custom Settings compare
  'logi.wave2.customSettingsCompare.summarize_drift.label': 'Summarize differences',
  'logi.wave2.customSettingsCompare.summarize_drift.description': 'Summarises the differences of the Custom Setting between both orgs. Values of sensitive fields are hidden before sending.',

  // Custom Metadata compare
  'logi.wave2.customMetadataCompare.summarize_drift.label': 'Summarize differences',
  'logi.wave2.customMetadataCompare.summarize_drift.description': 'Summarises the differences of the Custom Metadata Type between both orgs. Values of sensitive fields are hidden before sending.',

  // Apex coverage compare
  'logi.wave2.apexCoverage.summarize_drift.label': 'Summarize differences',
  'logi.wave2.apexCoverage.summarize_drift.description': 'Summarises how Apex coverage differs between both orgs: regressions, classes on one side only and classes below 75%.',

  // Picklist dependencies
  'logi.wave2.fieldDependency.summarize_drift.label': 'Summarize differences',
  'logi.wave2.fieldDependency.summarize_drift.description': 'Summarises the differences in the object\'s picklist dependencies between both orgs and their effect on deployment.',

  // Record compare
  'logi.wave2.recordCompare.meaningful_differences.label': 'Meaningful differences',
  'logi.wave2.recordCompare.meaningful_differences.description': 'Separates differences with business meaning from system-field noise (modified dates, Id, owner). Sends record values: asks for confirmation and masks emails, phones and IBANs.'
};
