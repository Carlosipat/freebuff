import { describe, it, expect, vi, beforeEach } from 'vitest';

const { kv } = vi.hoisted(() => ({
  kv: {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
    list: vi.fn(),
  },
}));

const { fsWriteUserFile, kvGet, kvSet } = vi.hoisted(() => ({
  fsWriteUserFile: vi.fn(),
  kvGet: vi.fn(),
  kvSet: vi.fn(),
}));

vi.mock('../storageService', () => ({
  kvGet,
  kvSet,
  kvDel: vi.fn(),
  fsWriteUserFile,
  fsReadTextUserFile: vi.fn(),
  fsExists: vi.fn(),
  userFsPath: vi.fn((uid: string, p: string) => `${uid}/${p}`),
}));

vi.mock('../authService', () => ({
  getUid: () => 'test-uid',
  isSignedIn: () => true,
}));

import { updateArtifactContent } from '../artifactService';

describe('updateArtifactContent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('writes the new content to storage and updates metadata', async () => {
    const existingMeta = {
      id: 'art-1',
      filename: 'main.js',
      language: 'js',
      code: 'old',
      createdAt: 1,
      updatedAt: 1,
    };
    kvGet.mockImplementation(async (key: string) => {
      if (key.includes('art-1')) return existingMeta;
      if (key.includes('index')) return [{ id: 'art-1', filename: 'main.js', updatedAt: 1 }];
      return undefined;
    });
    kvSet.mockResolvedValue(undefined);
    fsWriteUserFile.mockResolvedValue(undefined);

    await updateArtifactContent('test-uid', 'art-1', 'main.js', 'new content');

    expect(fsWriteUserFile).toHaveBeenCalledWith('test-uid', 'artifacts/art-1/main.js', 'new content');
    expect(kvSet).toHaveBeenCalled();
    const metaCall = kvSet.mock.calls.find((c: any[]) => String(c[0]).includes('art-1') && !String(c[0]).includes('index'));
    expect(metaCall).toBeTruthy();
    expect(metaCall![1].code).toBe('new content');
  });
});
