/**
 * Helpers for creating Scenes from images that already exist in the world's files.
 */

const SCENE_IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp'];
const FORGE_ASSET_HOST = 'assets.forge-vtt.com';

/**
 * Validate a scene background path and return it in the form Foundry should store.
 * Accepts a world-relative data path (`worlds/<worldId>/...`) or, on The Forge, an
 * `https://assets.forge-vtt.com/...` URL whose path is inside the same world folder.
 * Anything else (other worlds, other hosts, traversal, unsupported types) is refused.
 */
export function resolveSceneImagePath(input: unknown, worldId: string): string {
  if (typeof input !== 'string' || !input.trim()) throw new Error('imagePath is required');
  if (!worldId) throw new Error('No active world');
  const raw = input.trim();
  if (raw.includes('\\')) throw new Error('imagePath must use forward slashes');

  const isUrl = /^[a-z][a-z0-9+.-]*:/i.test(raw);
  let pathPart: string;
  let result: string;
  if (isUrl) {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      throw new Error('imagePath is not a valid URL');
    }
    if (url.protocol !== 'https:' || url.hostname !== FORGE_ASSET_HOST) {
      throw new Error(`imagePath URLs must be on ${FORGE_ASSET_HOST}`);
    }
    pathPart = url.pathname;
    result = raw;
  } else {
    pathPart = raw.split(/[?#]/, 1)[0] ?? '';
    result = raw.replace(/^\/+/, '');
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(pathPart);
  } catch {
    throw new Error('imagePath is not validly encoded');
  }
  const segments = decoded.split('/').filter(Boolean);
  if (segments.some(segment => segment === '..' || segment === '.')) {
    throw new Error('imagePath must not contain relative segments');
  }

  const worldIndex = segments.findIndex(
    (segment, index) => segment === 'worlds' && segments[index + 1] === worldId
  );
  if (worldIndex < 0 || (!isUrl && worldIndex !== 0) || segments.length < worldIndex + 3) {
    throw new Error(`imagePath must be inside worlds/${worldId}/`);
  }

  const lower = decoded.toLowerCase();
  if (!SCENE_IMAGE_EXTENSIONS.some(extension => lower.endsWith(extension))) {
    throw new Error('Scene images must be PNG, JPEG, or WebP');
  }
  return result;
}

/** Load an image in the browser to read its natural size. */
export function loadImageDimensions(
  src: string,
  timeoutMs = 20000
): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const timer = setTimeout(() => {
      image.src = '';
      reject(new Error('Timed out loading scene image'));
    }, timeoutMs);
    image.onload = () => {
      clearTimeout(timer);
      if (!image.naturalWidth || !image.naturalHeight) {
        reject(new Error('Scene image has no dimensions'));
        return;
      }
      resolve({ width: image.naturalWidth, height: image.naturalHeight });
    };
    image.onerror = () => {
      clearTimeout(timer);
      reject(new Error('Could not load scene image; check that the path exists'));
    };
    image.src = src;
  });
}

/**
 * Make sure a Scene shows the given background. Foundry v14 moved the background from the
 * Scene onto its first Level document; v13 and earlier keep `background.src` on the Scene,
 * where a nested background on create sometimes fails to persist, so it is verified there.
 */
export async function applySceneBackground(scene: any, src: string): Promise<void> {
  const foundryGeneration = (globalThis as any).game?.release?.generation ?? 0;
  if (foundryGeneration >= 14) {
    const existingLevel = scene.levels?.contents?.[0];
    if (existingLevel) {
      if (existingLevel.background?.src !== src) {
        await existingLevel.update({ background: { src } });
      }
    } else {
      await scene.createEmbeddedDocuments('Level', [{ name: 'Base', background: { src } }]);
    }
  } else if (scene.background?.src !== src) {
    await scene.update({ background: { src } });
  }
}
