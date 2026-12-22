import { describe, it, expect } from 'vitest';
import { buildDiscoverBannerLineHtml } from '../shared/landingDiscoverBanner.js';

describe('landingDiscoverBanner', () => {
  const t = (key) => {
    if (key === 'code.landingDiscoverBanner') return 'Quick search:';
    if (key === 'code.landingEnvironmentShortcut') return 'Switch environment:';
    if (key === 'code.landingEnvironmentPrimary') return 'primary';
    if (key === 'code.landingEnvironmentSecondary') return 'comparison';
    if (key === 'code.landingPicklistShortcut') return 'then arrows + Enter';
    return key;
  };

  it('una sola línea con lead y atajos de Windows/Linux', () => {
    const html = buildDiscoverBannerLineHtml(t, false);
    expect(html).toContain('app-landing-discover-lead');
    expect(html).toContain('app-landing-discover-shortcuts');
    expect(html).toContain('<kbd>Ctrl+K</kbd>');
    expect(html).not.toContain('⌘');
    expect(html).toContain('<kbd>Alt+1</kbd>');
    expect(html).toContain('<kbd>Alt+2</kbd>');
    expect(html).toContain('arrows + Enter');
  });

  it('en Mac muestra solo los atajos de Mac', () => {
    const html = buildDiscoverBannerLineHtml(t, true);
    expect(html).toContain('<kbd>⌘ + K</kbd>');
    expect(html).toContain('<kbd>⌥ + 1</kbd>');
    expect(html).toContain('<kbd>⌥ + 2</kbd>');
    expect(html).not.toContain('Ctrl');
    expect(html).not.toContain('Alt+');
  });
});
