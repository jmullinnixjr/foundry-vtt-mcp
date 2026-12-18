import path from 'path';
import { promises as fs } from 'fs';
import { z } from 'zod';
import { FoundryClient } from '../foundry-client.js';
import { Logger } from '../logger.js';

export const MAX_ASSET_BYTES = 5 * 1024 * 1024;

export type AssetDestination = 'general' | 'portraits' | 'tokens' | 'maps';
export type SupportedAssetMime = 'image/png' | 'image/jpeg' | 'image/webp';

export interface UploadAssetToolsOptions {
  foundryClient: FoundryClient;
  logger: Logger;
  allowedRoots: string[];
}

function isWithinRoot(filePath: string, rootPath: string): boolean {
  const relative = path.relative(rootPath, filePath);
  return (
    relative === '' ||
    (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))
  );
}

export function detectImageMime(bytes: Buffer): SupportedAssetMime | null {
  if (
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
    bytes.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function extensionForMime(mimeType: SupportedAssetMime): string {
  if (mimeType === 'image/png') return '.png';
  if (mimeType === 'image/jpeg') return '.jpg';
  return '.webp';
}

export function sanitizeAssetFilename(originalPath: string, mimeType: SupportedAssetMime): string {
  const basename = path.basename(originalPath).normalize('NFKC');
  const parsed = path.parse(basename);
  const stem = parsed.name
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-_.]+|[-_.]+$/g, '');
  if (!stem) throw new Error('Filename is empty after sanitization');

  const extension = extensionForMime(mimeType);
  const maxStemLength = 128 - extension.length;
  return `${stem.slice(0, maxStemLength)}${extension}`;
}

function extensionMatchesMime(filePath: string, mimeType: SupportedAssetMime): boolean {
  const extension = path.extname(filePath).toLowerCase();
  if (mimeType === 'image/jpeg') return extension === '.jpg' || extension === '.jpeg';
  return extension === extensionForMime(mimeType);
}

export class UploadAssetTools {
  private foundryClient: FoundryClient;
  private logger: Logger;
  private allowedRoots: string[];

  constructor({ foundryClient, logger, allowedRoots }: UploadAssetToolsOptions) {
    this.foundryClient = foundryClient;
    this.logger = logger.child({ component: 'UploadAssetTools' });
    this.allowedRoots = allowedRoots;
  }

  getToolDefinitions() {
    return [
      {
        name: 'upload-asset',
        description:
          'Upload a local PNG, JPEG, or WebP image into the current Foundry world. ' +
          'The local file must be inside a configured FOUNDRY_ASSET_UPLOAD_ROOTS directory. ' +
          'Returns a Foundry-accessible path; it does not assign the image to an Actor.',
        inputSchema: {
          type: 'object',
          properties: {
            localPath: {
              type: 'string',
              description: 'Absolute or relative path to a local image file.',
            },
            destination: {
              type: 'string',
              enum: ['general', 'portraits', 'tokens', 'maps'],
              default: 'general',
              description: 'Constrained folder beneath the current world dnd-os-assets folder.',
            },
          },
          required: ['localPath'],
        },
      },
    ];
  }

  async uploadAsset(input: unknown): Promise<any> {
    const { localPath, destination } = z
      .object({
        localPath: z.string().min(1),
        destination: z.enum(['general', 'portraits', 'tokens', 'maps']).default('general'),
      })
      .parse(input);

    if (this.allowedRoots.length === 0) {
      throw new Error(
        'Asset uploads are disabled until FOUNDRY_ASSET_UPLOAD_ROOTS contains at least one directory'
      );
    }

    const requestedPath = path.resolve(localPath);
    let resolvedPath: string;
    try {
      resolvedPath = await fs.realpath(requestedPath);
    } catch {
      throw new Error(`Asset file does not exist: ${requestedPath}`);
    }

    const resolvedRoots = await Promise.all(
      this.allowedRoots.map(async root => {
        try {
          return await fs.realpath(path.resolve(root));
        } catch {
          throw new Error(`Configured asset upload root does not exist: ${path.resolve(root)}`);
        }
      })
    );
    if (!resolvedRoots.some(root => isWithinRoot(resolvedPath, root))) {
      throw new Error('Asset file is outside all configured upload roots');
    }

    const stat = await fs.stat(resolvedPath);
    if (!stat.isFile()) throw new Error('Asset path must reference a regular file');
    if (stat.size > MAX_ASSET_BYTES) {
      throw new Error(`Asset exceeds the 5 MiB limit (${stat.size} bytes)`);
    }

    const bytes = await fs.readFile(resolvedPath);
    const mimeType = detectImageMime(bytes);
    if (!mimeType)
      throw new Error('Unsupported image content; only PNG, JPEG, and WebP are allowed');
    if (!extensionMatchesMime(resolvedPath, mimeType)) {
      throw new Error('File extension does not match detected image content');
    }

    const filename = sanitizeAssetFilename(resolvedPath, mimeType);
    this.logger.info('Uploading asset to Foundry', {
      filename,
      mimeType,
      size: bytes.length,
      destination,
    });

    return await this.foundryClient.query('foundry-mcp-bridge.upload-asset', {
      filename,
      mimeType,
      imageData: bytes.toString('base64'),
      destination,
    });
  }
}
