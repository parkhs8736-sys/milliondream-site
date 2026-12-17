import {chromium} from 'playwright-core';

export function blogPost(xml) {
  return Array.from(xml.matchAll(/<item>([\s\S]*?)<\/item>/g), ([,item])=>({
    title:item.match(/<title><!\[CDATA\[([\s\S]*?)\]\]><\/title>/)?.[1]?.trim(),
    link:item.match(/<guid>(https:\/\/blog\.naver\.com\/woril\/\d+)<\/guid>/)?.[1],
    date:item.match(/<pubDate>([^<]+)<\/pubDate>/)?.[1]
  })).filter(p=>p.title && p.link && Number.isFinite(Date.parse(p.date)))
    .sort((a,b)=>Date.parse(b.date)-Date.parse(a.date))[0];
}
async function blog(){
  const r=await fetch('https://rss.blog.naver.com/woril.xml',{signal:AbortSignal.timeout(6000)});
  if (!r.ok) return;
  return blogPost(await r.text());
}
async function publicPage(context,url,read){
  const page=await context.newPage();
  try {
    await page.goto(url,{waitUntil:'domcontentloaded',timeout:12000});
    return await read(page);
  } finally {await page.close();}
}
function reviews(context,menu){
  return publicPage(context,'https://cafe.naver.com/f-e/cafes/31777940/menus/'+menu+'?viewType=L',async page=>{
    await page.waitForFunction(()=>Array.from(document.querySelectorAll('tr')).some(row=>
      /^\d+$/.test(row.cells[0]?.innerText.trim()) && row.querySelector('a[href*="/articles/"]')),null,{timeout:9000});
    return page.locator('tr').evaluateAll(rows=>rows.flatMap(row=>{
      const id=row.cells[0]?.innerText.trim();
      if(!/^\d+$/.test(id)) return [];
      const title=row.querySelector('a[href*="/articles/"]')?.innerText.trim();
      const stamp=row.cells[3]?.innerText.trim() || '';
      const date=/^\d{4}\.\d\d\.\d\d\.$/.test(stamp)?stamp.slice(0,-1).replaceAll('.','-'):
        /^\d\d:\d\d$/.test(stamp)?new Date(Date.now()+32400000).toISOString().slice(0,10):null;
      return title?[{id:Number(id),title,date,link:'https://cafe.naver.com/f-e/cafes/31777940/articles/'+id}]:[];
    }));
  });
}
function threads(context){
  return publicPage(context,'https://www.threads.com/@milliondream_kr',async page=>{
    const selector='a[href*="/@milliondream_kr/post/"] time[datetime]';
    await page.locator(selector).nth(1).waitFor({timeout:8500}).catch(()=>{});
    return page.locator(selector).evaluateAll(times=>times.flatMap(time=>{
      const path=time.closest('a').pathname;
      if(!/^\/@milliondream_kr\/post\/[\w-]+$/.test(path))return [];
      let parent=time, text='';
      for(let i=0;i<12 && !text;i++){
        parent=parent.parentElement;
        if(!parent || parent.querySelectorAll('time').length>1) break;
        const lines=parent.innerText.split('\n').map(x=>x.trim()).filter(Boolean);
        const pos=lines.indexOf(time.innerText.trim());
        if(pos>=0) text=lines.slice(pos+1).find(x=>x.length>2&&!/^[\d,.]+$/.test(x))||'';
      }
      return [{date:time.dateTime,link:'https://www.threads.com'+path,title:text.length>80?text.slice(0,79)+'…':text||'Threads에서 최신 글 읽기'}];
    }).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date))[0]);
  });
}
export async function social(){
  let config={channel:'chrome'};
  if(process.env.VERCEL || process.platform==='linux'){
    const {default:server}=await import('@sparticuz/chromium');
    config={args:server.args.filter(arg=>arg!=='--single-process'),executablePath:await server.executablePath()};
  }
  const browser=await chromium.launch({...config,headless:true,timeout:12000});
  try{
    const context=await browser.newContext({locale:'ko-KR',timezoneId:'Asia/Seoul'});
    await context.route('**/*',r=>['image','media','font'].includes(r.request().resourceType())?r.abort():r.continue());
    const [a,b,t]=await Promise.allSettled([reviews(context,67),reviews(context,68),threads(context)]);
    const cafe=[...a.value||[],...b.value||[]].sort((x,y)=>y.id-x.id)[0];
    return {cafe,threads:t.value};
  } finally {await browser.close();}
}
let cached={},updated=0,pending;
export async function latest(){
  if(Date.now()-updated<50000) return cached;
  if(!pending) pending=Promise.allSettled([blog(),social()]).then(([rss,posts])=>{
    const data={blog:rss.value,...posts.value};
    for(const key of ['blog','cafe','threads']){
      if(data[key]) cached[key]={...data[key],checkedAt:Date.now()};
      else if(cached[key] && Date.now()-cached[key].checkedAt<3600000) cached[key].stale=true;
      else delete cached[key];
    }
    updated=Date.now();
    return cached;
  }).finally(()=>{pending=null;});
  return pending;
}
