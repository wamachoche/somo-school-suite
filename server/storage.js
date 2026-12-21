// Object storage through an S3-compatible API.
//
// Supports Cloudflare R2 (preferred) and Oracle Cloud Object Storage.
// R2 is S3-compatible; its endpoint is https://<account_id>.r2.cloudflarestorage.com.
// Oracle's endpoint is https://<namespace>.compat.objectstorage.<region>.oraclecloud.com.
//
// R2 env vars (Cloudflare):
//   R2_ACCOUNT_ID          Cloudflare account id (falls back to CF_ACCOUNT_ID)
//   R2_BUCKET              bucket name
//   R2_ACCESS_KEY_ID       R2 API token access key (secret)
//   R2_SECRET_ACCESS_KEY   R2 API token secret key (secret)
//   R2_ENDPOINT            optional override for the endpoint
//
// Oracle env vars:
//   OCI_S3_ENDPOINT        e.g. https://<namespace>.compat.objectstorage.<region>.oraclecloud.com
//   OCI_S3_REGION          e.g. af-johannesburg-1
//   OCI_S3_BUCKET          bucket name
//   OCI_S3_ACCESS_KEY_ID   the access key
//   OCI_S3_SECRET_ACCESS_KEY  the secret key
import { S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { PutObjectCommand, GetObjectCommand, DeleteObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';

function r2Config() {
  const accountId = process.env.R2_ACCOUNT_ID || process.env.CF_ACCOUNT_ID || '';
  const bucket = process.env.R2_BUCKET || '';
  const accessKeyId = process.env.R2_ACCESS_KEY_ID || '';
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY || '';
  const endpoint = process.env.R2_ENDPOINT || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '');
  return { provider: 'r2', endpoint, region: 'auto', bucket, accessKeyId, secretAccessKey };
}

function oracleConfig() {
  return {
    provider: 'oracle',
    endpoint: process.env.OCI_S3_ENDPOINT || '',
    region: process.env.OCI_S3_REGION || 'us-ashburn-1',
    bucket: process.env.OCI_S3_BUCKET || '',
    accessKeyId: process.env.OCI_S3_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.OCI_S3_SECRET_ACCESS_KEY || '',
  };
}

function config() {
  const r2 = r2Config();
  if (r2.bucket && r2.accessKeyId && r2.secretAccessKey && r2.endpoint) return r2;
  return oracleConfig();
}

export function isStorageConfigured() {
  const c = config();
  return Boolean(c.endpoint && c.bucket && c.accessKeyId && c.secretAccessKey);
}

function client() {
  const c = config();
  return new S3Client({
    region: c.region,
    endpoint: c.endpoint,
    credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
    forcePathStyle: true,
  });
}

export function getBucket() {
  return config().bucket;
}

export function getProvider() {
  return config().provider;
}

export async function listObjects(prefix = '') {
  const c = config();
  if (!isStorageConfigured()) throw new Error('Storage is not configured. Set R2_* or OCI_S3_* variables.');
  const out = await client().send(new ListObjectsV2Command({ Bucket: c.bucket, Prefix: prefix || undefined, MaxKeys: 200 }));
  return (out.Contents || []).map((o) => ({ key: o.Key, size: o.Size, lastModified: o.LastModified }));
}

export async function presignUpload(key, contentType) {
  const c = config();
  if (!isStorageConfigured()) throw new Error('Storage is not configured. Set R2_* or OCI_S3_* variables.');
  const command = new PutObjectCommand({ Bucket: c.bucket, Key: key, ContentType: contentType || 'application/octet-stream' });
  return getSignedUrl(client(), command, { expiresIn: 300 });
}

export async function presignDownload(key) {
  const c = config();
  if (!isStorageConfigured()) throw new Error('Storage is not configured. Set R2_* or OCI_S3_* variables.');
  const command = new GetObjectCommand({ Bucket: c.bucket, Key: key });
  return getSignedUrl(client(), command, { expiresIn: 300 });
}

export async function deleteObject(key) {
  const c = config();
  if (!isStorageConfigured()) throw new Error('Storage is not configured. Set R2_* or OCI_S3_* variables.');
  await client().send(new DeleteObjectCommand({ Bucket: c.bucket, Key: key }));
  return { ok: true };
}
