(() => {
  const frame = document.getElementById('source');
  const list = document.getElementById('menu');
  const status = document.getElementById('status');
  const save = document.getElementById('save');
  const reset = document.getElementById('reset');
  const reload = document.getElementById('reload');
  const password = document.getElementById('password');
  let signedIn = false;
  fetch('/api/members',{cache:'no-store'}).then(r=>r.json()).then(data=>{
    if (!data.admin) return;
    signedIn = true;
    password.required = false;
    password.hidden = true;
    password.value = '';
    document.querySelector('label[for=password]').textContent='관리자 계정으로 로그인했습니다.';
  }).catch(()=>{});
  let initial = [], items = [];
  function render(focusIndex, focusDirection) {
    list.replaceChildren();
    items.forEach((item, i) => {
      const row = document.createElement('li');
      const label = document.createElement('label');
      const caption = document.createElement('small');
      caption.textContent = '기본명 · ' + item.original;
      const input = document.createElement('input');
      input.value = item.label;
      input.maxLength = 20;
      input.disabled = !ready;
      input.setAttribute('aria-label', item.original + ' 메뉴명');
      input.addEventListener('input', () => {
        item.label = input.value;
        status.textContent = '메뉴명을 수정했습니다. 저장 전입니다.';
        row.querySelectorAll('button:not([role])').forEach((button, index) => {
          button.setAttribute('aria-label', (item.label.trim() || item.original) + (index ? ' 아래로' : ' 위로'));
        });
      });
      label.append(caption, input);
      row.append(label);
      [-1, 1].forEach(direction => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = direction < 0 ? '↑' : '↓';
        button.setAttribute('aria-label', item.label + (direction < 0 ? ' 위로' : ' 아래로'));
        button.disabled = !ready || i + direction < 0 || i + direction >= items.length;
        button.addEventListener('click', () => {
          const j = i + direction;
          [items[i], items[j]] = [items[j], items[i]];
          render(j, direction);
          status.textContent = item.label + ' 메뉴를 ' + (j + 1) + '번째로 이동했습니다. 저장 전입니다.';
        });
        row.append(button);
      });
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.setAttribute('role','switch');
      toggle.setAttribute('aria-label',item.original+' 메뉴 노출');
      toggle.disabled = !ready;
      function paint() {
        toggle.textContent = item.hidden ? 'OFF' : 'ON';
        toggle.setAttribute('aria-checked',String(!item.hidden));
      }
      toggle.onclick = () => {
        item.hidden = !item.hidden;
        paint();
        status.textContent = item.label + (item.hidden ? ' 숨김' : ' 표시') + ' · 저장 전입니다.';
      };
      paint();
      row.append(toggle);
      list.append(row);
    });
    if (focusIndex != null) {
      const buttons = list.children[focusIndex].querySelectorAll('button');
      const preferred = buttons[focusDirection < 0 ? 0 : 1];
      (preferred.disabled ? buttons[focusDirection < 0 ? 1 : 0] : preferred).focus();
    }
  }
  let revision = null;
  let ready = false;
  function key(item) {
    const url = new URL(item.href);
    return url.origin === location.origin ? url.pathname + url.search + url.hash : '/external/' + encodeURIComponent(url.href);
  }
  function setReady(value, retry = false) {
    ready = value;
    reset.disabled = save.disabled = password.disabled = !value;
    reload.hidden = !retry;
    render();
  }
  async function readSaved() {
    const response = await fetch('/api/menu-order', { cache: 'no-store' });
    if (!response.ok) throw new Error('unavailable');
    const data = await response.json();
    if (!Array.isArray(data.order) || !(data.revision === null || typeof data.revision === 'string')) throw new Error('invalid');
    return data;
  }
  function load() {
    password.value = '';
    setReady(false);
    status.textContent = '저장된 설정을 불러오는 중입니다.';
    frame.src = '/?menu-order-default=1';
  }
  frame.addEventListener('load', async () => {
    if (frame.contentDocument?.URL === 'about:blank') return;
    try {
      const links = frame.contentDocument.querySelectorAll('.site-nav > a');
      initial = Array.from(links, a => ({original: a.firstChild.textContent.trim(), href: a.href}));
      if (!initial.length || new Set(initial.map(key)).size !== initial.length) throw new Error('menu');
      const data = await readSaved();
      const rank = frame.contentWindow.menuRanks(data.order);
      items = initial.map(item => ({...item, hidden: data.hidden?.includes(key(item)), label: data.labels?.[key(item)] ?? item.original})).sort((a, b) => (rank.get(key(a)) ?? 1000000) - (rank.get(key(b)) ?? 1000000));
      revision = data.revision;
      setReady(true);
      status.textContent = '저장된 설정을 불러왔습니다.';
    } catch (_) {
      setReady(false, true);
      status.textContent = '메뉴를 불러오지 못했습니다. 다시 시도하세요.';
    }
  });
  reload.addEventListener('click', load);
  reset.addEventListener('click', () => {
    items = initial.map(item => ({...item, label: item.original}));
    render();
    status.textContent = '모든 메뉴를 표시하고 기본 이름과 순서로 되돌렸습니다. 저장 전입니다.';
  });
  load();
  document.querySelector('form').addEventListener('submit', async event => {
    event.preventDefault();
    if (!ready) return;
    const invalid = items.findIndex(item => !item.label.trim() || item.label.trim().length > 20);
    if (invalid !== -1) {
      status.textContent = '메뉴명은 앞뒤 공백을 제외하고 1~20자로 입력하세요.';
      list.children[invalid].querySelector('input').focus();
      return;
    }
    const order = items.map(key);
    const labels = {};
    for (const item of items) {
      item.label = item.label.trim();
      if (item.label !== item.original) labels[key(item)] = item.label;
    }
    const hidden = items.filter(item=>item.hidden).map(key);
    const secret = signedIn ? '' : password.value;
    password.value = '';
    setReady(false);
    let retry = false;
    status.textContent = '저장 중입니다.';
    try {
      const response = await fetch('/api/menu-order', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order, labels, hidden, password: secret, revision })
      });
      if (!response.ok) {
        if (response.status === 401) status.textContent = signedIn ? '관리자 권한을 확인하고 다시 로그인하세요.' : '비밀번호가 맞지 않습니다.';
        else if (response.status === 429) status.textContent = '시도 횟수 제한에 도달했습니다. 나중에 다시 시도하세요.';
        else if (response.status === 409) { retry = true; status.textContent = '다른 변경이 있습니다. 최신 설정을 불러온 후 다시 확인하세요.'; }
        else { retry = true; status.textContent = '저장하지 못했습니다. 최신 설정을 불러온 후 확인하세요.'; }
        return;
      }
      const data = await readSaved();
      if (JSON.stringify(data.order) !== JSON.stringify(order) || order.some(id => labels[id] !== data.labels?.[id]) || JSON.stringify(data.hidden||[]) !== JSON.stringify(hidden) || !data.revision) {
        retry = true;
        status.textContent = '저장 후 설정이 달라졌습니다. 최신 설정을 확인하세요.';
        return;
      }
      revision = data.revision;
      status.textContent = '메뉴 설정을 저장했습니다.';
    } catch (_) {
      retry = true;
      status.textContent = '저장 결과를 확인하지 못했습니다. 최신 설정을 확인하세요.';
    } finally {
      setReady(!retry, retry);
    }
  });
})();
