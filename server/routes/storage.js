// File storage. Every key lives under schools/<school id>/<area>/, so one school
// can never list, read, overwrite or delete another school's files. The area
// and the role decide what a person may do:
//   documents  records about learners and staff, read and write by admin roles
//   resources  learning material, read by everyone, written by teaching staff
import { AppError, bad } from '../errors.js';
import { audit } from '../audit.js';
import {
  getProvider,
  isStorageConfigured,
  listObjects,
  presignDownload,
  presignUpload,
  deleteObject,
} from '../storage.js';
import { STORAGE_AREAS, safeContentType, safeStorageKey, storageAccess, storagePrefix } from '../safety.js';

function requireStorage() {
  if (!isStorageConfigured()) {
    throw new AppError(503, 'storage_not_configured', 'Storage is not configured. Set R2_* or OCI_S3_* variables.');
  }
}

function allow(user, area, action) {
  if (!storageAccess(user.role, area)[action]) {
    throw new AppError(403, 'area_denied', 'Your role cannot do that with these files.');
  }
}

export default async function storageRoutes(app) {
  const db = app.db;
  const upload = { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } };

  app.get('/api/storage/status', async () => ({
    configured: isStorageConfigured(),
    provider: isStorageConfigured() ? getProvider() : null,
  }));

  app.get('/api/storage/files', async (request) => {
    requireStorage();
    const area = String(request.query?.area || 'resources');
    if (!STORAGE_AREAS.includes(area)) bad('Choose documents or resources.');
    allow(request.user, area, 'read');
    const prefix = storagePrefix(request.user.schoolId, area);
    const files = await listObjects(prefix);
    return { area, files: files.map((f) => ({ ...f, name: f.key.slice(prefix.length) })) };
  });

  app.post('/api/storage/presign-upload', upload, async (request) => {
    requireStorage();
    const body = request.body || {};
    const { key, area } = safeStorageKey(request.user.schoolId, body.key);
    allow(request.user, area, 'write');
    const contentType = safeContentType(body.contentType);
    const url = await presignUpload(key, contentType);
    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'file.upload',
      table: 'storage',
      rowId: key,
      after: { contentType },
      ip: request.ip,
    });
    return { url, key, contentType };
  });

  app.get('/api/storage/presign-download', async (request) => {
    requireStorage();
    const { key, area } = safeStorageKey(request.user.schoolId, request.query?.key);
    allow(request.user, area, 'read');
    const url = await presignDownload(key);
    return { url, key };
  });

  app.delete('/api/storage/files', async (request) => {
    requireStorage();
    const { key, area } = safeStorageKey(request.user.schoolId, request.body?.key || request.query?.key);
    allow(request.user, area, 'write');
    const result = await deleteObject(key);
    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'file.delete',
      table: 'storage',
      rowId: key,
      ip: request.ip,
    });
    return result;
  });
}
