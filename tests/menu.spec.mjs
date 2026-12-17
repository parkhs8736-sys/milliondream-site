import { test, expect } from '@playwright/test';

async function openAdmin(page) {
  await page.goto('/menu-admin.html');
  await expect(page.locator('#save')).toBeEnabled();
}
async function save(page, password = 'demo') {
  await page.locator('#password').fill(password);
  await page.locator('#save').click();
  await expect(page.locator('#password')).toHaveValue('');
}
test('기본 주 메뉴 순서는 PC와 모바일에서 동일하다', async ({page}) => {
  await page.route(/^https:/, route => route.abort());
  await page.route('**/api/menu-order', route => route.fulfill({status:503}));
  for (const width of [1280, 360]) {
    await page.setViewportSize({width, height:800});
    await page.goto('/profit-cases.html');
    if (width === 360) await page.locator('.menu-toggle').click();
    await expect(page.locator('.site-nav > a:visible')).toHaveText([
      '홈', '강사소개', '수리사례', '수익인증', '특강신청', '수강신청', '크몽 전자책구매', '이야기', '연락하기'
    ]);
    await expect(page.locator('.site-nav [aria-current]')).toHaveText('수익인증');
  }
});
test('모바일 편집, 암호 재시도, 전체 메뉴 반영, 충돌 복구 및 초기화', async ({page, context}) => {
  await context.route(/^https:/, route => route.abort());
  await page.setViewportSize({width: 360, height: 780});
  const other = await context.newPage();
  await openAdmin(other);
  await openAdmin(page);
  await expect(page.locator('#menu li')).toHaveCount(9);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(360);
  await page.getByRole('button', {name:'홈 아래로'}).click();
  await save(page, 'wrong');
  await expect(page.locator('#status')).toContainText('맞지');
  await save(page);
  await expect(page.locator('#status')).toHaveText('메뉴 설정을 저장했습니다.');
  const visitor = await context.newPage();
  for (const path of ['/', '/repairs.html', '/about.html', '/contact.html','/profit-cases.html','/ebook.html','/story/','/story/post.html','/shop/','/shop/cart.html','/shop/product.html','/shop/checkout.html','/shop/complete.html']) {
    await visitor.goto(path);
    await expect(visitor.locator('.site-nav a[href*=cart], .sk-float')).toHaveCount(0);
    await expect(visitor.locator('.site-nav a[href="/repairs.html"]')).toHaveText('수리사례');
    await expect(visitor.locator('.site-nav .lecture-link')).toHaveAttribute('href', 'https://www.latpeed.com/products/US3cN');
    await expect(visitor.locator('.site-nav > a').first()).toHaveText('강사소개');
  }
  await save(other);
  await expect(other.locator('#status')).toContainText('다른 변경');
  await expect(other.locator('#save')).toBeDisabled();
  await other.locator('#reload').click();
  await expect(other.locator('li input').first()).toHaveValue('강사소개');
  await other.locator('#reset').click();
  await save(other);
  await expect(other.locator('#status')).toHaveText('메뉴 설정을 저장했습니다.');
  await openAdmin(page);
  await expect(page.locator('li input').first()).toHaveValue('홈');
});
test('저장 직후 다른 순서가 반환되면 저장을 잠근다', async ({page}) => {
  await openAdmin(page);
  await page.route('**/api/menu-order', route => route.fulfill({json: route.request().method() === 'POST' ? {ok:true} : {order:[],revision:'changed'}}));
  await save(page);
  await expect(page.locator('#status')).toContainText('달라졌습니다');
  await expect(page.locator('#save')).toBeDisabled();
});
test('기존 순서에서 특강신청을 수강신청 앞에 표시하고 새 탭으로 연결한다', async ({page,context}) => {
  const url = 'https://www.latpeed.com/products/US3cN';
  await context.route(/^https:/, route => route.fulfill({body:'test'}));
  await page.route('**/api/menu-order', route => route.fulfill({json:{order:['/shop/','/'],revision:'old'}}));
  await page.goto('/shop/');
  const link = page.locator('.site-nav > a:nth-child(1).lecture-link');
  await expect(link).toHaveText('특강신청');
  for (const width of [1280,1001,768,360]) {
    await page.setViewportSize({width,height:800});
    if (width <= 1000) await page.locator('.menu-toggle').click();
    await expect(link).toBeVisible();
    expect(await page.locator('.site-header').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    const popup = page.waitForEvent('popup');
    await link.click();
    const tab = await popup;
    await expect(tab).toHaveURL(url);
    await tab.close();
  }
});
test('수리사례 공간별 이동과 사진 확대', async ({page}) => {
  await page.route(/^https:/, route => route.abort());
  await page.goto('/');
  await page.locator('.room-cards a').nth(2).click();
  await expect(page).toHaveURL(/repairs.html#kitchen/);
  await expect(page.locator('.site-nav [aria-current]')).toHaveText('수리사례');
  for (const width of [1280,1001,360]) {
    await page.setViewportSize({width,height:800});
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await expect(page.locator('.room-grid a')).toHaveCount(8);
  for (const link of await page.locator('.room-grid a').all()) {
    await link.click();
    await expect(page.locator('#viewer')).toBeVisible();
    await page.locator('#viewer img').evaluate(img => img.decode());
    await page.keyboard.press('Escape');
  }
});
test('관리자 링크, 메뉴명 변경과 이동, 초기화', async ({page}) => {
  await page.route(/^https:/, route => route.abort());
  await page.goto('/');
  await expect(page.locator('.account-bar')).toContainText('로그인');
  await expect(page.getByRole('link',{name:'관리자',exact:true})).toHaveCount(0);
  await openAdmin(page);
  const profit = page.getByLabel('수익인증 메뉴명');
  await profit.fill('  ');
  await saveWithInvalidName();
  async function saveWithInvalidName() {
    await page.locator('#password').fill('demo');
    await page.locator('#save').click();
    await expect(page.locator('#status')).toContainText('1~20자');
  }
  await page.getByRole('switch',{name:'이야기 메뉴 노출'}).click();
  await profit.fill('매매 사례');
  await page.getByRole('button',{name:'매매 사례 아래로'}).click();
  await save(page);
  await expect(page.locator('#status')).toContainText('저장했습니다');
  await page.reload();
  await expect(profit).toHaveValue('매매 사례');
  await expect(page.getByRole('switch',{name:'이야기 메뉴 노출'})).toHaveAttribute('aria-checked','false');
  for (const path of ['/','/shop/','/repairs.html']) {
    await page.goto(path);
    const moved = page.locator('.site-nav > a').nth(4);
    await expect(moved).toContainText('매매 사례');
    await expect(page.locator('.site-nav a[href="/story/"]')).toHaveCount(0);
    await expect(moved).toHaveAttribute('href','/profit-cases.html');
  }
  await openAdmin(page);
  await page.locator('#reset').click();
  await expect(profit).toHaveValue('수익인증');
  await save(page);
  await expect(page.locator('#status')).toContainText('저장했습니다');
});
test('카카오 상담 링크만 표시',async({page})=>{
  await page.route(/^https:/,r=>r.abort());
  await page.goto('/contact.html');
  await expect(page.locator('main a,footer a:not([href="/menu-admin.html"])')).toHaveCount(1);
  await expect(page.getByText('카카오채널 상담하기')).toHaveAttribute('href','https://pf.kakao.com/_hgxfrX');
});
test('이메일 가입, 관리자 OFF, 기존 회원 로그인, 정지와 해제',async({page,context})=>{
  await context.route(/^https:/,r=>r.abort());
  const email='demo@example.test',pin='001234';
  const admin=await context.newPage();
  await admin.goto('/member-admin.html');
  await admin.locator('[name=password]').fill('demo');
  await admin.locator('#unlock button').click();
  await expect(admin.locator('#toggle')).toHaveAttribute('aria-checked','true');
  await page.goto('/account.html?signup');
  await page.locator('[name=email]').fill(email);
  await page.locator('#send').click();
  await expect(page.locator('#message')).toContainText('테스트 인증번호');
  const code=(await page.locator('#message').innerText()).slice(-6);
  await page.locator('[name=code]').fill(code);
  await page.locator('[name=pin]').fill(pin);
  await page.locator('#submit').click();
  await expect(page.locator('.account-bar')).toContainText('내 계정');
  await page.locator('.account-bar a').click();
  await page.locator('#logout').click();
  await expect(page.locator('.account-bar')).toContainText('회원가입');
  await admin.locator('#toggle').click();
  await expect(admin.locator('#toggle')).toHaveAttribute('aria-checked','false');
  await expect(admin.locator('#results')).toContainText(email);
  await page.reload();
  await expect(page.locator('.account-bar')).toHaveText('로그인');
  await page.goto('/account.html?signup');
  await expect(page.locator('#message')).toContainText('받지 않습니다');
  const denied=await page.evaluate(async()=> (await fetch('/api/members',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'signup',email:'test@example.org',pin:'111111'})})).status);
  expect(denied).toBe(403);
  await page.locator('#switch').click();
  await page.locator('[name=email]').fill(email);
  await page.locator('[name=pin]').fill(pin);
  await page.locator('#submit').click();
  await expect(page.locator('.account-bar')).toContainText('내 계정');
  admin.on('dialog',d=>d.accept());
  await admin.locator('#results button').click();
  await expect(admin.locator('#results button')).toHaveText('정지 해제');
  await page.reload();
  await expect(page.locator('.account-bar')).toHaveText('로그인');
  await admin.locator('#results button').click();
  await expect(admin.locator('#results button')).toHaveText('이용 정지');
  await admin.locator('#toggle').click();
  await expect(admin.locator('#toggle')).toHaveAttribute('aria-checked','true');
});
test('래피드 명칭과 가격 갱신, 연결 실패 시 가격 숨김',async({page})=>{
  await page.route(/^https:/,r=>r.abort());
  let price=10000,title='첫 수업';
  await page.route('**/api/latpeed',r=>price?r.fulfill({json:{title,courses:{'field-class':{name:title+'반',price,state:'open'}}}}):r.fulfill({status:502}));
  for(const path of ['/','/shop/','/shop/product.html?id=field-class']){
    await page.goto(path);
    await expect(page.locator('.course-live .eyebrow')).toHaveCount(0);
    const card=page.locator('article[data-course="field-class"]');
    await expect(card).toContainText(title+'반');
    await expect(card).toContainText(price.toLocaleString('ko-KR')+'원');
    price+=10000;title+='A';
    await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    await expect(card).toContainText(title+'반');
    await expect(card).toContainText(price.toLocaleString('ko-KR')+'원');
  }
  price=0;
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('[data-price]')).toBeEmpty();
  await expect(page.locator('.course-live .sk-btn')).toHaveAttribute('href','https://www.latpeed.com/products/SHXmi');
});
test('홈에서 채널별 최신 글 한 건과 질문 여섯 개를 표시한다',async({page})=>{
  await page.route(/^https:/,r=>r.abort());
  let title='수강 후기';
  await page.route('**/api/latest',r=>r.fulfill({json:{
    blog:{title:'블로그 최신 글',link:'https://blog.naver.com/woril/123'},
    cafe:{title,link:'https://cafe.naver.com/f-e/cafes/31777940/articles/214'},
    threads:{title:'오늘의 이야기',link:'https://www.threads.com/@milliondream_kr/post/example'}
  }}));
  await page.goto('/');
  await expect(page.locator('[data-feed] h3')).toHaveText(['블로그 최신 글',title,'오늘의 이야기']);
  title='두 번째 후기';
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('[data-feed=cafe] h3')).toHaveText(title);
  await expect(page.locator('.concerns details')).toHaveCount(6);
  await expect(page.locator('.hero-actions,.hero-note,.editorial-split .text-link,.voices .section-head a')).toHaveCount(0);
});
