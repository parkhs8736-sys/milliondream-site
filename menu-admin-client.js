(() => {
  const frame = document.getElementById('source');
  const save = document.querySelector('.actions button[disabled]');
  const reset = document.getElementById('reset');
  const notice = document.querySelector('.notice');
  const label = document.createElement('label');
  const password = document.createElement('input');
  password.type = 'password';
  password.autocomplete = 'current-password';
  password.maxLength = 128;
  label.textContent = '관리자 비밀번호 ';
  label.append(password);
  document.querySelector('.actions').before(label);
  document.title = '메인 메뉴 순서';
  notice.textContent = '순서를 바꾼 뒤 비밀번호를 입력하고 저장하세요.';
  save.textContent = '순서 저장';
  reset.disabled = true;
  let revision = null;
  let ready = false;
  function key(item) {
    const url = new URL(item.href);
    return url.origin === location.origin ? url.pathname + url.search + url.hash : '/external/' + encodeURIComponent(url.href);
  }
  function busy(value) {
    reset.disabled = value;
    if (value) list.querySelectorAll('button').forEach(button => { button.disabled = true; });
    else render();
  }
  async function readSaved() {
    const response = await fetch('/api/menu-order', { cache: 'no-store' });
    if (!response.ok) throw new Error('unavailable');
    const data = await response.json();
    if (!Array.isArray(data.order) || !(data.revision === null || typeof data.revision === 'string')) throw new Error('invalid');
    return data;
  }
  async function load() {
    busy(true);
    status.textContent = '저장된 순서를 불러오는 중입니다.';
    try {
      if (!initial.length || new Set(initial.map(key)).size !== initial.length) throw new Error('menu');
      const data = await readSaved();
      const rank = new Map(data.order.map((value, index) => [value, index]));
      items = initial.map(item => ({...item})).sort((a, b) => (rank.get(key(a)) ?? 1000000) - (rank.get(key(b)) ?? 1000000));
      revision = data.revision;
      ready = true;
      save.disabled = false;
      status.textContent = '저장된 순서를 불러왔습니다.';
    } catch (_) {
      ready = false;
      save.disabled = true;
      status.textContent = '저장 서버에 연결할 수 없습니다. 저장은 비활성화됩니다.';
    } finally { busy(false); }
  }
  frame.addEventListener('load', load);
  if (initial.length) load();
  save.addEventListener('click', async () => {
    if (!ready || !password.value) {
      status.textContent = '관리자 비밀번호를 입력하세요.';
      return;
    }
    const secret = password.value;
    password.value = '';
    save.disabled = true;
    busy(true);
    status.textContent = '저장 중입니다.';
    try {
      const response = await fetch('/api/menu-order', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order: items.map(key), password: secret, revision })
      });
      if (!response.ok) {
        if (response.status === 401) status.textContent = '비밀번호가 맞지 않습니다.';
        else if (response.status === 429) status.textContent = '시도 횟수 제한에 도달했습니다. 나중에 다시 시도하세요.';
        else if (response.status === 409) { ready = false; status.textContent = '다른 변경이 있습니다. 새로고침 후 다시 확인하세요.'; }
        else { ready = false; status.textContent = '저장하지 못했습니다. 새로고침 후 확인하세요.'; }
        return;
      }
      ready = false;
      const data = await readSaved();
      revision = data.revision;
      ready = true;
      status.textContent = '순서를 저장했습니다.';
    } catch (_) {
      ready = false;
      status.textContent = '결과를 확인하지 못했습니다. 새로고침 후 확인하세요.';
    } finally {
      busy(false);
      save.disabled = !ready;
    }
  });
})();
