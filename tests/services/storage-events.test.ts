import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SETU, createRecordingPublisher } from '@setu/shared';
import { buildApp } from '../../services/storage/src/app.js';
import { createMemoryStore } from '../../services/storage/src/store.js';
import {
  closePools,
  createPurpose,
  dropProject,
  provisionProject,
  testPool,
  type TestProject,
} from '../helpers/fixtures.js';
import { signedHeaders, TEST_SECRET } from '../helpers/http.js';

/** Storage announces writes and deletes: project id and storage key, nothing else. */

let app: FastifyInstance;
let project: TestProject;
const events = createRecordingPublisher();

beforeAll(async () => {
  project = await provisionProject('storage-events');
  await createPurpose(project.projectId, 'ops');
  app = await buildApp({
    pools: { control: testPool('control') },
    store: createMemoryStore(),
    events,
    signingSecret: TEST_SECRET,
  });
  await app.ready();
});

afterAll(async () => {
  await app.close();
  await dropProject(project);
  await closePools();
});

describe('setu.storage.object', () => {
  it('publishes put then delete with only project id and storage key', async () => {
    const headers = signedHeaders({
      tenantId: project.tenantId,
      projectId: project.projectId,
      purpose: 'ops',
    });

    const created = await app.inject({
      method: 'POST',
      url: '/v1/storage/objects',
      headers,
      payload: {
        bucket: 'private-bucket-name',
        key: 'private/object-name.txt',
        content: Buffer.from('hello').toString('base64'),
      },
    });
    expect(created.statusCode).toBe(201);

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/v1/storage/objects/${created.json().id}`,
      headers,
    });
    expect(deleted.statusCode).toBe(204);

    expect(events.events.map((e) => e.subject)).toEqual([
      SETU.EVENTS.STORAGE_OBJECT,
      SETU.EVENTS.STORAGE_OBJECT,
    ]);
    const [put, del] = events.events.map((e) => e.payload as Record<string, string>);
    expect(Object.keys(put).sort()).toEqual(['action', 'projectId', 'storageKey']);
    expect(put).toMatchObject({ action: 'put', projectId: project.projectId });
    expect(del).toEqual({ ...put, action: 'delete' });
    expect(JSON.stringify(events.events)).not.toContain('private');
  });
});
