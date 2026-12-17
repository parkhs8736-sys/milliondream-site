import { catalog } from './_latpeed.mjs';
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).end();
  try {
    return res.status(200).json(await catalog());
  } catch {
    return res.status(502).json({error:'unavailable'});
  }
}
