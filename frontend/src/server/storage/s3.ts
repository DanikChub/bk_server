import "server-only";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
  CreateBucketCommand,
} from "@aws-sdk/client-s3";
import { Readable } from "node:stream";
import { assert } from "../errors";

export type Container =
  "attachments" | "stories" | "public" | "employee-avatar";
let client: S3Client | undefined;
function s3() {
  assert(
    process.env.S3_ENDPOINT &&
      process.env.S3_ACCESS_KEY_ID &&
      process.env.S3_SECRET_ACCESS_KEY,
    503,
    "S3 не настроен",
  );
  return (client ??= new S3Client({
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION ?? "ru-central1",
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
    },
  }));
}
export function objectKey(
  tenantId: string | null,
  fileId: string,
  container?: Container,
) {
  return container === "employee-avatar"
    ? fileId
    : tenantId
      ? `tenants/${tenantId}/${fileId}`
      : `host/${fileId}`;
}
function bucket(container: Container) {
  const name =
    process.env[
      {
        attachments: "S3_ATTACHMENTS_BUCKET",
        stories: "S3_STORIES_BUCKET",
        public: "S3_PUBLIC_BUCKET",
        "employee-avatar": "S3_EMPLOYEE_AVATAR_BUCKET",
      }[container]
    ] || (container === "public" ? "kv-public" : undefined);
  assert(name, 503, "Контейнер S3 не настроен");
  return normalizeBucketName(name);
}
export function normalizeBucketName(value: string) {
  let name = value
    .toLowerCase()
    .slice(0, 63)
    .replace(/[^a-z0-9.-]/g, "");
  name = name
    .replace(/\.{2,}/g, ".")
    .replace(/-\./g, "")
    .replace(/\.-/g, "")
    .replace(/^-|-$/g, "")
    .replace(/^\.|\.$/g, "");
  if (/^(?:(?:^|\.)(?:2(?:5[0-5]|[0-4]\d)|1?\d?\d)){4}$/.test(name)) name = "";
  return name.padEnd(3, "0");
}
async function ensureBucket(name: string) {
  try {
    await s3().send(new HeadBucketCommand({ Bucket: name }));
  } catch (error) {
    const e = error as {
      $metadata?: { httpStatusCode?: number };
      name?: string;
    };
    if (
      e.$metadata?.httpStatusCode !== 404 &&
      e.name !== "NotFound" &&
      e.name !== "NoSuchBucket"
    )
      throw error;
    if (process.env.S3_CREATE_CONTAINER_IF_NOT_EXISTS === "false") throw error;
    await s3().send(new CreateBucketCommand({ Bucket: name }));
  }
}
export async function putObject(
  container: Container,
  tenantId: string | null,
  id: string,
  body: Buffer,
  contentType: string,
) {
  const name = bucket(container);
  if (process.env.S3_CREATE_CONTAINER_IF_NOT_EXISTS !== "false")
    await ensureBucket(name);
  await s3().send(
    new PutObjectCommand({
      Bucket: name,
      Key: objectKey(tenantId, id, container),
      Body: body,
      ContentType: contentType,
    }),
  );
}
export async function getObject(
  container: Container,
  tenantId: string | null,
  id: string,
) {
  const object = await s3().send(
    new GetObjectCommand({
      Bucket: bucket(container),
      Key: objectKey(tenantId, id, container),
    }),
  );
  assert(object.Body, 404, "Файл не найден");
  return object.Body as Readable;
}
export async function deleteObject(
  container: Container,
  tenantId: string | null,
  id: string,
) {
  await s3().send(
    new DeleteObjectCommand({
      Bucket: bucket(container),
      Key: objectKey(tenantId, id, container),
    }),
  );
}
