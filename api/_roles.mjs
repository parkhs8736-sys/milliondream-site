import {createHmac} from 'node:crypto';
import {createClient} from '@libsql/client';

export const roleSchema = 'CREATE TABLE IF NOT EXISTS administrators(email TEXT PRIMARY KEY, created INTEGER NOT NULL)';
export async function grantAdmin(db,email) {
  await db.execute(roleSchema);
  const result = await db.batch([
    {sql:'INSERT OR REPLACE INTO administrators SELECT email,created FROM members WHERE email=? AND blocked=0',args:[email]},
    {sql:'UPDATE members SET session=NULL,expires=NULL WHERE email=? AND blocked=0',args:[email]}
  ],'write');
  if (!result[0].rowsAffected) throw Error('Active member not found');
}
export function sessionKey(req,secret,local) {
  const name = local?'md_preview':'__Host-md';
  const id=(req.headers.cookie||'').split(/; */).find(c=>c.startsWith(name+'='))?.split('=')[1];
  return id ? createHmac('sha256',secret).update('session:'+id).digest('hex') : '';
}
export async function currentMember(db,session) {
  if (!session) return null;
  const {rows}=await db.execute({sql:`SELECT m.email, a.email IS NOT NULL AS admin FROM members m
    LEFT JOIN administrators a ON a.email=m.email AND a.created=m.created
    WHERE m.session=? AND m.expires>? AND m.blocked=0`,args:[session,Date.now()]});
  return rows[0];
}
let db;
export async function productionAdmin(req) {
  const {TURSO_DATABASE_URL:url,TURSO_AUTH_TOKEN:authToken,MEMBER_SECRET:secret}=process.env;
  if (!url || !authToken || !secret || secret.length<32) return false;
  db ??= createClient({url,authToken});
  return !!(await currentMember(db,sessionKey(req,secret,false)))?.admin;
}
