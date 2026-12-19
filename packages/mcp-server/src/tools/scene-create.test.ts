import { describe, expect, it, vi } from 'vitest';
import { SceneTools } from './scene.js';

function makeTools(queryResult: unknown = { success: true, sceneId: 's1' }) {
  const query = vi.fn(async () => queryResult);
  const logger: any = { info: vi.fn(), error: vi.fn(), debug: vi.fn(), child: () => logger };
  return { tools: new SceneTools({ foundryClient: { query } as any, logger }), query };
}

describe('create-scene', () => {
  it('is listed as a tool', () => {
    const { tools } = makeTools();
    expect(tools.getToolDefinitions().map(tool => tool.name)).toContain('create-scene');
  });

  it('sends defaults to the module query', async () => {
    const { tools, query } = makeTools();
    await tools.handleCreateScene({
      name: 'Great Hall',
      image_path: 'worlds/w/dnd-os-assets/maps/hall.png',
    });
    expect(query).toHaveBeenCalledWith('foundry-mcp-bridge.create-scene', {
      name: 'Great Hall',
      imagePath: 'worlds/w/dnd-os-assets/maps/hall.png',
      gridSize: 100,
      gridDistance: 5,
      gridUnits: 'ft',
      activate: false,
      navigation: true,
    });
  });

  it('passes folder, grid and activation options', async () => {
    const { tools, query } = makeTools();
    await tools.handleCreateScene({
      name: 'Hall',
      image_path: 'worlds/w/maps/hall.png',
      grid_size: 140,
      folder: 'Christmas',
      activate: true,
    });
    expect(query).toHaveBeenCalledWith(
      'foundry-mcp-bridge.create-scene',
      expect.objectContaining({ gridSize: 140, folderName: 'Christmas', activate: true })
    );
  });

  it('rejects bad input before querying Foundry', async () => {
    const { tools, query } = makeTools();
    await expect(tools.handleCreateScene({ name: 'Hall' })).rejects.toThrow();
    await expect(
      tools.handleCreateScene({ name: 'Hall', image_path: 'x.png', grid_size: 20 })
    ).rejects.toThrow();
    expect(query).not.toHaveBeenCalled();
  });

  it('surfaces a module error', async () => {
    const { tools } = makeTools({ success: false, error: 'A scene named "Hall" already exists' });
    await expect(
      tools.handleCreateScene({ name: 'Hall', image_path: 'worlds/w/maps/hall.png' })
    ).rejects.toThrow('already exists');
  });
});
