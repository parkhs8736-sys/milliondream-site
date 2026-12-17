import {latest} from './_latest.mjs';
export default async function handler(req,res){
  if(req.method!=='GET') return res.status(405).end();
  res.setHeader('Cache-Control','public, max-age=0, s-maxage=45, stale-while-revalidate=15');
  return res.status(200).json(await latest());
}
