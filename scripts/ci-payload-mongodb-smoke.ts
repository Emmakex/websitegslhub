import assert from 'node:assert/strict';
import { getPayload } from 'payload';
import config from '@payload-config';

async function main() {
const expected = 'mongodb://127.0.0.1:27017/gslhub?replicaSet=rs0';
if (process.env.CI !== 'true' || process.env.DATABASE_URL !== expected) {
  throw new Error('Security smoke may only run against its isolated loopback CI database.');
}
const payload = await getPayload({ config });
const email = 'dependency-smoke@example.invalid';
const password = 'Disposable-CI-Test-Only-44!';
try {
  // On a fresh database Mongoose builds collections and indexes asynchronously.
  // Wait for their completion before opening the first application transaction.
  const adapter = payload.db as unknown as {
    collections: Record<string, { init(): Promise<unknown> }>;
    versions: Record<string, { init(): Promise<unknown> }>;
  };
  const models = [...Object.values(adapter.collections), ...Object.values(adapter.versions ?? {})];
  assert.ok(models.length > 0);
  await Promise.all(models.map((model) => model.init()));
  console.log('GSLHUB_CI_COLLECTIONS_READY');
  const created = await payload.create({
    collection: 'users', overrideAccess: true,
    data: { email, password, name: 'Disposable security smoke', role: 'admin' },
  });
  console.log('GSLHUB_CI_USER_CREATED');
  try {
    const anonymous = await payload.find({ collection: 'users', overrideAccess: false });
    assert.equal(anonymous.totalDocs, 0);
  } catch (error) {
    if (!error || typeof error !== 'object' || !('status' in error) || error.status !== 403) throw error;
  }
  console.log('GSLHUB_CI_ANONYMOUS_DENIED');
  const result = await payload.login({ collection: 'users', data: { email, password } });
  assert.ok(result.token);
  assert.ok(result.user);
  assert.equal(result.user?.id, created.id);
  console.log('GSLHUB_CI_LOGIN_OK');
  const read = await payload.findByID({ collection: 'users', id: created.id, overrideAccess: false, user: result.user });
  assert.equal(read.email, email);
  const updated = await payload.update({ collection: 'users', id: created.id, overrideAccess: false, user: result.user, data: { name: 'Updated security smoke' } });
  assert.equal(updated.name, 'Updated security smoke');
  console.log('GSLHUB_CI_UPDATE_OK');
  await payload.delete({ collection: 'users', id: created.id, overrideAccess: true });
  const remaining = await payload.find({ collection: 'users', overrideAccess: true, where: { email: { equals: email } } });
  assert.equal(remaining.totalDocs, 0);
  console.log('GSLHUB_PAYLOAD_MONGODB_AUTH_CRUD_OK');
} finally {
  await payload.destroy();
}
}

await main();
