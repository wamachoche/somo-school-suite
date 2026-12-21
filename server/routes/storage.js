import { AppError, bad } from '../errors.js';
import { isStorageConfigured, getBucket, getProvider, listObjects, presignUpload, presignDownload, deleteObject } from '../storage.js';

export default async function storageRoutes(app) {
  app.get('/api/storage/status', async () => ({
    configured: isStorageConfigured(),
    provider: isStorageConfigured() ? getProvider() : null,
    bucket: isStorageConfigured() ? getBucket() : null,
  }));

  app.get('/api/storage/files', async (request) => {
    if (!isStorageConfigured()) {
      throw new AppError(503, 'storage_not_configured', 'Storage is not configured. Set R2_* or OCI_S3_* variables.');
    }
    const prefix = String(request.query?.prefix || '');
    const files = await listObjects(prefix);
    return { files };
  });

  app.post('/api/storage/presign-upload', async (request) => {
    const body = request.body || {};
    const key = String(body.key || '').trim();
    if (!key) bad('Enter a file name.');
    if (!isStorageConfigured()) {
      throw new AppError(503, 'storage_not_configured', 'Storage is not configured. Set R2_* or OCI_S3_* variables.');
    }
    const url = await presignUpload(key, body.contentType);
    return { url, key, bucket: getBucket() };
  });

  app.get('/api/storage/presign-download', async (request) => {
    const key = String(request.query?.key || '').trim();
    if (!key) bad('Enter a file name.');
    if (!isStorageConfigured()) {
      throw new AppError(503, 'storage_not_configured', 'Storage is not configured. Set R2_* or OCI_S3_* variables.');
    }
    const url = await presignDownload(key);
    return { url, key };
  });

  app.delete('/api/storage/files', async (request) => {
    const body = request.body || {};
    const key = String(body.key || request.query?.key || '').trim();
    if (!key) bad('Enter a file name.');
    if (!isStorageConfigured()) {
      throw new AppError(503, 'storage_not_configured', 'Storage is not configured. Set R2_* or OCI_S3_* variables.');
    }
    return await deleteObject(key);
  });
}