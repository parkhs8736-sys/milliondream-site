import test from 'node:test';
import assert from 'node:assert/strict';
import { createMenuHandler } from '../api/_menu-order.mjs';
function mockBlob(seed = true) {
  const objects = new Map();
  let serial = 0;
  function set(path, value) { objects.set(path, { body: JSON.stringify(value), etag: String(++serial) }); }
  if (seed) set('menu/attempts.json', { start: 0, count: 0 });
  return {
    objects,
    async get(path, options) {
      assert.equal(options.access, 'private');
      assert.equal(options.useCache, false);
      const item = objects.get(path);
      if (!item) return null;
      return { statusCode: 200, stream: new Response(item.body).body, blob: { etag: item.etag } };
    },
    async put(path, body, options) {
      const previous = objects.get(path);
      if (options.ifMatch && previous?.etag !== options.ifMatch) throw new Error('conflict');
      if (previous && !options.allowOverwrite) throw new Error('exists');
      objects.set(path, { body, etag: String(++serial) });
      return { etag: objects.get(path).etag };
    }
  };
}
async function call(handler, method, body, origin = 'https://example.test') {
  const req = { method, body, headers: { origin, host: 'example.test' } };
  const res = { setHeader() {}, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
  await handler(req, res);
  return res;
}
const now = 1800000000000;
const order = ['/', '/story/', '/shop/'];
const payload = (password, revision = null) => ({ password, revision, order });
test('save requires password and detects stale revisions', async () => {
  const blob = mockBlob();
  const handler = createMenuHandler(blob, () => 'test-secret', () => now);
  assert.deepEqual((await call(handler, 'GET')).data, { order: [], labels: {}, hidden: [], revision: null });
  assert.equal((await call(handler, 'POST', payload('wrong'))).code, 401);
  assert.equal((await call(handler, 'POST', payload('test-secret'))).code, 200);
  const saved = await call(handler, 'GET');
  assert.deepEqual(saved.data.order, order);
  assert.ok(saved.data.revision);
  assert.equal((await call(handler, 'POST', payload('test-secret'))).code, 409);
  assert.equal((await call(handler, 'POST', payload('test-secret', saved.data.revision), 'https://other.test')).code, 403);
});
test('limiter fails closed and bounds attempts, including concurrent attempts', async () => {
  const missing = mockBlob(false);
  const unavailable = createMenuHandler(missing, () => 'test-secret', () => now);
  assert.equal((await call(unavailable, 'POST', payload('test-secret'))).code, 503);
  assert.equal(missing.objects.has('menu/order.json'), false);
  const blob = mockBlob();
  const handler = createMenuHandler(blob, () => 'test-secret', () => now);
  const results = await Promise.all(Array.from({ length: 20 }, () => call(handler, 'POST', payload('wrong'))));
  const admitted = results.filter(result => result.code === 401).length;
  const state = JSON.parse(blob.objects.get('menu/attempts.json').body);
  assert.ok(admitted > 0 && admitted <= 5);
  assert.equal(state.count, admitted);
  for (let i = state.count; i < 5; i++) assert.equal((await call(handler, 'POST', payload('wrong'))).code, 401);
  assert.equal((await call(handler, 'POST', payload('test-secret'))).code, 429);
  assert.equal(blob.objects.has('menu/order.json'), false);
});
test('success resets only its own reservation', async () => {
  const blob = mockBlob();
  const handler = createMenuHandler(blob, () => 'test-secret', () => now);
  assert.equal((await call(handler, 'POST', payload('wrong'))).code, 401);
  assert.equal((await call(handler, 'POST', payload('test-secret'))).code, 200);
  assert.equal(JSON.parse(blob.objects.get('menu/attempts.json').body).count, 0);
  const race = mockBlob();
  const racingHandler = createMenuHandler(race, () => 'test-secret', () => now);
  const put = race.put.bind(race);
  let injected = false;
  race.put = async (path, body, options) => {
    if (path === 'menu/order.json' && !injected) {
      injected = true;
      assert.equal((await call(racingHandler, 'POST', payload('wrong'))).code, 401);
    }
    return put(path, body, options);
  };
  assert.equal((await call(racingHandler, 'POST', payload('test-secret'))).code, 200);
  assert.equal(JSON.parse(race.objects.get('menu/attempts.json').body).count, 2);
});
test('legacy orders, label validation, rename and reset', async () => {
  const blob = mockBlob();
  blob.objects.set('menu/order.json', {body:JSON.stringify({order}),etag:'legacy'});
  const handler = createMenuHandler(blob, () => 'test-secret', () => now);
  const read = async () => (await call(handler,'GET')).data;
  const write = async labels => (await call(handler,'POST',{...payload('test-secret',(await read()).revision),labels})).code;
  assert.deepEqual((await read()).labels,{});
  for (const bad of [null, [], {'/':' '}, {'/':'a'.repeat(21)}, {'/unknown':'제목'}]) {
    assert.equal(await write(bad),400);
  }
  assert.equal(await write({'/':'첫 화면'}),200);
  assert.equal(await write(undefined),200);
  assert.deepEqual((await read()).labels,{'/':'첫 화면'});
  assert.equal(await write({}),200);
  assert.deepEqual((await read()).labels,{});
});
test('admin session saves visibility without the shared password, rejects unknown links',async()=>{
  const blob=mockBlob();
  const save=createMenuHandler(blob,()=>null,()=>now,async()=>true);
  const data={...payload(''),hidden:['/shop/'],labels:{'/shop/':'교육'}};
  assert.equal((await call(createMenuHandler(blob,()=>null),'POST',data)).code,401);
  assert.equal((await call(save,'POST',{...data,hidden:['/unknown']})).code,400);
  assert.equal((await call(save,'POST',data)).code,200);
  assert.deepEqual((await call(save,'GET')).data.hidden,['/shop/']);
});
