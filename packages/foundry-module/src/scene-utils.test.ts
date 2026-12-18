import { describe, expect, it } from 'vitest';
import { resolveSceneImagePath } from './scene-utils.js';

describe('resolveSceneImagePath', () => {
  const world = 'test-world';

  it('accepts a world-relative path and strips a leading slash', () => {
    expect(resolveSceneImagePath('worlds/test-world/dnd-os-assets/maps/hall.png', world)).toBe(
      'worlds/test-world/dnd-os-assets/maps/hall.png'
    );
    expect(resolveSceneImagePath('/worlds/test-world/maps/hall.webp', world)).toBe(
      'worlds/test-world/maps/hall.webp'
    );
  });

  it('accepts a Forge asset URL inside the same world folder', () => {
    const url = 'https://assets.forge-vtt.com/abc123/worlds/test-world/dnd-os-assets/maps/hall.jpg';
    expect(resolveSceneImagePath(url, world)).toBe(url);
  });

  it.each([
    ['another world', 'worlds/other-world/maps/hall.png'],
    ['a path outside worlds', 'modules/some-module/hall.png'],
    ['a nested worlds segment', 'modules/x/worlds/test-world/hall.png'],
    ['traversal', 'worlds/test-world/../other-world/hall.png'],
    ['encoded traversal', 'worlds/test-world/%2E%2E/other-world/hall.png'],
    ['a file directly in worlds', 'worlds/hall.png'],
    ['an unsupported type', 'worlds/test-world/maps/hall.svg'],
    ['backslashes', 'worlds\\test-world\\maps\\hall.png'],
    ['another host', 'https://example.com/worlds/test-world/maps/hall.png'],
    ['plain http on Forge', 'http://assets.forge-vtt.com/abc/worlds/test-world/maps/hall.png'],
    ['a data URL', 'data:image/png;base64,AAAA'],
    ['an empty value', '  '],
  ])('refuses %s', (_label, input) => {
    expect(() => resolveSceneImagePath(input, world)).toThrow();
  });
});
