document.querySelectorAll('.menu-toggle').forEach(function(button){button.addEventListener('click',function(){var nav=button.parentElement.querySelector('.site-nav');var expanded=button.getAttribute('aria-expanded')==='true';button.setAttribute('aria-expanded',String(!expanded));nav.classList.toggle('open',!expanded)})});
var latest=document.getElementById('latest-posts');
if(latest){fetch('/story/posts.json',{cache:'no-store'}).then(function(r){if(!r.ok)throw new Error(r.status);return r.json()}).then(function(posts){latest.replaceChildren();if(!posts.length){latest.textContent='아직 올라온 글이 없습니다.';return}posts.slice().sort(function(a,b){return String(b.date||'').localeCompare(String(a.date||''))}).slice(0,3).forEach(function(p){var card=document.createElement('a');card.className='post-card';card.href='/story/'+(p.url?String(p.url):'post.html?id='+encodeURIComponent(p.id||''));var time=document.createElement('time');time.dateTime=p.date||'';time.textContent=p.date||'';var title=document.createElement('h3');title.textContent=p.title||'(제목 없음)';var summary=document.createElement('p');summary.textContent=p.summary||'';card.append(time,title,summary);latest.append(card)})}).catch(function(){latest.textContent='글 목록을 불러오지 못했습니다.'})}
(() => {
  const cards = [...document.querySelectorAll('[data-feed]')].map(node => ({
    node, url:node.href, title:node.querySelector('h3').textContent
  }));
  if (!cards.length || self !== top) return;
  let busy = false;
  async function refresh() {
    if (busy || document.hidden) return;
    busy = true;
    let data = {};
    try {
      const response = await fetch('/api/latest',{signal:AbortSignal.timeout(35000)});
      if (response.ok) data = await response.json();
    } catch { /* Keep the direct channel links available. */ }
    finally { busy = false; }
    for (const {node,url,title} of cards) {
      const item = data?.[node.dataset.feed];
      const valid = item?.title && item?.link?.startsWith(new URL(url).origin+'/');
      node.href = valid ? item.link : url;
      node.querySelector('h3').textContent = valid ? item.title : title;
      const stamp = valid && Date.parse(item.date);
      node.querySelector('small').textContent = valid ?
        (stamp ? new Date(stamp).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'}) : '') + (item.stale ? ' · 최근 확인한 글' : '') : '';
    }
  }
  refresh();
  setInterval(refresh,60000);
  document.addEventListener('visibilitychange',refresh);
})();
(() => {
  const lectureUrl = 'https://www.latpeed.com/products/US3cN';
  const defaultMenu = [
    ['/', '홈'],
    ['/about.html', '강사소개'],
    ['/repairs.html', '수리사례'],
    ['/profit-cases.html', '수익인증'],
    [lectureUrl, '특강신청'],
    ['/shop/', '수강신청'],
    ['/ebook.html', '크몽 전자책구매'],
    ['/story/', '이야기'],
    ['/contact.html', '연락하기']
  ];
  document.querySelectorAll('.site-nav').forEach(nav => {
    const links = new Map([...nav.querySelectorAll(':scope > a')].map(a => [a.getAttribute('href'), a]));
    for (const [href, label] of defaultMenu) {
      const link = links.get(href) || document.createElement('a');
      link.href = href;
      link.textContent = label;
      const current = location.pathname === href || (href !== '/' && href.endsWith('/') && location.pathname.startsWith(href)) ||
        (href === '/' && location.pathname === '/index.html');
      if (current) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
      if (href === lectureUrl) {
        link.className = 'lecture-link';
        link.title = '밀리언드림 구축아파트 단타매매 현금흐름 만들기 (새 탭)';
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }
      if (href === lectureUrl || href === '/ebook.html') {
        link.addEventListener('click', () => nav.parentElement.querySelector('.menu-toggle[aria-expanded="true"]')?.click());
      }
      nav.append(link);
    }
  });
  // Keep older saved menus in sync with the editor until the new link is explicitly positioned.
  window.menuRanks = order => {
    const rank = new Map(order.map((value, index) => [value, index]));
    const lecture = menuKey({href: lectureUrl});
    if (!rank.has(lecture) && rank.has('/shop/')) rank.set(lecture, rank.get('/shop/') - 0.5);
    if (!rank.has('/repairs.html') && rank.has('/profit-cases.html')) {
      rank.set('/repairs.html', rank.get('/profit-cases.html') - 0.25);
    }
    return rank;
  };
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
    const rank = window.menuRanks(data.order);
    document.querySelectorAll('.site-nav').forEach(nav => {
      const hidden = new Set(data.hidden || []);
      for (const link of nav.querySelectorAll(':scope > a')) {
        if (hidden.has(menuKey(link))) link.remove();
      }
      if (!nav.querySelector('a')) {
        const toggle=nav.parentElement.querySelector('.menu-toggle');
        if(toggle) toggle.style.display='none';
      }
      const entries = [...nav.querySelectorAll(':scope > a')].map((node, index) => ({ node, index }));
      for (const {node} of entries) {
        const label = data.labels?.[menuKey(node)];
        if (typeof label === 'string' && label.trim()) {
          // Preserve nested elements such as the live cart count.
          node.firstChild.textContent = label + (node.children.length ? ' ' : '');
        }
      }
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

(() => {
  const header = document.querySelector('.site-header');
  if (!header || window.self !== window.top) return;
  const bar=document.createElement('div');
  bar.className='account-bar';
  header.before(bar);
  let previous;
  async function refresh(){
    if (document.hidden) return;
    try {
      const response=await fetch('/api/members',{cache:'no-store',signal:AbortSignal.timeout(6000)});
      if (!response.ok) throw Error();
      const {email,signup,admin}=await response.json();
      const state=admin?'admin':email?'member':signup?'join':'login';
      if (state===previous) return;
      previous=state;
      const storyAdmin=document.querySelector('.admin-link');
      if(storyAdmin) storyAdmin.hidden=!admin;
      bar.innerHTML=(admin?'<a href="/menu-admin.html"><strong>관리자</strong></a>':'')+'<a href="/account.html">'+(email?'내 계정':'로그인')+'</a>'+
        (state==='join'?'<a href="/account.html?signup">회원가입</a>':'');
    } catch {previous=null;bar.replaceChildren();}
  }
  refresh();
  window.addEventListener('pageshow',e=>{if(e.persisted)refresh();});
  document.addEventListener('visibilitychange',refresh);
  setInterval(refresh,15000);
})();
