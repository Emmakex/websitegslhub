import assert from 'node:assert/strict';
import { createLocalReq, getPayload } from 'payload';
import { generateTestDataBatchEndpoint } from '../cms/endpoints/generateTestDataBatch';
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
  // The actual CMS generator expects the canonical pilot context. These
  // fixtures exist exclusively in the isolated, disposable CI database.
  const title = 'Disposable CI research fixture';
  const date = '2026-01-01T00:00:00.000Z';
  assert.equal(result.user.role, 'admin');
  const user = { ...result.user, collection: 'users' as const };
  const area = await payload.create({ collection: 'research-areas', user, overrideAccess: false,
    data: { title, slug: 'ci-area', summary: title, code: 'GEO' } });
  const researcher = await payload.create({ collection: 'researchers', user, overrideAccess: false,
    data: { name: title, slug: 'eduardo-yauri', role: 'CI fixture', biography: title, researchAreas: [area.id] } });
  const relations = { researchAreas: [area.id], researchers: [researcher.id] };
  const project = await payload.create({ collection: 'projects', user, overrideAccess: false,
    data: { title, slug: 'ci-project', summary: title, projectCode: 'GSL-GEO-BENCH-01',
      status: 'planned', projectType: 'benchmark', objectives: title, startDate: date, ...relations } });
  const benchmark = await payload.create({ collection: 'benchmarks', user, overrideAccess: false, draft: true,
    data: { title, slug: 'ci-benchmark', summary: title, benchmarkCode: 'GSL-BENCH-GEO-01',
      lifecycleStatus: 'planned', scope: title, protocol: title, metrics: [{ name: 'CI metric', code: 'AIR' }],
      project: project.id, ...relations } });
  const experiment = await payload.create({ collection: 'experiments', user, overrideAccess: false, draft: true,
    data: { title, slug: 'ci-experiment', summary: title, experimentCode: 'GSL-EXP-GEO-001',
      lifecycleStatus: 'planned', researchQuestion: title, objective: title, protocol: title,
      plannedRepetitions: 5, dependentVariables: [{ name: 'CI metric', code: 'AIR', operationalDefinition: title, dataType: 'decimal' }],
      project: project.id, benchmark: benchmark.id, ...relations } });
  await payload.create({ collection: 'prompts', user, overrideAccess: false, draft: true,
    data: { title, slug: 'ci-prompt', promptCode: 'GSL-PROMPT-GEO-001', promptText: 'Synthetic CI prompt',
      description: title, lifecycleStatus: 'planned', project: project.id,
      benchmarks: [benchmark.id], experiments: [experiment.id], ...relations } });
  await payload.create({ collection: 'ai-systems', user, overrideAccess: false, draft: true,
    data: { name: title, slug: 'ci-ai-system', systemCode: 'GSL-AISYS-001', provider: 'CI fixture',
      description: title, lifecycleStatus: 'preview', accessModes: ['authenticated-web'],
      identificationMethod: title, benchmarks: [benchmark.id], experiments: [experiment.id], ...relations } });
  const definitionBatch = await payload.create({ collection: 'test-data-batches', user, overrideAccess: false,
    data: { label: 'Disposable CI metric definitions', scenario: 'pilot-metric-definitions' } });
  const definitionReq = await createLocalReq({ user }, payload);
  definitionReq.routeParams = { id: String(definitionBatch.id) };
  const definitionResponse = await generateTestDataBatchEndpoint.handler(definitionReq);
  assert.equal(definitionResponse.status, 200, JSON.stringify(await definitionResponse.json()));
  const definitions = await payload.findByID({ collection: 'test-data-batches', id: definitionBatch.id, user, overrideAccess: false, depth: 0 });
  assert.equal(definitions.recordCount, 4);
  console.log('GSLHUB_CI_METRIC_DEFINITIONS_READY');
  const batch = await payload.create({ collection: 'test-data-batches', user, overrideAccess: false,
    data: { label: title, scenario: 'full-research-pipeline' } });
  const req = await createLocalReq({ user }, payload);
  req.routeParams = { id: String(batch.id) };
  const response = await generateTestDataBatchEndpoint.handler(req);
  const output = await response.json();
  assert.equal(response.status, 200, JSON.stringify(output));
  const generated = await payload.findByID({ collection: 'test-data-batches', id: batch.id, user, overrideAccess: false, depth: 0 });
  assert.equal(generated.status, 'generated');
  assert.equal(generated.recordCount, 27);
  assert.equal(generated.records?.length, 27);
  for (const record of generated.records ?? []) {
    assert.ok(record.recordCode.startsWith('TEST-' + generated.batchCode + '-'));
    const stored = await payload.find({ collection: record.collectionSlug, user, overrideAccess: false,
      where: { id: { equals: record.recordId } }, depth: 0, draft: true });
    assert.equal(stored.totalDocs, 1, record.collectionSlug);
  }
  await payload.delete({ collection: 'test-data-batches', id: batch.id, user, overrideAccess: false });
  for (const record of generated.records ?? []) {
    const stored = await payload.find({ collection: record.collectionSlug, user, overrideAccess: false,
      where: { id: { equals: record.recordId } }, depth: 0, draft: true });
    assert.equal(stored.totalDocs, 0, record.collectionSlug);
  }
  for (const record of definitions.records ?? []) {
    const stored = await payload.find({ collection: 'metric-definitions', user, overrideAccess: false,
      where: { id: { equals: record.recordId } }, depth: 0, draft: true });
    assert.equal(stored.totalDocs, 1, 'Pipeline cleanup must preserve its independent metric definitions');
  }
  await payload.delete({ collection: 'test-data-batches', id: definitionBatch.id, user, overrideAccess: false });
  for (const record of definitions.records ?? []) {
    const stored = await payload.find({ collection: 'metric-definitions', user, overrideAccess: false,
      where: { id: { equals: record.recordId } }, depth: 0, draft: true });
    assert.equal(stored.totalDocs, 0, 'Disposable metric definition cleanup');
  }
  console.log('GSLHUB_CI_SCIENTIFIC_PIPELINE_27_CLEANUP_OK');
  await payload.delete({ collection: 'users', id: created.id, overrideAccess: true });
  const remaining = await payload.find({ collection: 'users', overrideAccess: true, where: { email: { equals: email } } });
  assert.equal(remaining.totalDocs, 0);
  console.log('GSLHUB_PAYLOAD_MONGODB_AUTH_CRUD_OK');
} finally {
  await payload.destroy();
}
}

await main();
