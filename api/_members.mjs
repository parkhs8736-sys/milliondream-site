import {roleSchema,currentMember,sessionKey} from './_roles.mjs';
import {createHmac, randomBytes, randomInt, scrypt, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
const derive = promisify(scrypt);
const token = () => randomBytes(32).toString('hex');
const minute = 60000;
const schema = [roleSchema,
  'CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY, signup INTEGER NOT NULL)',
  'INSERT OR IGNORE INTO settings VALUES(1,1)',
  'CREATE TABLE IF NOT EXISTS members(email TEXT PRIMARY KEY, salt TEXT NOT NULL, digest TEXT NOT NULL, created INTEGER NOT NULL, blocked INTEGER DEFAULT 0, session TEXT, expires INTEGER)',
  'CREATE TABLE IF NOT EXISTS codes(email TEXT PRIMARY KEY, digest TEXT NOT NULL, expires INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS attempts(k TEXT PRIMARY KEY, n INTEGER NOT NULL, expires INTEGER NOT NULL)'
];
export function membersApi({db, secret, admin, send, preview=false}) {
  if (!secret || secret.length < 32) throw Error('missing secret');
  const sign = value => createHmac('sha256', secret).update(value).digest('hex');
  const hash = async (pin,salt) => (await derive(sign('pin:'+pin),salt,32,{N:32768,maxmem:64*1024*1024})).toString('hex');
  const run = (sql,...args) => db.execute({sql,args});
  const first = async (...args) => (await run(...args)).rows[0];
  let ready;
  async function limited(key,max,minutes) {
    const now = Date.now();
    const row = await first(`INSERT INTO attempts VALUES (?,1,?) ON CONFLICT(k) DO UPDATE SET
      n=CASE WHEN expires<=? THEN 1 ELSE n+1 END,
      expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING n`,
      sign(key),now+minutes*minute,now,now);
    return row.n > max;
  }
  const enabled = async () => !!(await first('SELECT signup FROM settings WHERE id=1')).signup;
  return async function handle(req,res) {
    const reply = (status,data) => {
      res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'private, no-store'});
      res.end(JSON.stringify(data));
    };
    const fail = (status,error) => reply(status,{error});
    const throttle = () => fail(429,'시도 횟수를 초과했습니다. 잠시 후 다시 시도하세요.');
    try {
      const host = req.headers.host;
      const local = preview && /^(127\.0\.0\.1|localhost):\d+$/.test(host);
      if (preview && !local) return fail(403,'로컬 주소로 접속하세요.');
      const origin = (local?'http://':'https://') + host;
      if (req.method !== 'GET' && (req.method !== 'POST' || req.headers.origin !== origin ||
        !/^application\/json\b/i.test(req.headers['content-type']||''))) return fail(403,'요청을 확인하세요.');
      ready ??= db.batch(schema,'write').catch(e=>{ready=null;throw e;});
      await ready;
      const cookieName = local ? 'md_preview' : '__Host-md';
      const session = sessionKey(req,secret,local);
      const cookie = (id,age) => res.setHeader('Set-Cookie',cookieName+'='+id+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+age+(local?'':'; Secure'));
      if (req.method === 'GET') {
        const user = await currentMember(db,session);
        return reply(200,{signup:await enabled(),email:user?.email||null,admin:!!user?.admin,preview});
      }
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
      const {action,pin,code,password} = body;
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const valid = email.length <= 254 && /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,63}$/.test(email);
      const ip = local ? 'local' : req.headers['x-real-ip'] || req.socket?.remoteAddress;
      if (action==='logout') {
        await run('UPDATE members SET session=NULL,expires=NULL WHERE session=?',session);
        cookie('',0);
        return reply(200,{ok:true});
      }
      if (['list','signupSetting','block'].includes(action)) {
        if (!(await currentMember(db,session))?.admin) {
          if (!admin || typeof password!=='string' || !password) return fail(401,'관리자 인증이 필요합니다.');
          if (await limited('admin:'+ip,5,15)) return throttle();
          if (!timingSafeEqual(Buffer.from(sign(password)),Buffer.from(sign(admin)))) return fail(401,'관리자 비밀번호를 확인하세요.');
          await run('DELETE FROM attempts WHERE k=?',sign('admin:'+ip));
        }
        if (action==='signupSetting' && typeof body.enabled==='boolean') {
          await db.batch([{sql:'UPDATE settings SET signup=? WHERE id=1',args:[Number(body.enabled)]},'DELETE FROM codes'],'write');
        }
        if (action==='block' && valid && typeof body.blocked==='boolean') {
          await run('UPDATE members SET blocked=?,session=NULL,expires=NULL WHERE email=?',Number(body.blocked),email);
        }
        const q=String(body.query||'').trim().toLowerCase().slice(0,254);
        const offset=Number.isSafeInteger(body.offset)&&body.offset>=0?body.offset:0;
        const result=await run('SELECT email,created,blocked,EXISTS(SELECT 1 FROM administrators a WHERE a.email=members.email AND a.created=members.created) AS admin FROM members WHERE instr(email,?)>0 ORDER BY created DESC,email LIMIT 21 OFFSET ?',q,offset);
        return reply(200,{signup:await enabled(),members:result.rows.slice(0,20),more:result.rows.length>20});
      }
      if (!valid || !['code','signup','login'].includes(action)) return fail(400,'이메일 주소를 확인하세요.');
      if (action!=='login' && !await enabled()) return fail(403,'현재 신규 회원가입을 받지 않습니다.');
      if (await limited('ip:'+ip,60,15)) return throttle();
      if (action==='code') {
        if (await limited('mail:'+email,3,15) || await limited('send:'+ip,10,15)) return throttle();
        const otp=String(randomInt(1000000)).padStart(6,'0');
        await db.batch(['DELETE FROM codes WHERE expires<='+Date.now(),'DELETE FROM attempts WHERE expires<='+Date.now(),
          {sql:'INSERT OR REPLACE INTO codes VALUES(?,?,?)',args:[email,sign(email+':'+otp),Date.now()+10*minute]}],'write');
        await send(email,otp);
        return reply(200,preview?{previewCode:otp}:{ok:true});
      }
      if (typeof pin!=='string' || !/^[0-9]{6}$/.test(pin)) return fail(400,'비밀번호는 숫자 6자리로 입력하세요.');
      if (await limited(action+':'+email,5,15)) return throttle();
      const id=token(), args=[sign('session:'+id),Date.now()+12*60*minute];
      if (action==='signup') {
        if (typeof code!=='string'||!/^\d{6}$/.test(code)) return fail(400,'인증번호 6자리를 입력하세요.');
        const salt=token(), digest=await hash(pin,salt);
        const check=sign(email+':'+code);
        const [insert,used]=await db.batch([{
          sql:`INSERT OR IGNORE INTO members(email,salt,digest,created,session,expires)
            SELECT ?,?,?,?,?,? FROM codes WHERE email=? AND digest=? AND expires>? AND (SELECT signup FROM settings WHERE id=1)=1`,
          args:[email,salt,digest,Date.now(),...args,email,check,Date.now()]},
          {sql:'DELETE FROM codes WHERE email=? AND digest=? AND expires>?',args:[email,check,Date.now()]}],'write');
        if (!insert.rowsAffected) return fail(409,used.rowsAffected?'이미 가입한 이메일입니다. 로그인해 주세요.':'인증번호 또는 가입 가능 여부를 확인하세요.');
      } else {
        const row=await first('SELECT salt,digest FROM members WHERE email=? AND blocked=0',email);
        const digest=await hash(pin,row?.salt||token());
        if (!row || !timingSafeEqual(Buffer.from(row.digest),Buffer.from(digest)) ||
          !(await run('UPDATE members SET session=?,expires=? WHERE email=? AND blocked=0',...args,email)).rowsAffected)
          return fail(401,'이메일과 비밀번호 또는 계정 상태를 확인하세요.');
      }
      await run('DELETE FROM attempts WHERE k=?',sign(action+':'+email));
      cookie(id,43200);
      return reply(200,{ok:true});
    } catch {return fail(503,'회원 서비스를 사용할 수 없습니다. 잠시 후 다시 시도하세요.');}
  };
}
