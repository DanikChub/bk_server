import {
  DeleteObjectCommand,
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Readable } from 'node:stream';

export type StorageContainer = 'attachments' | 'employee-avatar' | 'public' | 'stories';

let client: S3Client | undefined;

function getClient() {
  const endpoint = process.env.S3_ENDPOINT;
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
  if (!endpoint || !accessKeyId || !secretAccessKey) {
    throw new ServiceUnavailableException('S3 не настроен.');
  }

  return (client ??= new S3Client({
    endpoint,
    region: process.env.S3_REGION ?? 'ru-central1',
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
    credentials: { accessKeyId, secretAccessKey },
  }));
}

function getBucket(container: StorageContainer) {
  const bucket =
    process.env[
      {
        attachments: 'S3_ATTACHMENTS_BUCKET',
        'employee-avatar': 'S3_EMPLOYEE_AVATAR_BUCKET',
        public: 'S3_PUBLIC_BUCKET',
        stories: 'S3_STORIES_BUCKET',
      }[container]
    ] || (container === 'public' ? 'kv-public' : undefined);
  if (!bucket) throw new ServiceUnavailableException('Контейнер S3 не настроен.');
  return normalizeBucketName(bucket);
}

export function normalizeBucketName(value: string) {
  let name = value
    .toLowerCase()
    .slice(0, 63)
    .replace(/[^a-z0-9.-]/g, '');
  name = name
    .replace(/\.{2,}/g, '.')
    .replace(/-\./g, '')
    .replace(/\.-/g, '')
    .replace(/^-|-$/g, '')
    .replace(/^\.|\.$/g, '');
  if (/^(?:(?:^|\.)(?:2(?:5[0-5]|[0-4]\d)|1?\d?\d)){4}$/.test(name)) name = '';
  return name.padEnd(3, '0');
}

async function ensureBucket(bucket: string) {
  try {
    await getClient().send(new HeadBucketCommand({ Bucket: bucket }));
  } catch (error) {
    const status =
      typeof error === 'object' && error && '$metadata' in error
        ? (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode
        : undefined;
    const name =
      typeof error === 'object' && error && 'name' in error
        ? String((error as { name?: unknown }).name)
        : '';
    if (status !== 404 && name !== 'NotFound' && name !== 'NoSuchBucket') throw error;
    if (process.env.S3_CREATE_CONTAINER_IF_NOT_EXISTS === 'false') throw error;
    await getClient().send(new CreateBucketCommand({ Bucket: bucket }));
  }
}

export function getObjectKey(
  container: StorageContainer,
  tenantId: string | null,
  fileId: string,
) {
  if (container === 'employee-avatar') return fileId;
  return tenantId ? `tenants/${tenantId}/${fileId}` : `host/${fileId}`;
}

export async function putObject(
  container: StorageContainer,
  tenantId: string | null,
  fileId: string,
  body: Buffer,
  contentType: string,
) {
  const bucket = getBucket(container);
  if (process.env.S3_CREATE_CONTAINER_IF_NOT_EXISTS !== 'false')
    await ensureBucket(bucket);
  await getClient().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: getObjectKey(container, tenantId, fileId),
      Body: body,
      ContentType: contentType,
    }),
  );
}

export async function headObject(
  container: StorageContainer,
  tenantId: string | null,
  fileId: string,
) {
  try {
    const result = await getClient().send(
      new HeadObjectCommand({
        Bucket: getBucket(container),
        Key: getObjectKey(container, tenantId, fileId),
      }),
    );
    return { exists: true as const, size: result.ContentLength ?? null };
  } catch (error) {
    const code =
      typeof error === 'object' && error && '$metadata' in error
        ? (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode
        : undefined;
    const name =
      typeof error === 'object' && error && 'name' in error
        ? String((error as { name?: unknown }).name)
        : '';
    if (code === 404 || name === 'NotFound' || name === 'NoSuchKey')
      return { exists: false as const, size: null };
    throw error;
  }
}

export async function getObject(
  container: StorageContainer,
  tenantId: string | null,
  fileId: string,
) {
  const result = await getClient().send(
    new GetObjectCommand({
      Bucket: getBucket(container),
      Key: getObjectKey(container, tenantId, fileId),
    }),
  );
  if (!result.Body) throw new NotFoundException('Файл не найден в хранилище.');
  return result.Body as Readable;
}

export async function deleteObject(
  container: StorageContainer,
  tenantId: string | null,
  fileId: string,
) {
  await getClient().send(
    new DeleteObjectCommand({
      Bucket: getBucket(container),
      Key: getObjectKey(container, tenantId, fileId),
    }),
  );
}
