import { latest } from '../api/_latest.mjs';
import {createClient} from '@libsql/client';
import {membersApi} from '../api/_members.mjs';
import {randomBytes} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import { catalog } from '../api/_latpeed.mjs';
import {currentMember,sessionKey} from '../api/_roles.mjs';
import { validHidden,validLabels } from '../api/_menu-order.mjs';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
const port = Number(process.env.MENU_PREVIEW_PORT || 8767);
const dir = path.join(homedir(),'.milliondream-preview');
let secret=randomBytes(32).toString('hex'), url='file::memory:';
if (process.env.MENU_PREVIEW_PORT) {
  mkdirSync(dir,{recursive:true,mode:0o700});
  const file=path.join(dir,'key');
  try {writeFileSync(file,secret,{flag:'wx',mode:0o600});} catch(e){if(e.code!=='EEXIST') throw e;}
  secret=readFileSync(file,'utf8');
  url='file:'+path.join(dir,'members.db');
}
const db=createClient({url});
const members=membersApi({db,secret,admin:'demo',preview:true,send:async()=>{}});
const root = process.cwd();
await db.execute('CREATE TABLE IF NOT EXISTS preview_menu(id INTEGER PRIMARY KEY, config TEXT)');
const saved = (await db.execute('SELECT config FROM preview_menu WHERE id=1')).rows[0];
let {order=[],labels={},hidden=[],revision=null}=JSON.parse(saved?.config||'{}');
function json(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1:8767');
  if (url.pathname === '/api/members') {
    let raw='';
    for await (const chunk of req) {
      raw+=chunk;
      if(raw.length>4096) return json(res,413,{});
    }
    req.body=raw || {};
    return members(req,res);
  }
  if (url.pathname === '/api/latest') {
    if(req.method!=='GET') return json(res,405,{});
    return json(res,200,process.env.MENU_PREVIEW_PORT ? await latest() : {});
  }
  if (url.pathname === '/api/latpeed') {
    if (req.method !== 'GET') return json(res, 405, {});
    try { return json(res, 200, await catalog()); }
    catch { return json(res, 502, {error:'unavailable'}); }
  }
  if (url.pathname === '/api/menu-order') {
    if (req.method === 'GET') return json(res, 200, { order, labels, hidden, revision });
    if (req.method !== 'POST') return json(res, 405, {});
    let raw = '';
    for await (const chunk of req) raw += chunk;
    let body;
    try { body = JSON.parse(raw); } catch (_) { return json(res, 400, {}); }
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host) || req.headers.origin!=='http://'+req.headers.host) return json(res,403,{});
    if (body.password !== 'demo' && !(await currentMember(db,sessionKey(req,secret,true)))?.admin) return json(res, 401, {});
    if (body.revision !== revision) return json(res, 409, {});
    if (!Array.isArray(body.order) || !validHidden(body.order,body.hidden) || !validLabels(body.order, body.labels)) return json(res, 400, {});
    order = body.order;
    labels = body.labels ?? labels;
    hidden = body.hidden ?? hidden.filter(id=>order.includes(id));
    revision = randomBytes(16).toString('hex');
    await db.execute({sql:'INSERT OR REPLACE INTO preview_menu VALUES(1,?)',args:[JSON.stringify({order,labels,hidden,revision})]});
    return json(res, 200, { ok: true });
  }
  let requested;
  try { requested = decodeURIComponent(url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname); }
  catch (_) { res.writeHead(400); return res.end(); }
  if (requested.split('/').some(part => part.startsWith('.')) ||
      !/^\/(assets\/|story\/|shop\/|[a-z-]+\.(html|js|css)$)/.test(requested)) {
    res.writeHead(404);
    return res.end();
  }
  const file = path.resolve(root, '.' + requested);
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
  try {
    const content = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(content);
  } catch (_) { res.writeHead(404); res.end(); }
});
server.listen(port, '127.0.0.1', () => console.log('UI mock: http://127.0.0.1:' + port));

