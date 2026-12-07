import {
  DeleteObjectsCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { ApiError } from '../../lib/errors.js';

export interface PhotoStorage {
  putObject(objectKey: string, body: Buffer, contentType: string): Promise<void>;
  getObject(
    objectKey: string,
  ): Promise<{ body: Buffer; contentType?: string } | null>;
  deleteObjects(objectKeys: string[]): Promise<void>;
}

type S3Config = {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
};

let testOverride: PhotoStorage | null = null;
let cachedClientKey: string | null = null;
let cachedStorage: PhotoStorage | null = null;

function readS3Config(): S3Config | null {
  const endpoint = process.env.S3_ENDPOINT?.trim() ?? '';
  const bucket = process.env.S3_BUCKET?.trim() ?? '';
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim() ?? '';
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim() ?? '';
  const region = process.env.S3_REGION?.trim() || 'us-east-1';

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    return null;
  }
  return { endpoint, region, bucket, accessKeyId, secretAccessKey };
}

export function isS3Configured(): boolean {
  return testOverride !== null || readS3Config() !== null;
}

export function photoObjectKey(userId: string, photoId: string): string {
  return `users/${userId}/meals/${photoId}`;
}

export function setPhotoStorageForTest(storage: PhotoStorage | null): void {
  testOverride = storage;
}

function isNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as {
    name?: unknown;
    Code?: unknown;
    $metadata?: { httpStatusCode?: number };
  };
  return (
    record.name === 'NoSuchKey' ||
    record.Code === 'NoSuchKey' ||
    record.$metadata?.httpStatusCode === 404
  );
}

function createS3Storage(config: S3Config): PhotoStorage {
  const client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  return {
    async putObject(objectKey, body, contentType) {
      await client.send(
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: objectKey,
          Body: body,
          ContentType: contentType,
        }),
      );
    },

    async getObject(objectKey) {
      try {
        const res = await client.send(
          new GetObjectCommand({
            Bucket: config.bucket,
            Key: objectKey,
          }),
        );
        if (!res.Body) return null;
        const bytes = await res.Body.transformToByteArray();
        return {
          body: Buffer.from(bytes),
          contentType: res.ContentType,
        };
      } catch (err) {
        if (isNotFoundError(err)) return null;
        throw err;
      }
    },

    async deleteObjects(objectKeys) {
      if (objectKeys.length === 0) return;
      const chunkSize = 1000;
      for (let i = 0; i < objectKeys.length; i += chunkSize) {
        const chunk = objectKeys.slice(i, i + chunkSize);
        await client.send(
          new DeleteObjectsCommand({
            Bucket: config.bucket,
            Delete: {
              Objects: chunk.map((Key) => ({ Key })),
              Quiet: true,
            },
          }),
        );
      }
    },
  };
}

export function getPhotoStorage(): PhotoStorage {
  if (testOverride) return testOverride;
  const config = readS3Config();
  if (!config) {
    throw new ApiError(
      503,
      'PHOTO_STORAGE_UNAVAILABLE',
      'S3 photo storage is not configured.',
    );
  }
  const key = JSON.stringify(config);
  if (cachedStorage && cachedClientKey === key) {
    return cachedStorage;
  }
  cachedClientKey = key;
  cachedStorage = createS3Storage(config);
  return cachedStorage;
}
