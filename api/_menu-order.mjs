import { createHash, timingSafeEqual, randomUUID } from 'node:crypto';
const ORDER = 'menu/order.json';
const LIMIT = 'menu/attempts.json';
const WINDOW = 24 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const digest = value => createHash('sha256').update(value, 'utf8').digest();
async function readJson(blob, path) {
  const result = await blob.get(path, { access: 'private', useCache: false });
  if (!result) return null;
  if (result.statusCode !== 200 || !result.stream || !result.blob?.etag) throw new Error('read failed');
  return { value: await new Response(result.stream).json(), etag: result.blob.etag };
}
function validOrder(order) {
  return Array.isArray(order) && order.length <= 50 &&
    order.every(key => typeof key === 'string' && key.length <= 512 && key.startsWith('/') && !key.startsWith('//')) &&
    new Set(order).size === order.length;
}
export function validLabels(order, labels = {}) {
  return labels !== null && typeof labels === 'object' && !Array.isArray(labels) &&
    Object.entries(labels).every(([key, text]) => order.includes(key) &&
      typeof text === 'string' && text.length > 0 && text.length <= 20 &&
      text === text.trim() && !/[\x00-\x1f\x7f]/.test(text));
}
export function validHidden(order, hidden=[]) {
  return Array.isArray(hidden) && hidden.length<=order.length &&
    hidden.every(key=>order.includes(key)) && new Set(hidden).size===hidden.length;
}
function sameOrigin(req) {
  try {
    const origin = new URL(req.headers.origin);
    return origin.protocol === 'https:' && origin.host === req.headers.host && origin.origin === req.headers.origin;
  } catch (_) { return false; }
}
async function reserveAttempt(blob, now) {
  const state = await readJson(blob, LIMIT);
  if (!state) throw new Error('limiter missing');
  let { start, count } = state.value;
  if (!Number.isSafeInteger(start) || start < 0 || start > now + 60000 ||
      !Number.isSafeInteger(count) || count < 0 || count > MAX_ATTEMPTS) throw new Error('limiter invalid');
  if (now - start >= WINDOW) { start = now; count = 0; }
  if (count >= MAX_ATTEMPTS) return false;
  const reservation = await blob.put(LIMIT, JSON.stringify({ start, count: count + 1, nonce: randomUUID() }), {
    access: 'private', addRandomSuffix: false, allowOverwrite: true, ifMatch: state.etag
  });
  if (!reservation?.etag) throw new Error('limiter write failed');
  return { start, etag: reservation.etag };
}
export function createMenuHandler(blob, getPassword, clock = Date.now, isAdmin = async () => false) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'GET') {
      try {
        const current = await readJson(blob, ORDER);
        if (current && (!validOrder(current.value.order) || !validLabels(current.value.order, current.value.labels))) throw new Error('order invalid');
        return res.status(200).json({ order: current ? current.value.order : [], hidden:current?.value.hidden ?? [], labels: current?.value.labels ?? {}, revision: current?.etag ?? null });
      } catch (_) { return res.status(503).json({ error: 'unavailable' }); }
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
    if (!sameOrigin(req)) return res.status(403).json({ error: 'origin' });
    let body = req.body;
    try { if (typeof body === 'string') body = JSON.parse(body); } catch (_) { body = null; }
    if (!body || !validOrder(body.order) || !validHidden(body.order,body.hidden) || !validLabels(body.order, body.labels) || typeof body.password !== 'string' || body.password.length > 128 ||
        !(body.revision === null || (typeof body.revision === 'string' && body.revision.length <= 256))) {
      return res.status(400).json({ error: 'invalid' });
    }
    try {
      let attempt;
      if (!body.password) {
        if (!await isAdmin(req)) return res.status(401).json({error:'login'});
      } else {
        const password = getPassword();
        if (typeof password !== 'string' || !password.length || password.length > 128) return res.status(503).json({error:'unavailable'});
        attempt = await reserveAttempt(blob, clock());
        if (!attempt) return res.status(429).json({ error: 'limited' });
        if (!timingSafeEqual(digest(body.password), digest(password))) return res.status(401).json({ error: 'invalid' });
      }
      const current = await readJson(blob, ORDER);
      if ((current?.etag ?? null) !== body.revision) return res.status(409).json({ error: 'changed' });
      const options = { access: 'private', addRandomSuffix: false, allowOverwrite: !!current };
      if (current) options.ifMatch = current.etag;
      const labels = body.labels ?? Object.fromEntries(
        Object.entries(current?.value.labels ?? {}).filter(([key]) => body.order.includes(key))
      );
      const hidden = body.hidden ?? (current?.value.hidden || []).filter(id=>body.order.includes(id));
      await blob.put(ORDER, JSON.stringify({ order: body.order, labels, hidden }), options);
      if (attempt) try { await blob.put(LIMIT, JSON.stringify({ start: attempt.start, count: 0 }), { access: 'private', addRandomSuffix: false, allowOverwrite: true, ifMatch: attempt.etag }); } catch (_) {}
      return res.status(200).json({ ok: true });
    } catch (_) { return res.status(503).json({ error: 'unavailable' }); }
  };
}
