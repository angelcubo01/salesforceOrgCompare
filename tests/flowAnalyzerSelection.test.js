import { describe, expect, it } from 'vitest';
import { defaultVersions, matchFlow } from '../code/flowAnalyzer/selection.js';

describe('Flow selection', () => {
  const versions = [{ Id: '3', VersionNumber: 3 }, { Id: '12', VersionNumber: 12 }, { Id: '9', VersionNumber: 9 }];
  it('matches namespace and API name instead of label', () => {
    const candidates = [{ NamespacePrefix: 'x', DeveloperName: 'Sales', MasterLabel: 'A' }, { NamespacePrefix: null, DeveloperName: 'Sales', MasterLabel: 'B' }];
    expect(matchFlow({ DeveloperName: 'Sales', MasterLabel: 'A' }, candidates)).toBe(candidates[1]);
  });
  it('uses the active version and reports fallback to latest', () => {
    expect(defaultVersions({ ActiveVersionId: '3' }, versions).left.Id).toBe('3');
    expect(defaultVersions({}, versions)).toMatchObject({ left: { Id: '12' }, fallback: true });
    expect(defaultVersions({ ActiveVersionId: '301ABCDEFGHIJKLM' }, [{ Id:'301ABCDEFGHIJKLMAAA', VersionNumber:1 }]).fallback).toBe(false);
  });
  it('selects the two most recent versions for comparison in one org', () => {
    expect(defaultVersions({}, versions, true)).toMatchObject({ left: { Id: '9' }, right: { Id: '12' } });
  });
});
