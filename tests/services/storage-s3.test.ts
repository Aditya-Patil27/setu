import { randomUUID } from 'node:crypto';
import {
  DeleteBucketCommand,
  DeleteObjectsCommand,
  ListObjectsV2Command,
  S3Client,
} from '@aws-sdk/client-s3';
import { afterAll, describe, expect, it } from 'vitest';
import { createS3Store, newStorageKey } from '../../services/storage/src/store.js';
import { loadEnv } from '../helpers/env.js';

/**
 * The S3 store against a real S3-compatible service (SeaweedFS in
 * docker-compose). Skipped, loudly, when none is reachable:
 *
 *   docker compose up -d s3
 *
 * S3_ENDPOINT defaults to the compose port mapping on localhost.
 */

loadEnv();

const endpoint = process.env.S3_ENDPOINT || `http://localhost:${process.env.S3_PORT ?? '8333'}`;

async function reachable(url: string): Promise<boolean> {
  try {
    await fetch(url, { signal: AbortSignal.timeout(2_000) });
    return true;
  } catch {
    return false;
  }
}

const up = await reachable(endpoint);
if (!up) {
  console.warn(`[storage-s3] skipped: no S3 service at ${endpoint} (docker compose up -d s3)`);
}

describe.skipIf(!up)('S3 object store (SeaweedFS)', () => {
  // A bucket per run, so the test also proves create-if-missing.
  const bucket = `setu-test-${randomUUID().slice(0, 8)}`;
  const store = createS3Store({
    endpoint,
    bucket,
    accessKeyId: process.env.S3_ACCESS_KEY,
    secretAccessKey: process.env.S3_SECRET_KEY,
  });

  afterAll(async () => {
    const client = new S3Client({
      region: 'us-east-1',
      endpoint,
      forcePathStyle: true,
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY ?? 'setu',
        secretAccessKey: process.env.S3_SECRET_KEY ?? 'setu-dev-secret',
      },
    });
    try {
      let token: string | undefined;
      do {
        const page = await client.send(
          new ListObjectsV2Command({ Bucket: bucket, ContinuationToken: token }),
        );
        const keys = (page.Contents ?? []).map((o) => ({ Key: o.Key! }));
        if (keys.length) {
          await client.send(
            new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: keys } }),
          );
        }
        token = page.NextContinuationToken;
      } while (token);
      await client.send(new DeleteBucketCommand({ Bucket: bucket }));
    } finally {
      client.destroy();
    }
  });

  it('creates the bucket on first use and round-trips bytes', async () => {
    const key = newStorageKey(randomUUID());
    const body = Buffer.from([0, 1, 2, 250, 251, 252, 255]);

    await store.put(key, body);
    const back = await store.get(key);

    expect(back).toBeDefined();
    expect(back!.equals(body)).toBe(true);
  });

  it('overwrites an existing key', async () => {
    const key = newStorageKey(randomUUID());
    await store.put(key, Buffer.from('first'));
    await store.put(key, Buffer.from('second'));
    expect((await store.get(key))!.toString()).toBe('second');
  });

  it('returns undefined for a key that was never written', async () => {
    expect(await store.get(newStorageKey(randomUUID()))).toBeUndefined();
  });

  it('deletes, and deleting twice is not an error', async () => {
    const key = newStorageKey(randomUUID());
    await store.put(key, Buffer.from('gone soon'));
    await store.delete(key);
    expect(await store.get(key)).toBeUndefined();
    await expect(store.delete(key)).resolves.toBeUndefined();
  });

  it('holds large objects', async () => {
    const key = newStorageKey(randomUUID());
    const body = Buffer.alloc(5 * 1024 * 1024, 7);
    await store.put(key, body);
    expect((await store.get(key))!.equals(body)).toBe(true);
  });

  it.each(['', '/abs', 'a/../b', '../escape', 'a//b', 'a\\b', 'a/./b', 'nul\0byte'])(
    'refuses the key %j',
    async (key) => {
      await expect(store.put(key, Buffer.from('x'))).rejects.toThrow('invalid storage key');
      await expect(store.get(key)).rejects.toThrow('invalid storage key');
      await expect(store.delete(key)).rejects.toThrow('invalid storage key');
    },
  );
});
