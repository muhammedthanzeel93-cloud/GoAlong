export interface UploadResult {
  storageKey: string;
  url: string;
  fileSizeBytes: number;
  mimeType: string;
}

export interface IStorageProvider {
  uploadFile(
    buffer: Buffer,
    key: string,
    mimeType: string
  ): Promise<UploadResult>;

  deleteFile(storageKey: string): Promise<boolean>;

  getPublicUrl(storageKey: string): string;
}
