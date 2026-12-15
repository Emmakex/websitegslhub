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
  const created = await payload.create({
    collection: 'users', overrideAccess: true,
    data: { email, password, name: 'Disposable security smoke', role: 'admin' },
  });
  try {
    const anonymous = await payload.find({ collection: 'users', overrideAccess: false });
    assert.equal(anonymous.totalDocs, 0);
  } catch (error) {
    if (!error || typeof error !== 'object' || !('status' in error) || error.status !== 403) throw error;
  }
  const result = await payload.login({ collection: 'users', data: { email, password } });
  assert.ok(result.token);
  assert.ok(result.user);
  assert.equal(result.user?.id, created.id);
  const read = await payload.findByID({ collection: 'users', id: created.id, overrideAccess: false, user: result.user });
  assert.equal(read.email, email);
  const updated = await payload.update({ collection: 'users', id: created.id, overrideAccess: false, user: result.user, data: { name: 'Updated security smoke' } });
  assert.equal(updated.name, 'Updated security smoke');
  await payload.delete({ collection: 'users', id: created.id, overrideAccess: true });
  const remaining = await payload.find({ collection: 'users', overrideAccess: true, where: { email: { equals: email } } });
  assert.equal(remaining.totalDocs, 0);
  console.log('GSLHUB_PAYLOAD_MONGODB_AUTH_CRUD_OK');
} finally {
  await payload.destroy();
}
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
