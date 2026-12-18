import os from 'os';
import path from 'path';
import { promises as fs } from 'fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_ASSET_BYTES, UploadAssetTools } from './upload-asset.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xdb]);
const WEBP = Buffer.from([0x52, 0x49, 0x46, 0x46, 0x04, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);

describe('upload-asset', () => {
  let testRoot: string;
  let allowedRoot: string;
  let outsideRoot: string;

  beforeEach(async () => {
    testRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-upload-asset-'));
    allowedRoot = path.join(testRoot, 'allowed');
    outsideRoot = path.join(testRoot, 'outside');
    await fs.mkdir(allowedRoot);
    await fs.mkdir(outsideRoot);
  });

  afterEach(async () => {
    await fs.rm(testRoot, { recursive: true, force: true });
  });

  function makeTools(roots = [allowedRoot], queryResult: unknown = { success: true }) {
    const query = vi.fn(async () => queryResult);
    const logger: any = { info: vi.fn(), error: vi.fn(), warn: vi.fn(), child: () => logger };
    const tools = new UploadAssetTools({
      foundryClient: { query } as any,
      logger,
      allowedRoots: roots,
    });
    return { tools, query };
  }

  async function writeAllowed(filename: string, bytes: Buffer): Promise<string> {
    const filePath = path.join(allowedRoot, filename);
    await fs.writeFile(filePath, bytes);
    return filePath;
  }

  it.each([
    ['portrait.png', PNG, 'image/png', 'portrait.png'],
    ['portrait.jpeg', JPEG, 'image/jpeg', 'portrait.jpg'],
    ['portrait.webp', WEBP, 'image/webp', 'portrait.webp'],
  ])('uploads supported image %s with detected MIME', async (sourceName, bytes, mime, filename) => {
    const filePath = await writeAllowed(sourceName, bytes);
    const { tools, query } = makeTools([allowedRoot], {
      success: true,
      path: `worlds/test/dnd-os-assets/${filename}`,
    });

    const result = await tools.uploadAsset({ localPath: filePath });

    expect(result.path).toBe(`worlds/test/dnd-os-assets/${filename}`);
    expect(query).toHaveBeenCalledWith('foundry-mcp-bridge.upload-asset', {
      filename,
      mimeType: mime,
      imageData: bytes.toString('base64'),
      destination: 'general',
    });
  });

  it.each(['general', 'portraits', 'tokens'] as const)(
    'forwards the constrained %s destination',
    async destination => {
      const filePath = await writeAllowed('asset.png', PNG);
      const { tools, query } = makeTools();

      await tools.uploadAsset({ localPath: filePath, destination });

      expect(query.mock.calls[0][1].destination).toBe(destination);
    }
  );

  it('sanitizes the basename without forwarding the local path', async () => {
    const filePath = await writeAllowed('Blackwake Enforcer (Final).WEBP', WEBP);
    const { tools, query } = makeTools();

    await tools.uploadAsset({ localPath: filePath });

    expect(query.mock.calls[0][1].filename).toBe('blackwake-enforcer-final.webp');
    expect(JSON.stringify(query.mock.calls[0][1])).not.toContain(allowedRoot);
  });

  it('requires at least one configured source root', async () => {
    const filePath = await writeAllowed('asset.png', PNG);
    const { tools, query } = makeTools([]);

    await expect(tools.uploadAsset({ localPath: filePath })).rejects.toThrow(
      'FOUNDRY_ASSET_UPLOAD_ROOTS'
    );
    expect(query).not.toHaveBeenCalled();
  });

  it('rejects missing files', async () => {
    const { tools, query } = makeTools();

    await expect(
      tools.uploadAsset({ localPath: path.join(allowedRoot, 'missing.png') })
    ).rejects.toThrow('does not exist');
    expect(query).not.toHaveBeenCalled();
  });

  it('rejects directories', async () => {
    const { tools, query } = makeTools();

    await expect(tools.uploadAsset({ localPath: allowedRoot })).rejects.toThrow('regular file');
    expect(query).not.toHaveBeenCalled();
  });

  it('rejects files outside configured roots', async () => {
    const outsideFile = path.join(outsideRoot, 'private.png');
    await fs.writeFile(outsideFile, PNG);
    const { tools, query } = makeTools();

    await expect(tools.uploadAsset({ localPath: outsideFile })).rejects.toThrow(
      'outside all configured upload roots'
    );
    expect(query).not.toHaveBeenCalled();
  });

  it('rejects a junction or symlink that escapes a configured root', async () => {
    const outsideFile = path.join(outsideRoot, 'private.png');
    await fs.writeFile(outsideFile, PNG);
    const linkedDirectory = path.join(allowedRoot, 'linked-outside');
    await fs.symlink(
      outsideRoot,
      linkedDirectory,
      process.platform === 'win32' ? 'junction' : 'dir'
    );
    const { tools, query } = makeTools();

    await expect(
      tools.uploadAsset({ localPath: path.join(linkedDirectory, 'private.png') })
    ).rejects.toThrow('outside all configured upload roots');
    expect(query).not.toHaveBeenCalled();
  });

  it('rejects files larger than 5 MiB', async () => {
    const filePath = path.join(allowedRoot, 'large.png');
    const handle = await fs.open(filePath, 'w');
    await handle.truncate(MAX_ASSET_BYTES + 1);
    await handle.close();
    const { tools, query } = makeTools();

    await expect(tools.uploadAsset({ localPath: filePath })).rejects.toThrow('5 MiB');
    expect(query).not.toHaveBeenCalled();
  });

  it('rejects unsupported image content', async () => {
    const filePath = await writeAllowed('asset.gif', Buffer.from('GIF89a'));
    const { tools, query } = makeTools();

    await expect(tools.uploadAsset({ localPath: filePath })).rejects.toThrow(
      'only PNG, JPEG, and WebP'
    );
    expect(query).not.toHaveBeenCalled();
  });

  it('rejects a mismatched extension and image signature', async () => {
    const filePath = await writeAllowed('asset.jpg', PNG);
    const { tools, query } = makeTools();

    await expect(tools.uploadAsset({ localPath: filePath })).rejects.toThrow(
      'extension does not match'
    );
    expect(query).not.toHaveBeenCalled();
  });

  it('rejects a filename whose stem is empty after sanitization', async () => {
    const filePath = await writeAllowed('---.png', PNG);
    const { tools, query } = makeTools();

    await expect(tools.uploadAsset({ localPath: filePath })).rejects.toThrow(
      'empty after sanitization'
    );
    expect(query).not.toHaveBeenCalled();
  });

  it('rejects destinations outside the constrained enum', async () => {
    const filePath = await writeAllowed('asset.png', PNG);
    const { tools, query } = makeTools();

    await expect(
      tools.uploadAsset({ localPath: filePath, destination: '../escape' })
    ).rejects.toThrow();
    expect(query).not.toHaveBeenCalled();
  });

  it('returns Foundry collision and bridge errors unchanged', async () => {
    const filePath = await writeAllowed('asset.png', PNG);
    const collision = {
      success: false,
      code: 'ASSET_EXISTS',
      path: 'worlds/test/dnd-os-assets/asset.png',
    };
    const { tools } = makeTools([allowedRoot], collision);

    await expect(tools.uploadAsset({ localPath: filePath })).resolves.toEqual(collision);
  });

  it('propagates a rejected bridge query', async () => {
    const filePath = await writeAllowed('asset.png', PNG);
    const query = vi.fn(async () => {
      throw new Error('bridge unavailable');
    });
    const logger: any = { info: vi.fn(), error: vi.fn(), warn: vi.fn(), child: () => logger };
    const tools = new UploadAssetTools({
      foundryClient: { query } as any,
      logger,
      allowedRoots: [allowedRoot],
    });

    await expect(tools.uploadAsset({ localPath: filePath })).rejects.toThrow('bridge unavailable');
  });
});
