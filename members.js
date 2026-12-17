(() => {
  const el = id => document.getElementById(id);
  const message = text => { el('message').textContent = text; };
  async function api(body) {
    const response = await fetch('/api/members', {cache:'no-store',signal:AbortSignal.timeout(15000),
      ...(body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {})});
    const data = await response.json();
    if (!response.ok) throw Error(data.error || '요청을 처리하지 못했습니다.');
    return data;
  }
  async function submit(task) {
    const controls = Array.from(document.querySelectorAll('button:enabled'));
    controls.forEach(b=>b.disabled=true);
    message('처리 중입니다.');
    try {
      const result=await task();
      controls.forEach(b=>b.disabled=false);
      message('');
      result?.();
    } catch(e) {
      controls.forEach(b=>b.disabled=false);
      message(e.message);
    }
  }
  const form=el('account');
  if (form) {
    const signup = location.search === '?signup';
    const email = form.elements.email;
    const pin = form.elements.pin;
    api().then(data=>{
      el('notice').textContent=data.preview?'로컬 테스트 화면입니다. 실제 이메일이나 평소 사용하는 비밀번호를 입력하지 마세요.':'';
      if (data.email) {
        el('heading').textContent='내 계정';
        el('notice').textContent=data.email;
        el('logout').hidden=false;
        return;
      }
      el('heading').textContent=signup?'회원가입':'로그인';
      el('switch').textContent=signup?'이미 회원이신가요? 로그인':'회원가입';
      el('switch').href=signup?'/account.html':'/account.html?signup';
      el('switch').hidden=!signup&&!data.signup;
      if(signup&&!data.signup) return message('현재 신규 회원가입을 받지 않습니다.');
      form.hidden=false;
      if (signup) {
        el('verify').disabled=el('verify').hidden=false;
        pin.autocomplete='new-password';
        el('submit').textContent='회원가입';
      }
    }).catch(e=>message(e.message));
    el('send').onclick=()=>{
      if(!email.reportValidity()) return;
      submit(async()=>{
        const data=await api({action:'code',email:email.value});
        return ()=>message(data.previewCode?'테스트 인증번호 '+data.previewCode:'이메일로 보낸 인증번호를 10분 안에 입력하세요.');
      });
    };
    form.onsubmit=e=>{
      e.preventDefault();
      submit(async()=>{
        await api({action:signup?'signup':'login',email:email.value,pin:pin.value,code:form.elements.code.value});
        return ()=>location.replace('/');
      });
    };
    el('logout').onclick=()=>submit(async()=>{await api({action:'logout'});return ()=>location.replace('/');});
  } else {
    let password='',offset=0,query='',signup=false;
    function refresh(action='list',extra={}) {
      submit(async()=>{
        const data=await api({action,password,offset,query,...extra});
        return ()=>{
          el('unlock').hidden=true;
          el('panel').hidden=false;
          signup=data.signup;
          el('toggle').setAttribute('aria-checked',String(signup));
          el('toggle').textContent=signup?'ON · 가입 허용':'OFF · 가입 중단';
          el('previous').disabled=!offset;
          el('next').disabled=!data.more;
          const list=el('results');
          list.replaceChildren();
          if(!data.members.length) list.textContent='조회된 회원이 없습니다.';
          for(const member of data.members) {
            const row=document.createElement('article');
            row.className='member-row';
            const info=document.createElement('p');
            info.textContent=member.email+(member.admin?' · 관리자':'');
            const meta=document.createElement('small');
            meta.textContent='가입일 '+new Date(member.created).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'})+' · '+(member.blocked?'정지':'정상');
            info.append(document.createElement('br'),meta);
            const button=document.createElement('button');
            button.textContent=member.blocked?'정지 해제':'이용 정지';
            button.onclick=()=>{
              if(confirm(member.email+' 회원의 '+button.textContent+'를 진행할까요?'))
                refresh('block',{email:member.email,blocked:!member.blocked});
            };
            row.append(info,button);
            list.append(row);
          }
        };
      });
    }
    api().then(data=>{if(data.admin) refresh();}).catch(()=>{});
    el('unlock').onsubmit=e=>{
      e.preventDefault();
      password=e.target.elements.password.value;
      e.target.reset();
      refresh();
    };
    el('toggle').onclick=()=>refresh('signupSetting',{enabled:!signup});
    el('search').onsubmit=e=>{e.preventDefault();query=e.target.elements.query.value;offset=0;refresh();};
    el('previous').onclick=()=>{offset-=20;refresh();};
    el('next').onclick=()=>{offset+=20;refresh();};
    el('lock').onclick=()=>{lock();location.replace('/');};
    function lock(){password='';el('results').replaceChildren();el('panel').hidden=true;el('unlock').hidden=false;}
    window.addEventListener('pagehide',lock);
    setTimeout(lock,15*60*1000);
  }
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
})();
