import type { IStorageProvider, UploadResult } from './storage-provider.interface.js';

export class TestStorageAdapter implements IStorageProvider {
  private storage: Map<string, { buffer: Buffer; mimeType: string }> = new Map();
  private baseUrl: string;

  constructor(baseUrl: string = 'https://cdn.keralatourism.org') {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  public async uploadFile(
    buffer: Buffer,
    key: string,
    mimeType: string
  ): Promise<UploadResult> {
    const sanitizedKey = key.replace(/^\/+/, '');
    this.storage.set(sanitizedKey, { buffer, mimeType });

    return {
      storageKey: sanitizedKey,
      url: `${this.baseUrl}/${sanitizedKey}`,
      fileSizeBytes: buffer.length,
      mimeType,
    };
  }

  public async deleteFile(storageKey: string): Promise<boolean> {
    return this.storage.delete(storageKey);
  }

  public getPublicUrl(storageKey: string): string {
    const sanitizedKey = storageKey.replace(/^\/+/, '');
    return `${this.baseUrl}/${sanitizedKey}`;
  }

  public hasFile(storageKey: string): boolean {
    return this.storage.has(storageKey);
  }

  public clear(): void {
    this.storage.clear();
  }
}

export const defaultStorageProvider = new TestStorageAdapter();
