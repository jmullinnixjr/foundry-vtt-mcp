import { describe, expect, it, vi } from 'vitest';
import { FolderManagementTools } from './folder-management.js';

function makeTools(queryResult: unknown = { success: true }) {
  const query = vi.fn(async () => queryResult);
  const logger: any = { info: vi.fn(), error: vi.fn(), debug: vi.fn(), child: () => logger };
  return { tools: new FolderManagementTools({ foundryClient: { query } as any, logger }), query };
}

describe('manage-folders', () => {
  it('is listed as a tool', () => {
    const { tools } = makeTools();
    expect(tools.getToolDefinitions().map(t => t.name)).toEqual(['manage-folders']);
  });

  it('forwards list with an optional type', async () => {
    const { tools, query } = makeTools({ success: true, folders: [] });
    await tools.handleManageFolders({ action: 'list', type: 'Actor' });
    expect(query).toHaveBeenCalledWith('foundry-mcp-bridge.manage-folders', {
      action: 'list',
      type: 'Actor',
    });
  });

  it('forwards create with a parent', async () => {
    const { tools, query } = makeTools({ success: true, id: 'f1' });
    await tools.handleManageFolders({
      action: 'create',
      type: 'Actor',
      name: 'Christmas',
      parent: 'One-shots',
    });
    expect(query).toHaveBeenCalledWith('foundry-mcp-bridge.manage-folders', {
      action: 'create',
      type: 'Actor',
      name: 'Christmas',
      parent: 'One-shots',
    });
  });

  it('forwards move, including null to clear the folder', async () => {
    const { tools, query } = makeTools();
    await tools.handleManageFolders({ action: 'move', type: 'Actor', ids: ['a1'], folder: null });
    expect(query).toHaveBeenCalledWith('foundry-mcp-bridge.manage-folders', {
      action: 'move',
      type: 'Actor',
      ids: ['a1'],
      folder: null,
    });
  });

  it('rejects bad input before querying Foundry', async () => {
    const { tools, query } = makeTools();
    await expect(tools.handleManageFolders({ action: 'create', type: 'Actor' })).rejects.toThrow();
    await expect(
      tools.handleManageFolders({ action: 'create', type: 'Token', name: 'x' })
    ).rejects.toThrow();
    await expect(
      tools.handleManageFolders({ action: 'move', type: 'Actor', ids: [], folder: 'x' })
    ).rejects.toThrow();
    expect(query).not.toHaveBeenCalled();
  });

  it('surfaces a module error', async () => {
    const { tools } = makeTools({ success: false, error: 'Actor not found: a9' });
    await expect(
      tools.handleManageFolders({ action: 'move', type: 'Actor', ids: ['a9'], folder: 'X' })
    ).rejects.toThrow('Actor not found: a9');
  });
});
