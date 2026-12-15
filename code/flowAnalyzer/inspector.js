function list(value) {
  return Array.isArray(value) ? value : value ? [value] : [];
}

export function formatFlowValue(value) {
  if (value == null) return '—';
  if (Array.isArray(value)) return value.map(formatFlowValue).join(', ');
  if (typeof value !== 'object') return String(value);
  const typed = ['elementReference', 'stringValue', 'booleanValue', 'numberValue', 'dateValue', 'dateTimeValue', 'timeValue', 'formulaDataType', 'apexValue'];
  for (const key of typed) {
    if (value[key] != null) return formatFlowValue(value[key]);
  }
  const present = Object.entries(value).filter(([key, item]) =>
    item != null && key !== 'attributes' && (!Array.isArray(item) || item.length)
  );
  return present.map(([key, item]) => `${key}: ${formatFlowValue(item)}`).join(' · ') || '—';
}

function conditionGroup(key, record, conditions) {
  return {
    key,
    nameKey: key === 'filters' ? 'field' : 'resource',
    logic: record.conditionLogic || record.filterLogic,
    rows: list(conditions).map(condition => ({
      name: condition.leftValueReference || condition.field,
      operator: condition.operator,
      value: condition.rightValue ?? condition.value
    }))
  };
}

function fields(key, values) {
  return { key, fields: values.filter(([, value]) => value != null && value !== '') };
}

function mappings(key, parameters, nameKey = 'parameter') {
  return {
    key, nameKey,
    rows: list(parameters).map(entry => ({
      name: entry.name || entry.field,
      value: entry.value ?? entry.assignToReference
    }))
  };
}

export function describeFlowItem(item) {
  const value = item.value;
  const sections = [fields('identity', [
    ['label', value.label], ['apiName', value.name], ['description', value.description]
  ])];
  sections.push(fields('configuration', [
    ['object', value.object || value.objectType], ['trigger', value.triggerType],
    ['recordTrigger', value.recordTriggerType],
    ['record', value.inputReference],
    ['updateExisting', value.doesUpsert],
    ['action', value.actionName],
    ['actionType', value.actionType === value.actionName ? null : value.actionType],
    ['calledFlow', value.flowName],
    ['collection', value.collectionReference],
    ['iteration', value.iterationOrder],
    ['decisionLogic', value.decisionLogic],
    ['dataType', value.dataType],
    ['scale', value.scale],
    ['isCollection', value.isCollection],
    ['input', value.isInput],
    ['output', value.isOutput],
    ['initialValue', value.value]
  ]));
  const filterKey = item.type === 'start' ? 'entryConditions' : 'filters';
  sections.push(
    conditionGroup('conditions', value, value.conditions),
    { ...conditionGroup(filterKey, value, value.filters), nameKey: 'field' },
    fields('entryFormula', [['formula', value.filterFormula]]),
    fields('sort', [['sortOrder', value.sortOrder], ['sortField', value.sortField]]),
    fields('recordStorage', [
      ['recordCount', value.getFirstRecordOnly == null ? null : value.getFirstRecordOnly ? 'first' : value.limit != null ? 'limited' : 'all'],
      ['recordLimit', value.limit],
      ['automaticStorage', value.storeOutputAutomatically],
      ['outputVariable', value.outputReference],
      ['storedFields', value.queriedFields?.length ? value.queriedFields : null],
      ['assignNull', value.assignNullValuesIfNoRecordsFound]
    ]),
    {
      key: 'assignmentValues', nameKey: 'variable',
      rows: list(value.assignmentItems).map(entry => ({
        name: entry.assignToReference,
        operator: entry.operator,
        value: entry.value
      }))
    },
    mappings('fieldValues', value.inputAssignments, 'field'),
    mappings('inputs', value.inputParameters),
    mappings(item.type === 'recordLookups' ? 'storedFieldMappings' : 'outputs',
      value.outputParameters?.length ? value.outputParameters : value.outputAssignments,
      item.type === 'recordLookups' ? 'field' : 'parameter'),
    fields('outputVariable', [['recordIdVariable', value.assignRecordIdToReference]])
  );
  const outcomes = list(value.rules).map(rule => ({
    ...conditionGroup('conditions', rule, rule.conditions),
    title: rule.label || rule.name,
    fields: fields('outcomeDetails', [
      ['outcomeLabel', rule.label], ['outcomeApiName', rule.name],
      ['description', rule.description], ['outcomeInstructions', rule.instructions],
      ['onlyNewlyMet', rule.doesRequireRecordChangedToMeetCriteria]
    ]).fields,
    target: rule.connector?.targetReference
  }));
  if (item.type === 'decisions') outcomes.push({
    title: value.defaultConnectorLabel,
    target: value.defaultConnector?.targetReference,
    rows: [],
    fallback: true
  });
  return {
    sections: sections.filter(section => section.fields?.length || section.rows?.length),
    outcomes, expression: value.expression
  };
}
