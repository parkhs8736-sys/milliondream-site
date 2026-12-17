document.querySelectorAll('.menu-toggle').forEach(function(button){button.addEventListener('click',function(){var nav=button.parentElement.querySelector('.site-nav');var expanded=button.getAttribute('aria-expanded')==='true';button.setAttribute('aria-expanded',String(!expanded));nav.classList.toggle('open',!expanded)})});
var latest=document.getElementById('latest-posts');
if(latest){fetch('/story/posts.json',{cache:'no-store'}).then(function(r){if(!r.ok)throw new Error(r.status);return r.json()}).then(function(posts){latest.replaceChildren();if(!posts.length){latest.textContent='아직 올라온 글이 없습니다.';return}posts.slice().sort(function(a,b){return String(b.date||'').localeCompare(String(a.date||''))}).slice(0,3).forEach(function(p){var card=document.createElement('a');card.className='post-card';card.href='/story/'+(p.url?String(p.url):'post.html?id='+encodeURIComponent(p.id||''));var time=document.createElement('time');time.dateTime=p.date||'';time.textContent=p.date||'';var title=document.createElement('h3');title.textContent=p.title||'(제목 없음)';var summary=document.createElement('p');summary.textContent=p.summary||'';card.append(time,title,summary);latest.append(card)})}).catch(function(){latest.textContent='글 목록을 불러오지 못했습니다.'})}
const blog=document.getElementById('blog-posts');if(blog){blog.setAttribute('aria-live','polite');fetch('/api/blog',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(rows=>{if(!Array.isArray(rows))throw Error();const valid=rows.filter(p=>typeof p.title==='string'&&/^https:\/\/blog\.naver\.com\/woril\/\d+$/.test(p.link));if(!valid.length)throw Error();blog.replaceChildren();valid.forEach(p=>{const article=document.createElement('article');article.className='post-card';const h=document.createElement('h3');const a=document.createElement('a');a.href=p.link;a.textContent=p.title;h.append(a);article.append(h);if(p.date&&!isNaN(Date.parse(p.date))){const d=document.createElement('p');d.textContent=new Date(p.date).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'});article.append(d)}blog.append(article)})}).catch(()=>{blog.textContent='글을 불러오지 못했습니다. 블로그에서 확인해 주세요.'})}
document.querySelectorAll('.site-nav a[href$="about.html"]').forEach(a=>a.textContent='강사 소개');
document.querySelectorAll('.site-nav').forEach(nav=>{const a=document.createElement('a');a.href='/ebook.html';a.textContent='크몽 전자책 구매';const c=nav.querySelector('a[href="/shop/cart.html"]');nav.insertBefore(a,c);a.addEventListener('click',()=>{const b=nav.parentElement.querySelector('.menu-toggle');if(b&&b.getAttribute('aria-expanded')==='true')b.click();});});
document.querySelectorAll('.site-nav').forEach(function(nav){if(nav.querySelector('a[href="/profit-cases.html"]'))return;var a=document.createElement('a');a.href='/profit-cases.html';a.textContent='수익인증';if(location.pathname==='/profit-cases.html'){nav.querySelectorAll('[aria-current]').forEach(function(el){el.removeAttribute('aria-current')});a.setAttribute('aria-current','page')}nav.insertBefore(a,nav.querySelector('a[href="/shop/cart.html"]'))});
(() => {
  if (new URLSearchParams(location.search).has('menu-order-default')) return;
  function menuKey(link) {
    const url = new URL(link.href);
    return url.origin === location.origin ? url.pathname + url.search + url.hash : '/external/' + encodeURIComponent(url.href);
  }
  fetch('/api/menu-order', { cache: 'no-store' }).then(response => {
    if (!response.ok) throw new Error('unavailable');
    return response.json();
  }).then(data => {
    if (!Array.isArray(data.order) || data.order.some(value => typeof value !== 'string')) return;
    const rank = new Map(data.order.map((value, index) => [value, index]));
    document.querySelectorAll('.site-nav').forEach(nav => {
      const entries = [...nav.querySelectorAll(':scope > a')].map((node, index) => ({ node, index }));
      const sorted = [...entries].sort((a, b) => (rank.get(menuKey(a.node)) ?? 1000000) - (rank.get(menuKey(b.node)) ?? 1000000) || a.index - b.index);
      const slots = entries.map(({ node }) => {
        const marker = document.createComment('menu slot');
        node.before(marker);
        return marker;
      });
      slots.forEach((slot, index) => slot.replaceWith(sorted[index].node));
    });
  }).catch(() => {});
})();
