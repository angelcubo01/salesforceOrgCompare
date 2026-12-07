import { describe, expect, it } from 'vitest';
import { parseApexDebugLog, sliceParsedForExecution } from '../shared/apexLogParser.js';
import { shouldShowExecutionSelector } from '../code/lib/apexLogViewer/executionSelector.js';

const log = `65.0 APEX_CODE,DEBUG
12:00:00.0 (1000000)|EXECUTION_STARTED
12:00:00.0 (2000000)|CODE_UNIT_STARTED|[EXTERNAL]|01pxx|BillingChecks.testFirst
12:00:00.0 (3000000)|LIMIT_USAGE|[1]|SOQL|2|100
12:00:00.0 (4000000)|FATAL_ERROR|System.AssertException: First failed
12:00:00.0 (5000000)|EXECUTION_FINISHED
12:00:00.0 (6000000)|EXECUTION_STARTED
12:00:00.0 (7000000)|CODE_UNIT_STARTED|[EXTERNAL]|01pxx|BillingChecks.verifySecond
12:00:00.0 (8000000)|LIMIT_USAGE|[1]|SOQL|7|100
12:00:00.0 (9000000)|EXECUTION_FINISHED`;

describe('test execution selection', () => {
  it('offers the selector for test methods and multiple executions, including unconventional names', () => {
    const parsed = parseApexDebugLog(log);
    expect(parsed.meta.isTestLog).toBe(true);
    expect(shouldShowExecutionSelector(parsed)).toBe(true);
    expect(shouldShowExecutionSelector(parseApexDebugLog(log.split('12:00:00.0 (6000000)')[0]))).toBe(true);
    expect(shouldShowExecutionSelector({ executions: [{ isTest: false }, { isTest: false }] })).toBe(true);
    expect(shouldShowExecutionSelector({ executions: [{ isTest: false }] })).toBe(false);
  });

  it('updates limits and errors for each method and restores all data', () => {
    const parsed = parseApexDebugLog(log);
    const first = sliceParsedForExecution(parsed, 0);
    const second = sliceParsedForExecution(parsed, 1);
    expect(first.limitPeak.SOQL.used).toBe(2);
    expect(first.issues.filter((issue) => issue.type === 'error')).toHaveLength(1);
    expect(second.limitPeak.SOQL.used).toBe(7);
    expect(second.issues.filter((issue) => issue.type === 'error')).toHaveLength(0);
    expect(sliceParsedForExecution(parsed, 'all')).toBe(parsed);
    expect(parsed.limitPeak.SOQL.used).toBe(7);
  });
});
