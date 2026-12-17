import {createClient} from '@libsql/client';
import {membersApi} from './_members.mjs';
let handler;
async function send(email,code) {
  const {RESEND_API_KEY,MEMBER_FROM}=process.env;
  if (!RESEND_API_KEY || !MEMBER_FROM) throw Error('mail configuration');
  const response=await fetch('https://api.resend.com/emails',{
    method:'POST',signal:AbortSignal.timeout(8000),
    headers:{Authorization:'Bearer '+RESEND_API_KEY,'Content-Type':'application/json'},
    body:JSON.stringify({from:MEMBER_FROM,to:[email],subject:'밀리언드림 회원가입 인증번호',text:'회원가입 인증번호는 '+code+'입니다. 10분 안에 입력하세요. 요청하지 않으셨다면 이 메일을 무시하세요.'})
  });
  if (!response.ok) throw Error('mail delivery');
}
export default async function members(req,res) {
  const {TURSO_DATABASE_URL:url,TURSO_AUTH_TOKEN:authToken,MEMBER_SECRET:secret,MENU_ADMIN_PASSWORD:admin}=process.env;
  if (!url || !authToken || !secret || secret.length<32) return res.status(503).json({error:'회원 서비스 준비 중입니다.'});
  handler ??= membersApi({db:createClient({url,authToken}),secret,admin,send});
  return handler(req,res);
}
