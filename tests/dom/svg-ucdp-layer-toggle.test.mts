/**
 * The SVG map now draws armed-conflict events, so the mobile picker must offer
 * the same Armed Conflict Events control the desktop map already has.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MapComponent } from '@/components/Map';

type SvgMap = {
  container: HTMLElement;
  controlDisclosureCleanups: (() => void)[];
  canToggleLayer: () => boolean;
  layerZoomOverrides: Record<string, boolean>;
  scheduleRender: () => void;
  state: { layers: Record<string, boolean>; zoom: number };
  createLayerToggles: () => HTMLElement;
};

describe('SVG armed-conflict layer toggle', () => {
  let map: SvgMap;

  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    map = Object.create(MapComponent.prototype) as unknown as SvgMap;
    Object.assign(map, {
      container: document.createElement('div'),
      controlDisclosureCleanups: [],
      canToggleLayer: () => true,
      layerZoomOverrides: {},
      scheduleRender: vi.fn(),
      state: { layers: { ucdpEvents: true }, zoom: 4 },
    });
    map.container.appendChild(map.createLayerToggles());
    document.body.append(map.container);
  });

  afterEach(() => {
    map.controlDisclosureCleanups.forEach((cleanup) => cleanup());
    map.container.remove();
    vi.unstubAllGlobals();
  });

  it('offers Armed Conflict Events on the SVG picker and starts it on', () => {
    const toggle = map.container.querySelector<HTMLButtonElement>('.layer-toggle[data-layer="ucdpEvents"]');
    expect(toggle).not.toBeNull();
    expect(toggle?.classList.contains('active')).toBe(true);
    expect(toggle?.getAttribute('aria-pressed')).toBe('true');
  });
});
