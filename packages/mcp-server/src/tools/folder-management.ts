import { z } from 'zod';
import { FoundryClient } from '../foundry-client.js';
import { Logger } from '../logger.js';

export const FOLDER_TYPES = [
  'Actor',
  'Item',
  'Scene',
  'JournalEntry',
  'RollTable',
  'Playlist',
  'Macro',
  'Cards',
] as const;

export interface FolderManagementToolsOptions {
  foundryClient: FoundryClient;
  logger: Logger;
}

const folderType = z.enum(FOLDER_TYPES);

const argsSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('list'), type: folderType.optional() }),
  z.object({
    action: z.literal('create'),
    type: folderType,
    name: z.string().trim().min(1),
    parent: z.string().trim().min(1).optional(),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, 'color must be a hex value like #4a90e2')
      .optional(),
  }),
  z.object({
    action: z.literal('move'),
    type: folderType,
    ids: z.array(z.string().trim().min(1)).min(1),
    folder: z.string().trim().min(1).nullable(),
  }),
]);

export class FolderManagementTools {
  private foundryClient: FoundryClient;
  private logger: Logger;

  constructor({ foundryClient, logger }: FolderManagementToolsOptions) {
    this.foundryClient = foundryClient;
    this.logger = logger.child({ component: 'FolderManagementTools' });
  }

  getToolDefinitions() {
    return [
      {
        name: 'manage-folders',
        description:
          'List, create, and move world documents between sidebar folders (actors, items, scenes, ' +
          'journals and more). "list" shows folders with their parent and entry count. "create" makes ' +
          'a folder, optionally nested under a parent, and returns the existing one if the same name ' +
          'already exists there. "move" puts existing documents into a folder (name or id; a new name ' +
          'creates a top-level folder) or out of folders with folder: null. GM only.',
        inputSchema: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['list', 'create', 'move'] },
            type: {
              type: 'string',
              enum: [...FOLDER_TYPES],
              description: 'Document type the folder holds. Required for create and move.',
            },
            name: { type: 'string', description: 'For "create": the folder name.' },
            parent: {
              type: 'string',
              description: 'For "create": optional parent folder (name or id) of the same type.',
            },
            color: {
              type: 'string',
              description: 'For "create": optional hex color, e.g. #4a90e2.',
            },
            ids: {
              type: 'array',
              items: { type: 'string' },
              description: 'For "move": ids of the documents to move.',
            },
            folder: {
              type: ['string', 'null'],
              description: 'For "move": target folder name or id, or null for no folder.',
            },
          },
          required: ['action'],
        },
      },
    ];
  }

  async handleManageFolders(args: any): Promise<any> {
    const parsed = argsSchema.parse(args);
    this.logger.info('Folder operation', { action: parsed.action });
    const result = await this.foundryClient.query('foundry-mcp-bridge.manage-folders', parsed);
    if (!result?.success) {
      throw new Error(`Folder ${parsed.action} failed: ${result?.error ?? 'Unknown error'}`);
    }
    return result;
  }
}
