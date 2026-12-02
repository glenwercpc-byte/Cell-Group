// 시카고 언약 장로교회 샘터 조직표 v4
const API_URL='https://script.google.com/macros/s/AKfycbyTh4Bhr0yqbOo8VIkSZC561pRXiMfaI3CS9csdYOD7fsY5X3Irb_bGcMxXG36pwC8_GA/exec';
const ATT_KEY='samter_att';
let allData={},currentYear='2026',state=[],attData={},memberNames=[],membersFull=[],termMap={};
let nextSid=500,pendingYear=null,selMode=null;
const dirtySet=new Set();
const BASE_2026=[];  // 샘플 데이터 제거 — Sheets에서 로드

window.addEventListener('DOMContentLoaded',async()=>{
  try{const a=localStorage.getItem(ATT_KEY);if(a)attData=JSON.parse(a);}catch(e){}

  // 로딩 표시
  const tb=document.getElementById('tbody');
  if(tb){
    tb.innerHTML='<tr><td colspan="3" style="padding:0">'+loadingHTML('Google Sheets에서 데이터를 불러오는 중...')+'</td></tr>';
  }
  // 교인 명부 로드 (자동완성 + 주소록 캐시)
  loadMemberNames();
  loadMembersFull();

  try{
    const res=await apiCall({action:'getOrg',year:'2026'});
    if(res&&res.districts&&Object.keys(res.districts).length>0){
      const c=cvtOrg(res.districts);
      if(c.length>0&&c.some(d=>d.samters.length>0)){
        allData['2026']=c;
        loadYear('2026');
        toast('데이터 로드 완료 ✓','ok');
      } else {
        loadYear('2026');
        toast('Sheets에 데이터가 없습니다. 샘터를 추가해 주세요.','ok');
      }
    } else {
      loadYear('2026');
      toast('Sheets에 데이터가 없습니다. 샘터를 추가해 주세요.','ok');
    }
  }catch(e){
    allData['2026']=BASE_2026;
    loadYear('2026');
    toast('Sheets 연결 실패: '+e.message,'err');
  }
});


// ── 공통 로딩 HTML (페이드 아웃 반복 애니메이션) ─────────────────
function loadingHTML(msg){
  return '<div style="display:flex;flex-direction:column;align-items:center;padding:40px 20px;gap:12px">'
    +'<style>@keyframes fadeLoop{0%,100%{opacity:1}50%{opacity:.2}}</style>'
    +'<div style="font-size:.85rem;color:#555;font-weight:600;animation:fadeLoop 1.6s ease-in-out infinite">'+(msg||'데이터를 불러오는 중...')+'</div>'
    +'</div>';
}

function apiCall(data, timeoutMs){
  // fetch 먼저 시도 (모바일 포함 모든 환경), 실패 시 JSONP
  return fetchCall(data, timeoutMs).catch(()=>jsonpCall(data, timeoutMs));
}

async function fetchCall(data, timeoutMs){
  const url=API_URL+'?payload='+encodeURIComponent(JSON.stringify(data));
  const controller=new AbortController();
  const t=setTimeout(()=>controller.abort(), timeoutMs||20000);
  try{
    const res=await fetch(url,{method:'GET',mode:'cors',signal:controller.signal});
    const text=await res.text();
    const clean=text.replace(/^[^(]+\(/, '').replace(/\)\s*;?\s*$/, '').trim();
    const json=JSON.parse(clean);
    if(!json.ok) throw new Error(json.error||'오류');
    return json.data;
  }finally{
    clearTimeout(t);
  }
}

function jsonpCall(data, timeoutMs){
  return new Promise((resolve,reject)=>{
    const cb='__cb'+Date.now()+'_'+Math.floor(Math.random()*9999);
    const timer=setTimeout(()=>{
      delete window[cb];
      const s=document.getElementById(cb);if(s)s.remove();
      reject(new Error('시간 초과'));
    },timeoutMs||20000);
    window[cb]=function(json){
      clearTimeout(timer);delete window[cb];
      const s=document.getElementById(cb);if(s)s.remove();
      if(!json.ok){reject(new Error(json.error||'오류'));return;}
      resolve(json.data);
    };
    const url=API_URL+'?callback='+cb+'&payload='+encodeURIComponent(JSON.stringify(data));
    const s=document.createElement('script');
    s.id=cb;s.src=url;
    s.onerror=()=>{
      clearTimeout(timer);delete window[cb];s.remove();
      reject(new Error('네트워크 오류'));
    };
    document.head.appendChild(s);
  });
}
function cvtOrg(districts){const r=[];Object.entries(districts).forEach(([n,d])=>{const sl=(d.samters||[]).map(s=>({num:s.num,keeper:s.keeper||'',members:(s.members||[]).filter(Boolean)}));if(sl.length>0)r.push({name:n,samters:sl});});r.sort((a,b)=>a.name.localeCompare(b.name,'ko'));return r;}

// 교인 명부 로드 (member-register Sheets에서)
const MEMBER_SHEET_ID='1QlnhsPgcYZA6BHShjG35HoewOIp2NF0l2HAz6cOTOFY';
async function loadMemberNames(){
  try{
    const res=await apiCall({action:'getMembers',sheetId:MEMBER_SHEET_ID});
    if(res&&res.names&&res.names.length>0){
      memberNames=res.names;
      console.log('교인 명부 로드: '+memberNames.length+'명');
    }
  }catch(e){
    console.log('교인 명부 로드 실패:', e.message);
  }
}

async function loadMembersFull(){
  try{
    const res=await apiCall({action:'getMembersFull',sheetId:MEMBER_SHEET_ID});
    if(res&&res.members&&res.members.length>0){
      membersFull=res.members;
      buildTermMap();
      console.log('교인 전체정보 캐시: '+membersFull.length+'명');
    }
  }catch(e){
    console.log('교인 전체정보 로드 실패:', e.message);
  }
}

// 해지자 처리: terminationDate / terminationReason 이 있으면 해지
function buildTermMap(){
  termMap={};
  membersFull.forEach(m=>{
    const d=(m.terminationDate||'').trim(),r=(m.terminationReason||'').trim();
    if(d||r)termMap[m.name]={date:d,reason:r};
  });
}
// 해지 달 '다음 달'부터 제외. 해지일 없이 사유만 있으면 항상 제외
function isActiveMember(name,year,mon){
  const t=termMap[name];
  if(!t)return true;
  const m=String(t.date||'').match(/(\d{4})\D+(\d{1,2})/);
  if(!m)return false;
  return (Number(year)*12+Number(mon))<=(Number(m[1])*12+Number(m[2]));
}

// 자동완성 드롭다운
function showAutoComplete(inp, samterNum, rowIdx, colIdx){
  // 기존 드롭다운 제거
  document.getElementById('ac-dropdown')?.remove();
  const val=inp.value.trim();
  if(!val||memberNames.length===0)return;

  // 검색
  const matched=memberNames.filter(n=>n.includes(val)).slice(0,8);
  if(!matched.length)return;

  const dd=document.createElement('div');
  dd.id='ac-dropdown';
  dd.style.cssText='position:fixed;background:#fff;border:1.5px solid #1a2744;border-radius:6px;'
    +'box-shadow:0 4px 16px rgba(0,0,0,.15);z-index:9999;min-width:140px;overflow:hidden';

  const rect=inp.getBoundingClientRect();
  dd.style.left=rect.left+'px';
  dd.style.top=(rect.bottom+2)+'px';

  matched.forEach(name=>{
    const item=document.createElement('div');
    item.textContent=name;
    item.style.cssText='padding:7px 12px;font-size:.82rem;cursor:pointer;border-bottom:.5px solid #eee;color:#1a2744';
    item.addEventListener('mousedown',e=>{
      e.preventDefault();
      inp.value=name;
      inp.dispatchEvent(new Event('input'));
      dd.remove();
    });
    item.addEventListener('mouseover',()=>{item.style.background='#f0f3f8';});
    item.addEventListener('mouseout',()=>{item.style.background='';});
    dd.appendChild(item);
  });

  document.body.appendChild(dd);

  // 외부 클릭 시 닫기
  setTimeout(()=>{
    document.addEventListener('click',function handler(){
      dd.remove();
      document.removeEventListener('click',handler);
    });
  },100);
}

function loadYear(y){
  currentYear=y;document.getElementById('yd').textContent=y;
  const raw=allData[y]||[];
  state=raw.map((d,di)=>({id:di+1,name:d.name,samters:d.samters.map((s,si)=>({id:(di+1)*100+si+1,num:s.num,keeper:s.keeper,rows:toRows(s.members)}))}));
  dirtySet.clear();render();
}
function saveCurrentToAllData(){allData[currentYear]=state.map(d=>({name:d.name,samters:d.samters.map(s=>({num:s.num,keeper:s.keeper,members:s.rows.flat().filter(Boolean)}))}));}
function toRows(members){const a=members||[],r=[];for(let i=0;i<Math.max(a.length,1);i+=10)r.push([a[i]||'',a[i+1]||'',a[i+2]||'',a[i+3]||'',a[i+4]||'',a[i+5]||'',a[i+6]||'',a[i+7]||'',a[i+8]||'',a[i+9]||'']);if(!r.length)r.push(['','','','','','','','','','']);return r;}
function toggleYP(){const p=document.getElementById('yp'),opening=p.classList.contains('hidden');p.classList.toggle('hidden');if(opening){document.getElementById('yp-cur-num').textContent=currentYear;const others=Object.keys(allData).filter(y=>y!==currentYear).sort((a,b)=>b-a);const se=document.getElementById('yp-saved'),le=document.getElementById('yp-saved-list');if(!others.length){se.classList.add('hidden');}else{se.classList.remove('hidden');le.innerHTML='';others.forEach(y=>{const d=document.createElement('div');d.className='yp-saved-item';d.innerHTML='<span class="yn">'+y+'년</span><span class="yb-saved">저장됨</span>';d.onclick=()=>selectYear(String(y));le.appendChild(d);});}document.getElementById('new-year-inp').value='';document.getElementById('yp-err').textContent='';setTimeout(()=>document.getElementById('new-year-inp').focus(),60);}}
function closeYP(){document.getElementById('yp').classList.add('hidden');}
function submitNewYear(){const val=document.getElementById('new-year-inp').value.trim(),y=parseInt(val),err=document.getElementById('yp-err');if(!val||isNaN(y)||y<2024||y>2099){err.textContent='2024~2099 사이로 입력하세요.';return;}if(String(y)===currentYear){err.textContent='현재 연도입니다.';return;}err.textContent='';selectYear(String(y));}
function selectYear(y){
  closeYP();
  if(y===currentYear) return;
  saveCurrentToAllData();
  if(allData[y]){ loadYear(y); return; }

  // 데이터 없는 연도 선택 — 이전 연도 복사 여부 확인
  const prev = currentYear;
  document.getElementById('modal-area').innerHTML=`
    <div class="modal-bd">
      <div class="modal-box">
        <div class="modal-title">${y}년 조직표 만들기</div>
        <div class="modal-sub" style="font-size:.85rem;color:#444;margin-bottom:20px;line-height:1.7">
          ${y}년 조직표 데이터가 없습니다.<br>
          <strong>${prev}년 조직표를 복사하시겠습니까?</strong>
        </div>
        <div class="modal-btns" style="justify-content:center;gap:12px">
          <button class="mb-ok" onclick="confirmCopyYear('${y}','${prev}',true)"
            style="padding:10px 28px;font-size:.88rem">Yes, Copy Please</button>
          <button class="mb-cancel" onclick="confirmCopyYear('${y}','${prev}',false)"
            style="padding:10px 28px;font-size:.88rem">No, New Entry</button>
          <button onclick="cancelModal()"
            style="padding:10px 20px;background:#eee;color:#555;border:none;border-radius:6px;font-size:.88rem;cursor:pointer">Cancel</button>
        </div>
      </div>
    </div>`;
}
function confirmCopyYear(y, prev, doCopy){
  const prevData = allData[prev] || [];
  if(doCopy){
    allData[y] = JSON.parse(JSON.stringify(prevData));
    toast(y+'년: '+prev+'년 데이터 복사 완료 ✓','ok');
  } else {
    // 빈 구조만 생성
    allData[y] = prevData.map(d=>({
      name: d.name,
      samters: d.samters.map(s=>({num:s.num, keeper:'', members:[]}))
    }));
    toast(y+'년 새 조직표 시작','ok');
  }
  document.getElementById('modal-area').innerHTML='';
  loadYear(y);
}
function pickMode(m){selMode=m;}
function cancelModal(){document.getElementById('modal-area').innerHTML='';pendingYear=null;selMode=null;}
function confirmModal(){cancelModal();}

const SAVE_PASSWORD='4241';


// ── 관리자 암호 확인 모달 (버튼 바로 아래 인라인) ─────────────────
function requireAdminAuth(anchorId, onSuccess){
  // 이미 열려있으면 닫기
  const existing=document.getElementById('admin-auth-box');
  if(existing){ existing.remove(); return; }

  const anchor=document.getElementById(anchorId);
  if(!anchor) return;

  const box=document.createElement('div');
  box.id='admin-auth-box';
  box.style.cssText='position:absolute;z-index:1000;background:#fff;border:1.5px solid #1a2744;border-radius:8px;padding:12px 14px;box-shadow:0 6px 20px rgba(0,0,0,.15);min-width:200px;margin-top:4px';

  const label=document.createElement('div');
  label.style.cssText='font-size:.72rem;color:#888;margin-bottom:7px;font-weight:600';
  label.textContent='관리자 비밀번호';
  box.appendChild(label);

  const row=document.createElement('div');
  row.style.cssText='display:flex;gap:6px;align-items:center';

  const inp=document.createElement('input');
  inp.type='password';inp.maxLength=4;inp.placeholder='••••';
  inp.style.cssText='width:80px;padding:7px 10px;border:1.5px solid #ddd;border-radius:6px;font-size:.9rem;text-align:center;letter-spacing:.2em;outline:none;font-family:inherit';

  const okBtn=document.createElement('button');
  okBtn.textContent='확인';
  okBtn.style.cssText='padding:7px 12px;background:#1a2744;color:#fff;border:none;border-radius:6px;font-size:.78rem;font-weight:600;cursor:pointer;font-family:inherit';

  const cancelBtn=document.createElement('button');
  cancelBtn.textContent='취소';
  cancelBtn.style.cssText='padding:7px 10px;background:#f0f0f0;color:#555;border:none;border-radius:6px;font-size:.78rem;cursor:pointer;font-family:inherit';

  const err=document.createElement('div');
  err.style.cssText='font-size:.68rem;color:#c0392b;margin-top:5px;min-height:14px';

  const confirm=()=>{
    if(inp.value===SAVE_PASSWORD){
      box.remove();
      onSuccess();
    } else {
      err.textContent='비밀번호가 틀렸습니다.';
      inp.value=''; inp.focus();
    }
  };

  okBtn.onclick=confirm;
  cancelBtn.onclick=()=>box.remove();
  inp.addEventListener('keydown',e=>{
    if(e.key==='Enter') confirm();
    if(e.key==='Escape') box.remove();
  });

  row.appendChild(inp); row.appendChild(okBtn); row.appendChild(cancelBtn);
  box.appendChild(row); box.appendChild(err);

  // anchor 기준으로 relative 부모에 붙이기
  const parent=anchor.parentElement;
  parent.style.position='relative';
  parent.appendChild(box);
  setTimeout(()=>inp.focus(),30);

  // 외부 클릭 시 닫기
  setTimeout(()=>{
    document.addEventListener('click',function handler(e){
      if(!box.contains(e.target)&&e.target!==anchor){
        box.remove();
        document.removeEventListener('click',handler);
      }
    });
  },100);
}

function saveOrg(){
  requireAdminAuth('btn-add-samt',()=>{
    saveCurrentToAllData();
    syncAllToSheets();
  });
}

function markDirty(n){dirtySet.add(String(n));}
async function syncAllToSheets(){
  const targets=[];state.forEach(dist=>dist.samters.forEach(s=>{if(dirtySet.size===0||dirtySet.has(String(s.num)))targets.push({dist,samter:s});}));
  if(!targets.length){toast('변경 내용 없음','ok');return;}
  toast('저장 중… (0/'+targets.length+')','ok');let done=0,fail=0;
  for(const{dist,samter}of targets){
    try{await apiCall({action:'saveSamter',year:currentYear,samter:samter.num,district:dist.name,keeper:samter.keeper,members:samter.rows.flat().filter(Boolean)});done++;toast('저장 중… ('+done+'/'+targets.length+')','ok');}
    catch(e){fail++;toast(samter.num+'샘터 오류: '+e.message,'err');}
    await new Promise(r=>setTimeout(r,300));
  }
  dirtySet.clear();
  toast(fail===0?'저장 완료 ('+done+'샘터) ✓':'완료 '+done+' / 실패 '+fail,fail?'err':'ok');

  // 교인 명부 cellGroup 자동 업데이트
  if(fail===0){
    await syncCellGroups();
    toast('저장 완료 ✓','ok');
    await refreshData();
  }
}

// 시트에서 최신 데이터 다시 불러오기
async function refreshData(){
  const y=currentYear;
  try{
    toast('데이터 새로고침 중…','ok');
    const res=await apiCall({action:'getOrg',year:y});
    if(res&&res.districts&&Object.keys(res.districts).length>0){
      const c=cvtOrg(res.districts);
      if(c.length>0){allData[y]=c;loadYear(y);}
    }
    if(typeof loadMemberNames==='function')loadMemberNames();
    if(typeof loadMembersFull==='function')loadMembersFull();
    toast('데이터 새로고침 완료 ✓','ok');
  }catch(e){
    toast('새로고침 실패: '+e.message,'err');
  }
}

// 조직표 → 교인 명부 cellGroup 동기화
// 이름 → 지구-샘터 (예: '1-11', '2-23')
async function syncCellGroups(){
  const cellMap={};
  state.forEach(dist=>{
    const dNum=dist.name.replace(/지구.*$/,'').trim();
    dist.samters.forEach(samter=>{
      const code=dNum+'-'+samter.num;
      if(samter.keeper) cellMap[samter.keeper]=code;
      samter.rows.flat().filter(Boolean).forEach(m=>{cellMap[m]=code;});
    });
  });
  if(Object.keys(cellMap).length===0) return;

  toast('교인 명부 업데이트 중…','ok');
  try{
    // 데이터가 크므로 POST 방식 사용
    const data={action:'updateCellGroups',sheetId:MEMBER_SHEET_ID,cellMap};
    const res=await fetchPost(data);
    if(res&&res.updated>0){
      toast('교인 명부 셀그룹 '+res.updated+'명 업데이트 ✓','ok');
    } else if(res&&res.updated===0){
      toast('교인 명부: 일치하는 이름 없음','ok');
    }
    if(res&&res.notFound&&res.notFound.length>0){
      console.log('명부 미발견:', res.notFound.slice(0,10).join(', '));
    }
  }catch(e){
    console.log('cellGroup 업데이트 실패:', e.message);
    toast('교인 명부 업데이트 실패: '+e.message,'err');
  }
}

// POST 방식 API 호출 (대용량 데이터용)
async function fetchPost(data){
  try{
    const res=await fetch(API_URL,{
      method:'POST',
      mode:'no-cors',
      headers:{'Content-Type':'text/plain'},
      body:JSON.stringify(data)
    });
    // no-cors는 응답을 읽을 수 없으므로 성공으로 간주
    return {updated:-1};
  }catch(e){
    // fetch 실패 시 JSONP로 시도 (데이터를 분할)
    const entries=Object.entries(data.cellMap);
    const chunk=entries.slice(0,50); // 50명씩
    const smallMap=Object.fromEntries(chunk);
    const res=await apiCall({...data,cellMap:smallMap});
    return res;
  }
}

function addDistrict(){
  requireAdminAuth('btn-add-samt',()=>{
    const n=state.length+1;
    state.push({id:Date.now(),name:n+'지구',samters:[]});
    render();toast(n+'지구 추가됨','ok');
  });
}
function toggleDp(){
  const b=document.getElementById('dpb');
  // 이미 열려있으면 닫기
  if(!b.classList.contains('hidden')){b.classList.add('hidden');return;}
  requireAdminAuth('btn-add-samt',()=>{
    b.classList.remove('hidden');
    document.getElementById('si').value='';
    document.getElementById('dp-err').textContent='';
    setTimeout(()=>document.getElementById('si').focus(),40);
  });
}
function closeDp(){document.getElementById('dpb').classList.add('hidden');}
function doAddSamter(){
  const val=document.getElementById('si').value.trim();
  const err=document.getElementById('dp-err');
  if(!val||isNaN(Number(val))||val.length<2){err.textContent='숫자를 입력하세요 (예: 114 → 1지구 14샘터)';return;}
  // 첫자리=지구, 나머지=샘터번호
  const dNum=parseInt(val[0]);
  const sNum=val.slice(1);  // 114 → '14'
  if(!sNum||isNaN(Number(sNum))){err.textContent='올바른 번호를 입력하세요 (예: 114)';return;}
  const dist=state.find(d=>d.name===dNum+'지구');
  if(!dist){err.textContent=dNum+'지구가 없습니다.';return;}
  if(dist.samters.find(s=>s.num===sNum)){err.textContent=sNum+'샘터가 이미 있습니다.';return;}
  const ns={id:nextSid++,num:sNum,keeper:'',rows:[['','','','','','','','','','']]};
  const idx=dist.samters.findIndex(s=>parseInt(s.num)>parseInt(sNum));
  if(idx===-1)dist.samters.push(ns);else dist.samters.splice(idx,0,ns);
  closeDp();render();
  toast(dNum+'지구 '+sNum+'샘터 추가됨','ok');
}

function render(){
  const tb=document.getElementById('tbody');if(!tb)return;tb.innerHTML='';
  state.forEach((dist,di)=>{
    if(di>0){const tr=document.createElement('tr');tr.className='r-dist-sep';const td=document.createElement('td');td.colSpan=3;tr.appendChild(td);tb.appendChild(tr);}
    const chief=dist.samters[0]?.keeper||'-';
    const hdr=document.createElement('tr');hdr.className='r-dh';
    const tn=document.createElement('td');tn.style.cssText='width:44px;text-align:center;border-right:2px solid rgba(255,255,255,.28)';tn.textContent='샘터';hdr.appendChild(tn);
    const tk=document.createElement('td');tk.style.cssText='width:100px;text-align:center;border-right:2px solid rgba(255,255,255,.28)';tk.textContent='청지기';hdr.appendChild(tk);
    const tt=document.createElement('td');tt.style.cssText='text-align:center;padding:0 12px';
    const ni=document.createElement('input');ni.value=dist.name;ni.style.cssText='background:transparent;border:none;color:#fff;font-weight:700;font-size:.82rem;padding:0;font-family:inherit;width:46px;text-align:center;outline:none';ni.addEventListener('input',()=>{dist.name=ni.value;});tt.appendChild(ni);
    const cs=document.createElement('span');cs.style.cssText='font-size:.78rem;color:rgba(255,255,255,.9)';cs.innerHTML='&nbsp;(지구장:&nbsp;<strong id="chief-'+dist.id+'">'+chief+'</strong>)';tt.appendChild(cs);
    if(!dist.samters.length){const del=document.createElement('button');del.textContent='✕';del.style.cssText='margin-left:10px;background:rgba(255,80,80,.25);color:#fff;border:none;border-radius:50%;width:20px;height:20px;font-size:.65rem;cursor:pointer';del.onclick=e=>{e.stopPropagation();state.splice(state.indexOf(dist),1);render();toast(dist.name+' 삭제됨','ok');};tt.appendChild(del);}
    hdr.appendChild(tt);tb.appendChild(hdr);
    if(!dist.samters.length){const tr=document.createElement('tr');const td=document.createElement('td');td.colSpan=3;td.className='empty-d';td.textContent='＋ 샘터 추가 버튼으로 샘터를 추가하세요';tr.appendChild(td);tb.appendChild(tr);return;}
    dist.samters.forEach((samter,si)=>{
      if(si>0){const sep=document.createElement('tr');sep.className='r-sep';const sd=document.createElement('td');sd.colSpan=3;sep.appendChild(sd);tb.appendChild(sep);}
      const cnt=samter.rows.flat().filter(Boolean).length+(samter.keeper?1:0),rs=samter.rows.length;
      samter.rows.forEach((row,ri)=>{
        const tr=document.createElement('tr');tr.className='r-s';
        if(ri===0){
          const nTd=document.createElement('td');nTd.className='cn';nTd.rowSpan=rs;const nI=document.createElement('input');nI.value=samter.num;nI.placeholder='번호';nI.style.cssText='width:100%;border:none;background:transparent;text-align:center;font-weight:700;font-size:.85rem;color:var(--navy);padding:4px 2px;outline:none;font-family:inherit';nI.addEventListener('input',()=>{samter.num=nI.value;markDirty(nI.value);});nTd.appendChild(nI);tr.appendChild(nTd);
          const kTd=document.createElement('td');kTd.className='ck';kTd.rowSpan=rs;
          // 새로 추가된 샘터(청지기·조원 모두 비어있음)에만 X 취소 버튼 표시
          const isNew=!samter.keeper && samter.rows.flat().filter(Boolean).length===0;
          if(isNew){
            const xBtn=document.createElement('button');
            xBtn.textContent='✕';
            xBtn.title=samter.num+'샘터 취소';
            xBtn.style.cssText='position:absolute;top:2px;right:2px;background:none;border:none;color:#c0392b;font-size:.75rem;cursor:pointer;padding:0;line-height:1';
            xBtn.onclick=()=>{
              dist.samters.splice(dist.samters.indexOf(samter),1);
              render();toast(samter.num+'샘터 취소됨','ok');
            };
            kTd.style.position='relative';
            kTd.appendChild(xBtn);
          }
          const kI=document.createElement('input');kI.value=samter.keeper;kI.placeholder='청지기';kI.id='kp-'+samter.id;kI.style.cssText='width:100%;border:none;background:transparent;text-align:center;font-size:.76rem;padding:2px;display:block;outline:none;font-family:inherit';
          kI.addEventListener('input',()=>{
            samter.keeper=kI.value;
            if(si===0){const el=document.getElementById('chief-'+dist.id);if(el)el.textContent=kI.value||'-';}
            const c2=samter.rows.flat().filter(Boolean).length+(kI.value?1:0);
            const cc=document.getElementById('cc-'+samter.id);
            if(cc)cc.textContent='('+c2+'명)';
            markDirty(samter.num);
            showAutoComplete(kI,samter.num,0,-1);
          });
          kI.addEventListener('blur',()=>{
            setTimeout(()=>document.getElementById('ac-dropdown')?.remove(),200);
          });
          const cc=document.createElement('div');cc.className='ck-count';cc.id='cc-'+samter.id;cc.textContent='('+cnt+'명)';
          kTd.appendChild(kI);kTd.appendChild(cc);tr.appendChild(kTd);
        }
        const cmTd=document.createElement('td');cmTd.className='cm';const g=document.createElement('div');g.className='mg';g.id='g-'+samter.id+'-'+ri;
        row.forEach((v,ci)=>{
          const mc=document.createElement('div');mc.className='mc';const inp=document.createElement('input');inp.value=v;inp.placeholder=(ri*10+ci+1)+'번';
          inp.addEventListener('input',()=>{
            row[ci]=inp.value;
            const c2=samter.rows.flat().filter(Boolean).length+(samter.keeper?1:0);
            const cc=document.getElementById('cc-'+samter.id);
            if(cc)cc.textContent='('+c2+'명)';
            updateStat();markDirty(samter.num);
            // 자동완성
            showAutoComplete(inp,samter.num,ri,ci);
          });
          inp.addEventListener('blur',()=>{
            setTimeout(()=>document.getElementById('ac-dropdown')?.remove(),200);
          });
          inp.addEventListener('keydown',e=>{if(e.key!=='Enter')return;e.preventDefault();if(ci<9){g.querySelectorAll('input')[ci+1]?.focus();}else{const nri=ri+1;if(nri>=samter.rows.length){samter.rows.push(['','','','','','','','','','']);render();setTimeout(()=>document.getElementById('g-'+samter.id+'-'+nri)?.querySelectorAll('input')[0]?.focus(),20);}else{document.getElementById('g-'+samter.id+'-'+nri)?.querySelectorAll('input')[0]?.focus();}}});
          mc.appendChild(inp);g.appendChild(mc);
        });
        cmTd.appendChild(g);tr.appendChild(cmTd);tb.appendChild(tr);
      });
    });
  });
  updateStat();
}
function updateStat(){const d=state.length,s=state.reduce((a,ds)=>a+ds.samters.length,0);const el=document.getElementById('stat');if(el)el.textContent=currentYear+'년 · '+d+'지구 · '+s+'샘터';}

function getSamterByNum(n){for(const d of state){const s=d.samters.find(s=>s.num===String(n));if(s)return s;}return null;}
function getDistrictChief(n){for(const d of state){if(d.samters.find(s=>s.num===String(n)))return d.samters[0]?.keeper||'-';}return '-';}
function getMemberList(n,mon){const s=getSamterByNum(n);if(!s)return[];const m=s.rows.flat().filter(Boolean);const all=(s.keeper&&!m.includes(s.keeper))?[s.keeper,...m]:m;return mon?all.filter(x=>isActiveMember(x,currentYear,mon)):all;}
function buildSamterOptions(){return'<option value="">-- 샘터 선택 --</option>'+state.flatMap(d=>d.samters.map(s=>'<option value="'+s.num+'">'+s.num+'샘터 ('+s.keeper+')</option>')).join('');}

function toggleExport(){
  const expb=document.getElementById('expb');
  // innerHTML 대신 DOM으로 생성 (따옴표 문제 방지)
  const items=[
    ['gdocs','📄','조직표 출력'],
    ['addressBook','📇','샘터별 주소록'],
    ['monthly','📋','월 샘터보고서'],
    ['yearly','📅','샘터별 출석 상황'],
    ['monthlyAll','📊','월 전체 보고서'],
  ];
  expb.innerHTML='';
  items.forEach(([t,icon,label])=>{
    const d=document.createElement('div');
    d.className='export-item';
    d.innerHTML='<span class="ei-icon">'+icon+'</span> '+label;
    d.onclick=()=>doExport(t);
    expb.appendChild(d);
  });
  expb.classList.toggle('hidden');
}
function closeExport(){const b=document.getElementById('expb');if(b)b.classList.add('hidden');}
const KEEPER_MENUS=['monthly','monthlyAll','yearly'];
const KEEPER_PW='1424';

function doExport(t){
  closeExport();
  if(KEEPER_MENUS.includes(t)){
    openKeeperAuth(t);
  } else if(t==='gdocs'){
    exportToGoogleDocs();
  } else if(t==='addressBook'){
    openAddressBook();
  }
}

function openKeeperAuth(target){
  const labels={'monthly':'월 샘터보고서','monthlyAll':'월 전체 보고서','yearly':'샘터별 출석 상황'};
  openFullModal(
    '<div style="background:#fff;border-radius:12px;width:100%;max-width:320px;padding:28px 24px 24px;position:relative;margin:auto">'
    +'<button onclick="closeFullModal()" style="position:absolute;top:14px;right:16px;background:#f0f0f0;border:none;border-radius:50%;width:28px;height:28px;font-size:.8rem;cursor:pointer">✕</button>'
    +'<div style="font-family:Nanum Myeongjo,serif;font-size:1rem;color:#1a2744;font-weight:800;margin-bottom:6px">🔒 청지기 전용</div>'
    +'<div style="font-size:.78rem;color:#888;margin-bottom:16px;line-height:1.6">'+labels[target]+(target==='yearly'?'은 ':'는 ')+'청지기 전용 메뉴입니다.<br>비밀번호를 입력하세요.</div>'
    +'<input type="password" id="keeper-pw" data-target="'+target+'" placeholder="비밀번호" maxlength="4"'
    +' style="width:100%;padding:11px 14px;border:2px solid #e0e0e0;border-radius:8px;font-size:1.1rem;text-align:center;letter-spacing:.25em;outline:none;margin-bottom:6px;font-family:inherit">'
    +'<div id="keeper-pw-err" style="font-size:.72rem;color:#c0392b;min-height:16px;text-align:center;margin-bottom:12px"></div>'
    +'<div style="display:flex;gap:8px">'
    +'<button onclick="closeFullModal()" style="flex:1;padding:10px;border-radius:7px;font-size:.82rem;font-weight:600;background:#f0f0f0;color:#555;border:none;cursor:pointer">취소</button>'
    +'<button onclick="confirmKeeperAuth()" style="flex:1;padding:10px;border-radius:7px;font-size:.82rem;font-weight:600;background:#1a2744;color:#fff;border:none;cursor:pointer">확인</button>'
    +'</div>'
    +'</div>'
  );
  setTimeout(()=>{
    const inp=document.getElementById('keeper-pw');
    if(inp){
      inp.focus();
      inp.addEventListener('keydown',e=>{
        if(e.key==='Enter') confirmKeeperAuth();
        if(e.key==='Escape') closeFullModal();
      });
    }
  },80);
}

function confirmKeeperAuth(){
  const inp=document.getElementById('keeper-pw');
  const target=inp?.dataset.target||'';
  const pw=(inp?.value||'').trim();
  const err=document.getElementById('keeper-pw-err');
  if(pw!==KEEPER_PW){
    if(err) err.textContent='비밀번호가 틀렸습니다.';
    if(inp){inp.value='';inp.focus();}
    return;
  }
  closeFullModal();
  if(target==='monthly')     openMonthlyModal();
  if(target==='monthlyAll')  openMonthlyAllModal();
  if(target==='yearly')      openYearlyModal();
}

function exportToGoogleDocs(){
  saveCurrentToAllData();
  const total=state.reduce((a,d)=>a+d.samters.reduce((b,s)=>b+s.rows.flat().filter(Boolean).length+(s.keeper?1:0),0),0);
  const totalS=state.reduce((a,d)=>a+d.samters.length,0);
  let rows='';
  state.forEach((dist,di)=>{
    const chief=dist.samters[0]?.keeper||'-';
    rows+='<tr><td style="background:#e8eef7;color:#111;font-weight:700;font-size:12px;padding:5px 6px;border:1px solid #bbb;white-space:nowrap;text-align:center">샘터</td><td style="background:#e8eef7;color:#111;font-weight:700;font-size:12px;padding:5px 6px;border:1px solid #bbb;white-space:nowrap;text-align:center">청지기</td><td colspan="10" style="background:#e8eef7;color:#111;font-weight:700;font-size:12px;padding:5px 10px;border:1px solid #bbb;white-space:nowrap;text-align:center">'+dist.name+'&nbsp;&nbsp;(지구장: '+chief+')</td></tr>';
    dist.samters.forEach(s=>{
      const members=s.rows.flat().filter(Boolean),cnt=members.length+(s.keeper?1:0),rCount=Math.ceil(Math.max(members.length,1)/10);
      for(let r=0;r<Math.max(members.length,1);r+=10){
        const chunk=members.slice(r,r+10);while(chunk.length<10)chunk.push('');
        rows+='<tr>';
        if(r===0){rows+='<td rowspan="'+rCount+'" style="border:1px solid #bbb;padding:3px 5px;text-align:center;font-weight:700;font-size:12px;background:#e8eef7;vertical-align:middle;white-space:nowrap">'+s.num+'</td><td rowspan="'+rCount+'" style="border:1px solid #bbb;padding:3px 6px;text-align:center;font-size:11px;background:#f2f5fa;vertical-align:middle;white-space:nowrap">'+s.keeper+'<br><span style="color:#3a5a8c;font-size:10px">('+cnt+'명)</span></td>';}
        chunk.forEach(n=>{rows+='<td style="border:1px solid #ddd;padding:3px 4px;font-size:11px;white-space:nowrap;width:7%">'+(n||'&nbsp;')+'</td>';});
        rows+='</tr>';
      }
      rows+='<tr><td colspan="12" style="height:2px;background:#d0daea;border:none;padding:0"></td></tr>';
    });
    if(di<state.length-1)rows+='<tr><td colspan="12" style="height:5px;background:#ece8e0;border:none;padding:0"></td></tr>';
  });
  const html='<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"><title>시카고 언약 장로교회 '+currentYear+'년 샘터 조직표</title>'
    +'<style>'
    +'*{box-sizing:border-box;margin:0;padding:0}'
    +'body{font-family:"Noto Sans KR","Malgun Gothic",sans-serif;padding:8px 10px;font-size:10px;color:#111}'
    +'h1{font-family:"Nanum Myeongjo",serif;font-size:14px;color:#1a2744;text-align:center;font-weight:800;margin-bottom:1px}'
    +'.sub{text-align:center;font-size:9.5px;color:#666;margin-bottom:6px}'
    +'table{border-collapse:collapse;width:100%;table-layout:fixed}'
    +'td{word-break:keep-all;font-size:10px}'
    +'.btn{display:inline-block;margin:0 5px 0 0;padding:5px 14px;background:#1a2744;color:#fff;border:none;border-radius:4px;font-size:11px;cursor:pointer;font-family:inherit}'
    +'@media print{'
    +'.no-print{display:none!important}'
    +'body{padding:4px 6px;font-size:9px}'
    +'td{font-size:9px!important}'
    +'@page{size:legal portrait;margin:6mm}'
    +'}'
    +'</style>'
    +'</head><body>'
    +'<h1>시카고 언약 장로교회 '+currentYear+'년 샘터 조직표</h1>'
    +'<p class="sub">'+state.length+'지구 &middot; '+totalS+'샘터 &middot; 총 '+total+'명</p>'
    +'<div class="no-print" style="display:flex;justify-content:flex-end;gap:8px;margin-bottom:10px">'
    +'<button class="btn" id="gsheet-btn" style="background:#0f9d58">📊 구글시트 출력</button>'
    +'<button class="btn" onclick="window.print()" style="background:#1a2744">🖨 인쇄</button>'
    +'<button class="btn" onclick="window.close()" style="background:#888">✕ 닫기</button>'
    +'</div>'
    +'<div id="tw"><table><tbody>'+rows+'</tbody></table></div>'
    +'</body></html>';
  const w=window.open('','_blank');if(!w){toast('팝업 차단됨','err');return;}
  w.document.write(html);w.document.close();toast('조직표 출력 창이 열렸습니다','ok');

  // 구글시트 출력 버튼 — 메인 창에서 직접 처리 (window.opener 의존 제거)
  setTimeout(()=>{
    const btn=w.document.getElementById('gsheet-btn');
    if(btn){
      btn.addEventListener('click', async ()=>{
        btn.disabled=true; btn.textContent='⏳ 생성 중...';

        // 클릭 즉시 빈 팝업 먼저 열기 (팝업 차단 우회)
        const pw=window.open('','_blank');
        if(pw){
          pw.document.write('<!DOCTYPE html><html><head><meta charset="UTF-8"><title>생성 중...</title>'
            +'<style>body{font-family:"Noto Sans KR",sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;color:#666}</style>'
            +'</head><body><div>⏳ Google Sheets 생성 중... 잠시만 기다려 주세요.</div></body></html>');
          pw.document.close();
        }

        try{
          const res=await apiCall({action:'exportOrgToSheet',year:currentYear}, 60000);
          toast('Google Sheets에 출력 완료 ✓','ok');

          if(res&&res.sheetId&&res.gid!==undefined){
            const embedUrl='https://docs.google.com/spreadsheets/d/'+res.sheetId+'/edit?gid='+res.gid+'&rm=minimal';
            const fullUrl='https://docs.google.com/spreadsheets/d/'+res.sheetId+'/edit#gid='+res.gid;

            if(pw && !pw.closed){
              pw.document.open();
              pw.document.write(
                '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Google Sheets 출력 — '+currentYear+'년 조직표</title>'
                +'<style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:"Noto Sans KR",sans-serif}'
                +'.bar{display:flex;justify-content:flex-end;gap:8px;padding:10px 14px;background:#f5f3ee;border-bottom:1px solid #ddd}'
                +'.btn{padding:7px 16px;border:none;border-radius:5px;font-size:.85rem;cursor:pointer;font-family:inherit}'
                +'.btn-open{background:#0f9d58;color:#fff}'
                +'.btn-close{background:#888;color:#fff}'
                +'iframe{width:100%;height:calc(100vh - 50px);border:none;display:block}'
                +'</style></head><body>'
                +'<div class="bar">'
                +'<button class="btn btn-open" id="openBtn">🔗 Sheets에서 직접 열기</button>'
                +'<button class="btn btn-close" onclick="window.close()">✕ 닫기</button>'
                +'</div>'
                +'<iframe src="'+embedUrl+'"></iframe>'
                +'<script>document.getElementById("openBtn").onclick=function(){window.open("'+fullUrl+'","_blank");};<\/script>'
                +'</body></html>'
              );
              pw.document.close();
            } else {
              if(confirm('팝업이 차단되어 미리보기를 열 수 없습니다.\n새 탭에서 Google Sheets를 여시겠습니까?')){
                window.open(fullUrl,'_blank');
              }
            }
          }
        }catch(e){
          toast('Sheets 출력 실패: '+e.message,'err');
          if(pw && !pw.closed) pw.close();
          alert('Sheets 출력 실패: '+e.message);
        }finally{
          btn.disabled=false; btn.textContent='📊 구글시트 출력';
        }
      });
    }
  },200);
}

function openMonthlyModal(){
  const mOpts=[1,2,3,4,5,6,7,8,9,10,11,12].map(m=>'<option value="'+m+'">'+m+'월</option>').join('');
  openFullModal('<div style="background:#fff;border-radius:12px;width:100%;max-width:780px;padding:28px 24px 24px;position:relative;margin:auto"><button onclick="closeFullModal()" style="position:absolute;top:14px;right:16px;background:#f0f0f0;border:none;border-radius:50%;width:28px;height:28px;font-size:.8rem;cursor:pointer">✕</button><h2 style="font-family:\'Nanum Myeongjo\',serif;font-size:1.05rem;color:#1a2744;font-weight:800;margin-bottom:16px">📋 월 샘터 보고서</h2><div style="display:flex;gap:10px;margin-bottom:16px;flex-wrap:wrap;align-items:center"><select id="mr-samter" onchange="checkMonthlyExists()" style="padding:7px 10px;border:1.5px solid #ddd;border-radius:6px;font-size:.85rem;font-family:inherit">'+buildSamterOptions()+'</select><select id="mr-month" onchange="checkMonthlyExists()" style="padding:7px 10px;border:1.5px solid #ddd;border-radius:6px;font-size:.85rem;font-family:inherit">'+mOpts+'</select><input id="mr-date" type="text" style="display:none"><input id="mr-place" type="text" style="display:none"></div><div id="monthly-form-body"></div><div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap"><button id="monthly-save-btn" onclick="saveMonthlyData()" style="padding:9px 20px;background:#2d6a4f;color:#fff;border:none;border-radius:7px;font-size:.82rem;font-weight:600;cursor:pointer">💾 저장</button><button onclick="printMonthlyReport()" style="padding:9px 20px;background:#1a2744;color:#fff;border:none;border-radius:7px;font-size:.82rem;font-weight:600;cursor:pointer">🖨 인쇄</button><button onclick="closeFullModal()" style="padding:9px 16px;background:#f0f0f0;color:#555;border:none;border-radius:7px;font-size:.82rem;cursor:pointer">닫기</button></div></div>');
  document.getElementById('mr-month').value=new Date().getMonth()+1;
  checkMonthlyExists();
}

// 샘터/월 선택 시 저장기록 확인 — 없으면 작성 여부 확인 모달
async function checkMonthlyExists(){
  const sNum=document.getElementById('mr-samter')?.value;
  const mon=document.getElementById('mr-month')?.value;
  const body=document.getElementById('monthly-form-body');
  if(!sNum||!mon||!body) return;

  if(!attData[currentYear]) attData[currentYear]={};

  // 이미 캐시에 있으면 바로 표시 (네트워크 요청 없음)
  if(attData[currentYear][sNum] && attData[currentYear][sNum][mon]!==undefined && attData[currentYear][sNum][mon]!==null){
    renderMonthlyForm();
    return;
  }

  body.innerHTML=loadingHTML('확인 중...');
  let exists=false;
  try{
    const res=await apiCall({action:'checkAttExists',year:currentYear,samter:sNum,month:mon});
    exists=!!(res && res.exists);
  }catch(e){
    exists=false;
  }

  if(exists){
    try{
      const full=await apiCall({action:'getAtt',year:currentYear,samter:sNum,month:mon});
      if(!attData[currentYear][sNum]) attData[currentYear][sNum]={};
      attData[currentYear][sNum][mon]=full?.data||{};
    }catch(e){
      if(!attData[currentYear][sNum]) attData[currentYear][sNum]={};
      attData[currentYear][sNum][mon]={};
    }
    renderMonthlyForm();
  } else {
    body.innerHTML=
      '<div style="text-align:center;padding:36px 20px">'
      +'<div style="font-size:.9rem;color:#444;margin-bottom:20px;line-height:1.6">'+'<strong>'+mon+'월 보고서를 작성하시겠습니까?</strong></div>'
      +'<div style="display:flex;gap:10px;justify-content:center">'
      +'<button onclick="declineMonthlyCreate()" style="padding:9px 22px;background:#f0f0f0;color:#555;border:none;border-radius:7px;font-size:.85rem;cursor:pointer">아니요</button>'
      +'<button onclick="renderMonthlyForm()" style="padding:9px 22px;background:#1a2744;color:#fff;border:none;border-radius:7px;font-size:.85rem;font-weight:600;cursor:pointer">네</button>'
      +'</div></div>';
  }
}

function declineMonthlyCreate(){
  const body=document.getElementById('monthly-form-body');
  if(body) body.innerHTML='<p style="color:#888;padding:30px;text-align:center">샘터와 월을 선택하세요.</p>';
}

// 출결 토글 버튼 클릭
function toggleAtt(btn){
  const cur=btn.dataset.val||'O';
  const next=cur==='O'?'X':'O';
  btn.dataset.val=next;
  btn.textContent=next;
  if(next==='X'){
    btn.style.border='1.5px solid #c0392b';
    btn.style.background='#fff0f0';
    btn.style.color='#c0392b';
  } else {
    btn.style.border='1.5px solid #2d6a4f';
    btn.style.background='#f0fff4';
    btn.style.color='#2d6a4f';
  }
  // 출석/결석 카운트 업데이트
  const body=document.getElementById('monthly-form-body');
  if(!body)return;
  const btns=[...body.querySelectorAll('.att-sel')];
  const attCnt=btns.filter(b=>b.dataset.val==='O').length;
  const tot=btns.length;
  const cc=document.getElementById('att-count-cell');
  const rc=document.getElementById('att-rate-cell');
  if(cc)cc.textContent=attCnt+'명';
  if(rc)rc.textContent=(tot>0?Math.round(attCnt/tot*100):0)+'%';
}

function renderMonthlyForm(){
  const sNum=document.getElementById('mr-samter')?.value,mon=document.getElementById('mr-month')?.value,body=document.getElementById('monthly-form-body');
  if(!sNum||!body)return;
  const members=getMemberList(sNum,mon),samter=getSamterByNum(sNum);
  if(!members.length){body.innerHTML='<p style="color:#888">조원이 없습니다.</p>';return;}

  if(!attData[currentYear]) attData[currentYear]={};
  if(!attData[currentYear][sNum]) attData[currentYear][sNum]={};

  const saved=attData[currentYear]?.[sNum]?.[mon]||{};
  // 모임일시/장소 — 항상 해당 월 값으로 갱신 (없으면 빈칸)
  const dateInp=document.getElementById('mr-date'),placeInp=document.getElementById('mr-place');
  if(dateInp)  dateInp.value  = saved['_date']  || '';
  if(placeInp) placeInp.value = saved['_place'] || '';
  const attCount=members.filter(m=>saved.hasOwnProperty(m)?saved[m]==='O':true).length;
  const total=members.length,rate=total>0?Math.round(attCount/total*100):0,half=Math.ceil(members.length/2);
  function mkRows(list,off){return list.map((name,i)=>{
    const v=saved.hasOwnProperty(name)?saved[name]:'O';
    const isX=v==='X';
    const btnStyle=isX
      ?'width:36px;height:26px;border:1.5px solid #c0392b;border-radius:4px;background:#fff0f0;color:#c0392b;font-weight:700;font-size:.85rem;cursor:pointer;font-family:inherit'
      :'width:36px;height:26px;border:1.5px solid #2d6a4f;border-radius:4px;background:#f0fff4;color:#2d6a4f;font-weight:700;font-size:.85rem;cursor:pointer;font-family:inherit';
    return'<div style="display:grid;grid-template-columns:42px 0.5fr 44px 1.5fr;border-bottom:.5px solid #eee">'
      +'<span style="padding:4px;text-align:center;font-size:.75rem;border-right:1px solid #eee">'+(off+i+1)+'</span>'
      +'<span style="padding:4px 6px;font-size:.78rem;border-right:1px solid #eee">'+name+'</span>'
      +'<span style="padding:3px;text-align:center;border-right:1px solid #eee">'
      +'<button data-member="'+name+'" class="att-sel" data-val="'+v+'" style="'+btnStyle+'" onclick="toggleAtt(this)">'+(isX?'X':'O')+'</button>'
      +'</span>'
      +'<span style="padding:2px 4px"><input type="text" data-reason="'+name+'" class="att-reason" value="'+(saved[name+'_reason']||'')+'" style="border:none;width:100%;font-size:.74rem;font-family:inherit;outline:none"></span>'
      +'</div>';
  }).join('');}
  const VAL='padding:6px 10px;border:1px solid #b8c8e0;font-weight:700;color:#c0392b';
  const LBL='padding:6px 10px;border:1px solid #b8c8e0;color:#555;font-weight:600';
  body.innerHTML='<div style="border:1.5px solid #1a2744;border-radius:4px;overflow:hidden;margin-bottom:10px"><table style="width:100%;border-collapse:collapse;background:#e8edf7"><tr style="font-size:.77rem"><td style="'+LBL+'">샘터</td><td style="'+VAL+'">'+sNum+'</td><td style="'+LBL+'">청지기</td><td style="'+VAL+'">'+(samter?.keeper||'')+'</td><td style="'+LBL+'">지구장</td><td style="'+VAL+'">'+getDistrictChief(sNum)+'</td><td style="'+LBL+'">총원</td><td style="'+VAL+'">'+total+'명</td><td style="'+LBL+'">참석</td><td id="att-count-cell" style="'+VAL+';color:#2d6a4f">'+attCount+'명</td><td style="'+LBL+'">출석률</td><td id="att-rate-cell" style="'+VAL+';color:#3a5a8c">'+rate+'%</td></tr></table><div style="display:grid;grid-template-columns:1fr 1fr;border-top:1px solid #ddd"><div><div style="display:grid;grid-template-columns:42px 0.5fr 44px 1.5fr;background:#3a5a8c;color:#fff;font-size:.73rem"><span style="padding:5px;text-align:center;border-right:1px solid rgba(255,255,255,.2)">번호</span><span style="padding:5px;text-align:center;border-right:1px solid rgba(255,255,255,.2)">성명</span><span style="padding:5px;text-align:center;border-right:1px solid rgba(255,255,255,.2)">출결</span><span style="padding:5px;text-align:center">결석사유</span></div>'+mkRows(members.slice(0,half),0)+'</div><div style="border-left:1px solid #ddd"><div style="display:grid;grid-template-columns:42px 0.5fr 44px 1.5fr;background:#3a5a8c;color:#fff;font-size:.73rem"><span style="padding:5px;text-align:center;border-right:1px solid rgba(255,255,255,.2)">번호</span><span style="padding:5px;text-align:center;border-right:1px solid rgba(255,255,255,.2)">성명</span><span style="padding:5px;text-align:center;border-right:1px solid rgba(255,255,255,.2)">출결</span><span style="padding:5px;text-align:center">결석사유</span></div>'+mkRows(members.slice(half),half)+'</div></div><table style="width:100%;border-collapse:collapse"><tr><td style="border:1px solid #ddd;padding:5px 8px;background:#f0f3f8;font-size:.75rem;font-weight:600;width:70px">새교우</td><td style="border:1px solid #ddd;padding:5px"><input id="mr-new" type="text" style="border:none;width:100%;font-family:inherit;font-size:.75rem;outline:none" value="'+(saved['_new']||'')+'"></td></tr><tr><td style="border:1px solid #ddd;padding:5px 8px;background:#f0f3f8;font-size:.75rem;font-weight:600">보고사항</td><td style="border:1px solid #ddd;padding:5px"><input id="mr-report" type="text" style="border:none;width:100%;font-family:inherit;font-size:.75rem;outline:none" value="'+(saved['_report']||'')+'"></td></tr><tr><td style="border:1px solid #ddd;padding:5px 8px;background:#f0f3f8;font-size:.75rem;font-weight:600">건의사항</td><td style="border:1px solid #ddd;padding:5px"><input id="mr-suggest" type="text" style="border:none;width:100%;font-family:inherit;font-size:.75rem;outline:none" value="'+(saved['_suggest']||'')+'"></td></tr></table></div>';
  // 카운트 업데이트는 toggleAtt()에서 처리
}
async function saveMonthlyData(){
  const sNum=document.getElementById('mr-samter')?.value,mon=document.getElementById('mr-month')?.value;
  if(!sNum||!mon){toast('샘터와 월을 선택하세요','err');return;}
  const saveBtn=document.getElementById('monthly-save-btn');
  if(saveBtn){saveBtn.disabled=true;saveBtn.textContent='⏳ 저장 중...';}
  const rec={};
  document.querySelectorAll('.att-sel').forEach(b=>{rec[b.dataset.member]=b.dataset.val||'O';});
  document.querySelectorAll('.att-reason').forEach(i=>{if(i.value)rec[i.dataset.reason+'_reason']=i.value;});
  rec['_new']=document.getElementById('mr-new')?.value||'';
  rec['_report']=document.getElementById('mr-report')?.value||'';
  rec['_suggest']=document.getElementById('mr-suggest')?.value||'';
  rec['_date']=document.getElementById('mr-date')?.value||'';
  rec['_place']=document.getElementById('mr-place')?.value||'';
  if(!attData[currentYear])attData[currentYear]={};if(!attData[currentYear][sNum])attData[currentYear][sNum]={};attData[currentYear][sNum][mon]=rec;
  try{localStorage.setItem(ATT_KEY,JSON.stringify(attData));}catch(e){}

  toast('수정된 보고서를 저장 중에 있습니다...','ok');
  try{
    await apiCall({action:'saveAtt',year:currentYear,samter:sNum,month:mon,record:rec});
    toast(sNum+'샘터 '+mon+'월 저장 완료 ✓','ok');
  }catch(e){
    toast('로컬 저장 완료','ok');
  }
  if(saveBtn){saveBtn.disabled=false;saveBtn.textContent='💾 저장';}
  renderMonthlyForm();
}
function printMonthlyReport(){
  const body=document.getElementById('monthly-form-body');if(!body)return;
  const sNum=document.getElementById('mr-samter').value,mon=document.getElementById('mr-month').value,date=document.getElementById('mr-date').value,place=document.getElementById('mr-place').value;
  const w=window.open('','_blank');w.document.write('<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"><title>'+sNum+'샘터 '+mon+'월 보고서</title><style>body{font-family:"Noto Sans KR",sans-serif;padding:20px;font-size:12px}h2{font-family:"Nanum Myeongjo",serif;color:#1a2744;margin-bottom:8px}@media print{button{display:none}}</style></head><body><h2>'+currentYear+'년 시카고 언약장로교회 말씀의 샘터부 보고서</h2><p style="font-size:11px;color:#888;margin-bottom:8px">모임일시: '+(date||'　　')+' &nbsp; 모임장소: '+(place||'　　')+'</p>'+body.innerHTML+'<p style="font-size:10px;color:#888;margin-top:12px">보고서 제출은 본당 예배실 Lobby 책장위에 있는 각 지구함에 넣어 주세요.</p><script>window.onload=function(){window.print();}<\/script></body></html>');w.document.close();
}

// ── 월 전체 보고서 (지구별 결석자 명단) ─────────────────────────
function openMonthlyAllModal(){
  const mOpts='<option value="">-- 월 선택 --</option>'
    +[1,2,3,4,5,6,7,8,9,10,11,12].map(m=>'<option value="'+m+'">'+m+'월</option>').join('');
  openFullModal(
    '<div style="background:#fff;border-radius:12px;width:100%;max-width:860px;padding:28px 24px 24px;position:relative;margin:auto">'
    +'<button onclick="closeFullModal()" style="position:absolute;top:14px;right:16px;background:#f0f0f0;border:none;border-radius:50%;width:28px;height:28px;font-size:.8rem;cursor:pointer">✕</button>'
    +'<h2 style="font-family:Nanum Myeongjo,serif;font-size:1.05rem;color:#1a2744;font-weight:800;margin-bottom:16px">📊 월 전체 보고서</h2>'
    +'<div style="display:flex;gap:10px;margin-bottom:16px;align-items:center">'
    +'<select id="mar-month" style="padding:7px 10px;border:1.5px solid #ddd;border-radius:6px;font-size:.85rem;font-family:inherit">'+mOpts+'</select>'
    +'<button onclick="loadMonthThenRenderAll()" style="padding:7px 14px;background:#1a2744;color:#fff;border:none;border-radius:6px;font-size:.78rem;cursor:pointer;font-weight:600">조회</button>'
    +'<button onclick="printMonthlyAll()" style="padding:7px 14px;background:#3a5a8c;color:#fff;border:none;border-radius:6px;font-size:.78rem;cursor:pointer">🖨 인쇄</button>'
    +'<button onclick="closeFullModal()" style="padding:7px 12px;background:#f0f0f0;color:#555;border:none;border-radius:6px;font-size:.78rem;cursor:pointer">닫기</button>'
    +'</div>'
    +'<div id="monthly-all-body" style="overflow-y:auto;max-height:60vh">'
    +'<p style="color:#aaa;text-align:center;padding:40px">월을 선택하고 조회 버튼을 누르세요.</p>'
    +'</div>'
    +'</div>'
  );
}

// 선택한 월의 데이터만 가볍게 로드 후 렌더링 (전체 12개월 대신 1개월만)
async function loadMonthThenRenderAll(){
  const mon=document.getElementById('mar-month')?.value;
  const body=document.getElementById('monthly-all-body');
  if(!body) return;
  if(!mon){
    body.innerHTML='<p style="color:#c0392b;text-align:center;padding:30px">월을 먼저 선택하세요.</p>';
    return;
  }
  if(!attData[currentYear]) attData[currentYear]={};

  const allSamters=[];
  state.forEach(dist=>dist.samters.forEach(s=>allSamters.push(s.num)));
  const totalAll=allSamters.length;

  // 해당 월 데이터가 이미 캐시되어 있는 샘터는 제외
  const toLoad=allSamters.filter(sNum=>
    !(attData[currentYear][sNum] && attData[currentYear][sNum][String(mon)]!==undefined)
  ); // null도 캐시로 간주 (미제출 확인 완료)
  const cachedCount=totalAll-toLoad.length;

  if(toLoad.length===0){ renderMonthlyAll(); return; }

  if(body){
    body.innerHTML=
      '<div style="display:flex;flex-direction:column;align-items:center;padding:40px 20px;gap:14px">'
      +'<style>@keyframes spin{to{transform:rotate(360deg)}}@keyframes fadeLoop{0%,100%{opacity:1}50%{opacity:.2}}</style>'
      +'<div style="font-size:.88rem;color:#555;font-weight:600;animation:fadeLoop 1.6s ease-in-out infinite">'+mon+'월 출석 데이터 로드 중...</div>'
      +'<div id="load-progress-text" style="font-size:.78rem;color:#888">'+cachedCount+' / '+totalAll+' 샘터</div>'
      +'<div style="width:220px;height:6px;background:#e8eef7;border-radius:3px;overflow:hidden">'
      +'<div id="load-progress-bar" style="width:'+Math.round(cachedCount/totalAll*100)+'%;height:100%;background:#1a2744;border-radius:3px;transition:width .25s"></div>'
      +'</div>'
      +'</div>';
  }

  let done=cachedCount;
  const updateProgress=()=>{
    done++;
    const pct=Math.round(done/totalAll*100);
    const txt=document.getElementById('load-progress-text');
    const bar=document.getElementById('load-progress-bar');
    if(txt) txt.textContent=done+' / '+totalAll+' 샘터';
    if(bar) bar.style.width=pct+'%';
  };

  // 4개씩 병렬 처리 — 해당 월만 가볍게 조회
  const BATCH=4;
  for(let i=0;i<toLoad.length;i+=BATCH){
    const batch=toLoad.slice(i,i+BATCH);
    await Promise.all(batch.map(async sNum=>{
      try{
        const res=await apiCall({action:'getAtt',year:currentYear,samter:sNum,month:mon});
        if(!attData[currentYear][sNum]) attData[currentYear][sNum]={};
        // null이면 미제출, 데이터 있으면 그대로 저장
        attData[currentYear][sNum][String(mon)] = (res?.data !== null && res?.data !== undefined) ? res.data : null;
      }catch(e){
        if(!attData[currentYear][sNum]) attData[currentYear][sNum]={};
        attData[currentYear][sNum][String(mon)]=null; // 오류도 미제출로 처리
      }
      updateProgress();
    }));
  }
  renderMonthlyAll();
}

function renderMonthlyAll(){
  const mon = document.getElementById('mar-month')?.value;
  const body = document.getElementById('monthly-all-body');
  if(!mon||!body) return;

  let html = '';
  state.forEach(dist => {
    let distHtml = '';
    dist.samters.forEach(s => {
      const members = getMemberList(s.num, mon);
      if(!members.length) return;

      // 해당 월에 저장 기록이 한번도 없으면 미제출로 표시 (로딩 스킵)
      const monthRecord = attData[currentYear]?.[s.num]?.[String(mon)];
      if(monthRecord === undefined || monthRecord === null){
        distHtml += '<tr>'
          +'<td style="border:1px solid #ddd;padding:5px 8px;font-weight:700;text-align:center;background:#f2f5fa;white-space:nowrap">'+s.num+'</td>'
          +'<td style="border:1px solid #ddd;padding:5px 8px;white-space:nowrap">'+s.keeper+'</td>'
          +'<td style="border:1px solid #ddd;padding:5px 8px;text-align:center">'+members.length+'</td>'
          +'<td colspan="4" style="border:1px solid #ddd;padding:5px 8px;text-align:center;color:#aaa;font-size:.82rem;font-style:italic">📭 보고서 미제출</td>'
          +'</tr>';
        return;
      }

      const saved = monthRecord || {};
      // 결석자만 추출
      const absentees = members.filter(m => {
        const v = saved.hasOwnProperty(m) ? saved[m] : 'O';
        return v === 'X';
      });
      const attCount = members.filter(m => (saved.hasOwnProperty(m)?saved[m]:'O')==='O').length;
      const rate = Math.round(attCount/members.length*100);

      // 새교우/보고사항/건의사항 — 결석자 칸 안에 줄바꿈으로 추가
      const extraLines=[];
      if(saved['_new'])     extraLines.push('<div style="margin-top:4px;font-size:.76rem"><strong style="color:#8a6d00">👋 새교우:</strong> '+saved['_new']+'</div>');
      if(saved['_report'])  extraLines.push('<div style="margin-top:2px;font-size:.76rem"><strong style="color:#8a6d00">📢 보고사항:</strong> '+saved['_report']+'</div>');
      if(saved['_suggest']) extraLines.push('<div style="margin-top:2px;font-size:.76rem"><strong style="color:#8a6d00">💡 건의사항:</strong> '+saved['_suggest']+'</div>');

      distHtml += '<tr>'
        +'<td style="border:1px solid #ddd;padding:5px 8px;font-weight:700;text-align:center;background:#f2f5fa;white-space:nowrap">'+s.num+'</td>'
        +'<td style="border:1px solid #ddd;padding:5px 8px;white-space:nowrap">'+s.keeper+'</td>'
        +'<td style="border:1px solid #ddd;padding:5px 8px;text-align:center">'+members.length+'</td>'
        +'<td style="border:1px solid #ddd;padding:5px 8px;text-align:center;color:#2d6a4f;font-weight:700">'+attCount+'</td>'
        +'<td style="border:1px solid #ddd;padding:5px 8px;text-align:center;color:'+(absentees.length>0?'#c0392b':'#2d6a4f')+';font-weight:700">'+absentees.length+'</td>'
        +'<td style="border:1px solid #ddd;padding:5px 8px;text-align:center">'+rate+'%</td>'
        +'<td style="border:1px solid #ddd;padding:5px 8px;font-size:.82rem">'
        +(absentees.length > 0
          ? absentees.map(name => {
              const reason = saved[name+'_reason']||'';
              return '<span style="display:inline-block;margin:1px 4px 1px 0;background:#fff0f0;border:1px solid #f5c6c6;border-radius:3px;padding:1px 6px;font-size:.78rem">'
                +name+(reason?'<span style="color:#888;font-size:.72rem"> ('+reason+')</span>':'')+'</span>';
            }).join('')
          : '<span style="color:#2d6a4f;font-size:.78rem">결석자 없음</span>')
        +extraLines.join('')
        +'</td>'
        +'</tr>';
    });

    if(!distHtml) return;
    const chief = dist.samters[0]?.keeper||'-';
    html += '<div style="margin-bottom:16px">'
      +'<div style="background:#3a5a8c;color:#fff;font-weight:700;font-size:.82rem;padding:7px 12px;border-radius:4px 4px 0 0">'
      +dist.name+'&nbsp;&nbsp;(지구장: '+chief+')'
      +'</div>'
      +'<table style="width:100%;border-collapse:collapse;font-size:.8rem">'
      +'<thead><tr style="background:#e8edf7;font-size:.76rem;color:#1a2744">'
      +'<th style="border:1px solid #ddd;padding:5px 8px;text-align:center">샘터</th>'
      +'<th style="border:1px solid #ddd;padding:5px 8px;text-align:center">청지기</th>'
      +'<th style="border:1px solid #ddd;padding:5px 8px;text-align:center">총원</th>'
      +'<th style="border:1px solid #ddd;padding:5px 8px;text-align:center">출석</th>'
      +'<th style="border:1px solid #ddd;padding:5px 8px;text-align:center">결석</th>'
      +'<th style="border:1px solid #ddd;padding:5px 8px;text-align:center">출석률</th>'
      +'<th style="border:1px solid #ddd;padding:5px 8px;text-align:center">결석자 (사유)</th>'
      +'</tr></thead>'
      +'<tbody>'+distHtml+'</tbody>'
      +'</table>'
      +'</div>';
  });

  if(!html) html = '<p style="color:#888;padding:20px;text-align:center">'+mon+'월 출석 데이터가 없습니다.<br>먼저 월 샘터보고서에서 출석을 입력해 주세요.</p>';
  body.innerHTML = html;
}

function printMonthlyAll(){
  const mon = document.getElementById('mar-month')?.value;
  const body = document.getElementById('monthly-all-body');
  if(!body) return;
  const w = window.open('','_blank');
  w.document.write('<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8">'
    +'<title>'+currentYear+'년 '+mon+'월 전체 보고서</title>'
    +'<style>'
    +'*{box-sizing:border-box}'
    +'body{font-family:"Noto Sans KR",sans-serif;padding:16px;font-size:11px}'
    +'h2{font-family:"Nanum Myeongjo",serif;color:#1a2744;margin-bottom:8px}'
    +'table{width:100%;border-collapse:collapse;margin-bottom:14px}'
    +'td,th{border:1px solid #bbb;padding:4px 7px;font-size:11px}'
    +'.dist-hdr{background:#3a5a8c;color:#fff;font-weight:700;font-size:12px;padding:6px 10px;margin-bottom:0}'
    +'.no-print{display:flex;justify-content:flex-end;gap:8px;margin-bottom:12px}'
    +'.btn{padding:7px 16px;border:none;border-radius:5px;font-size:.85rem;cursor:pointer;font-family:inherit}'
    +'@media print{.no-print{display:none!important}}'
    +'</style>'
    +'</head><body>'
    +'<div class="no-print">'
    +'<button class="btn" onclick="window.print()" style="background:#1a2744;color:#fff">📄 PDF 출력</button>'
    +'<button class="btn" onclick="window.close()" style="background:#888;color:#fff">✕ 닫기</button>'
    +'</div>'
    +'<h2>시카고 언약장로교회 '+currentYear+'년 '+mon+'월 샘터 전체 출석 현황</h2>'
    +body.innerHTML
    +'</body></html>');
  w.document.close();
}


// ── 샘터별 주소록 ─────────────────────────────────────────────────
// 1단계: 샘터 선택 모달
function openAddressBook(){
  const samOpts=buildSamterOptions();
  openFullModal(
    '<div style="background:#fff;border-radius:12px;width:100%;max-width:420px;padding:28px 24px 24px;position:relative;margin:auto">'
    +'<button onclick="closeFullModal()" style="position:absolute;top:14px;right:16px;background:#f0f0f0;border:none;border-radius:50%;width:28px;height:28px;font-size:.8rem;cursor:pointer">✕</button>'
    +'<h2 style="font-family:\'Nanum Myeongjo\',serif;font-size:1.05rem;color:#1a2744;font-weight:800;margin-bottom:16px">📇 샘터별 주소록</h2>'
    +'<div style="font-size:.82rem;color:#666;margin-bottom:14px">주소록을 확인할 샘터를 선택하세요.</div>'
    +'<select id="addr-pick-samter" style="width:100%;padding:9px 12px;border:1.5px solid #ddd;border-radius:6px;font-size:.88rem;font-family:inherit;margin-bottom:16px">'+samOpts+'</select>'
    +'<div style="display:flex;gap:8px;justify-content:flex-end">'
    +'<button onclick="closeFullModal()" style="padding:9px 18px;background:#f0f0f0;color:#555;border:none;border-radius:6px;font-size:.85rem;cursor:pointer">취소</button>'
    +'<button onclick="confirmAddressBookSamter()" style="padding:9px 18px;background:#1a2744;color:#fff;border:none;border-radius:6px;font-size:.85rem;font-weight:600;cursor:pointer">확인</button>'
    +'</div>'
    +'</div>'
  );
}

function confirmAddressBookSamter(){
  const sNum=document.getElementById('addr-pick-samter')?.value;
  if(!sNum){toast('샘터를 선택하세요','err');return;}
  // 지구 코드 찾기
  let code=null,label='';
  for(const dist of state){
    const s=dist.samters.find(s=>s.num===sNum);
    if(s){
      const dNum=dist.name.replace(/지구.*$/,'').trim();
      code=dNum+'-'+sNum;
      label=dist.name+' '+sNum+'샘터 (청지기: '+s.keeper+')';
      break;
    }
  }
  if(!code){toast('샘터 정보를 찾을 수 없습니다','err');return;}
  renderAddressBookFor(code,label);
}

// 2단계: 선택된 샘터의 주소록 표시
async function renderAddressBookFor(code,label){
  openFullModal(
    '<div style="background:#fff;border-radius:12px;width:100%;max-width:600px;padding:28px 24px 24px;position:relative;margin:auto">'
    +'<button onclick="closeFullModal()" style="position:absolute;top:14px;right:16px;background:#f0f0f0;border:none;border-radius:50%;width:28px;height:28px;font-size:.8rem;cursor:pointer">✕</button>'
    +'<h2 style="font-family:\'Nanum Myeongjo\',serif;font-size:1.05rem;color:#1a2744;font-weight:800;margin-bottom:6px">📇 '+label+'</h2>'
    +'<div style="margin-bottom:14px">'
    +'<button onclick="openAddressBook()" style="padding:5px 12px;background:#f0f0f0;color:#555;border:none;border-radius:5px;font-size:.76rem;cursor:pointer">← 다른 샘터 선택</button>'
    +'</div>'
    +'<div id="addr-loading">'+loadingHTML('교인 명부를 불러오는 중...')+'</div>'
    +'<div id="addr-cards" style="display:none"></div>'
    +'</div>'
  );

  const loadingEl=document.getElementById('addr-loading');
  const cardsEl=document.getElementById('addr-cards');
  try{
    // 캐시된 데이터 사용 — 없으면 API 호출
    let members=membersFull;
    if(!members||members.length===0){
      const res=await apiCall({action:'getMembersFull',sheetId:MEMBER_SHEET_ID});
      members=res?.members||[];
      membersFull=members; // 캐시에 저장
      buildTermMap();
    }
    const list=members.filter(m=>m.cellGroup===code&&!(m.terminationDate||m.terminationReason));

    loadingEl.style.display='none';
    cardsEl.style.display='block';

    const groups={};
    groups[code]=list;
    renderAddressCards(groups,code);
  }catch(e){
    loadingEl.innerHTML='<p style="color:#c0392b">교인 명부 로드 실패: '+e.message+'</p>';
  }
}

function renderAddressCards(groups, filterCode){
  const cardsEl=document.getElementById('addr-cards');
  if(!cardsEl)return;

  const codes=filterCode?[filterCode]:Object.keys(groups).sort();
  if(!codes.length || (filterCode && !groups[filterCode])){
    cardsEl.innerHTML='<p style="color:#888;text-align:center;padding:20px">해당 샘터에 등록된 교인이 없습니다.</p>';
    return;
  }

  let html='';
  codes.forEach(code=>{
    const list=groups[code];
    if(!list||!list.length)return;
    // 지구-샘터 표시명 찾기
    const [dNum,sNum]=code.split('-');
    let label=code;
    const dist=state.find(d=>d.name===dNum+'지구');
    const samter=dist?.samters.find(s=>s.num===sNum);
    if(dist&&samter) label=dist.name+' '+samter.num+'샘터 (청지기: '+samter.keeper+')';

    html+='<div style="margin-bottom:18px">'
      +'<div style="background:#3a5a8c;color:#fff;font-weight:700;font-size:.85rem;padding:8px 14px;border-radius:6px 6px 0 0">'+label+' &middot; '+list.length+'명</div>'
      +'<div style="border:1px solid #ddd;border-top:none;border-radius:0 0 6px 6px;padding:10px;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px">';

    list.forEach(m=>{
      const photoHtml=m.photo
        ?'<img src="'+m.photo+'" style="width:48px;height:48px;border-radius:50%;object-fit:cover;flex-shrink:0" onerror="this.style.display=\'none\'">'
        :'<div style="width:48px;height:48px;border-radius:50%;background:#e8eef7;display:flex;align-items:center;justify-content:center;font-size:1.2rem;color:#3a5a8c;flex-shrink:0">👤</div>';

      html+='<div style="display:flex;gap:10px;padding:8px;border:1px solid #eee;border-radius:8px;background:#fafbfc">'
        +photoHtml
        +'<div style="flex:1;min-width:0">'
        +'<div style="font-weight:700;font-size:.88rem;color:#1a2744">'+m.name+'</div>'
        +(m.phone?'<div style="font-size:.78rem;color:#444;margin-top:2px">📞 '+m.phone+'</div>':'')
        +(m.address?'<div style="font-size:.74rem;color:#888;margin-top:2px;word-break:break-word">📍 '+m.address+'</div>':'')
        +'</div></div>';
    });

    html+='</div></div>';
  });

  cardsEl.innerHTML=html||'<p style="color:#888;text-align:center;padding:20px">데이터가 없습니다.</p>';
}

function openYearlyModal(){
  openFullModal('<div style="background:#fff;border-radius:12px;width:100%;max-width:920px;padding:28px 24px 24px;position:relative;margin:auto"><button onclick="closeFullModal()" style="position:absolute;top:14px;right:16px;background:#f0f0f0;border:none;border-radius:50%;width:28px;height:28px;font-size:.8rem;cursor:pointer">✕</button><h2 style="font-family:\'Nanum Myeongjo\',serif;font-size:1.05rem;color:#1a2744;font-weight:800;margin-bottom:16px">📅 샘터별 출석 상황 ('+currentYear+'년)</h2><div style="display:flex;gap:10px;margin-bottom:14px;align-items:center;flex-wrap:wrap"><select id="yr-samter" onchange="loadYearlyThenRender()" style="padding:7px 10px;border:1.5px solid #ddd;border-radius:6px;font-size:.85rem;font-family:inherit">'+buildSamterOptions()+'</select><button onclick="printYearlyReport()" style="padding:7px 14px;background:#1a2744;color:#fff;border:none;border-radius:6px;font-size:.78rem;cursor:pointer">🖨 인쇄</button><button onclick="closeFullModal()" style="padding:7px 12px;background:#f0f0f0;color:#555;border:none;border-radius:6px;font-size:.78rem;cursor:pointer">닫기</button></div><div id="yearly-table-body" style="overflow-x:auto"></div></div>');
  loadYearlyThenRender();
}

// Sheets에서 출석 데이터 로드 후 렌더링 (독립적으로 작동)
async function loadYearlyThenRender(){
  const sNum=document.getElementById('yr-samter')?.value;
  const body=document.getElementById('yearly-table-body');
  if(!sNum||!body) return;

  if(!attData[currentYear]) attData[currentYear]={};

  // 항상 getAllAtt로 전체 월 데이터를 가져옴 (부분 캐시 문제 방지)
  body.innerHTML=loadingHTML('출석 데이터 로드 중...');
  try{
    const res=await apiCall({action:'getAllAtt',year:currentYear,samter:sNum});
    const months=res?.months||{};
    // 기존 캐시에 merge (월별 보고서 데이터 보존)
    if(!attData[currentYear][sNum]) attData[currentYear][sNum]={};
    Object.assign(attData[currentYear][sNum], months);
  }catch(e){
    if(!attData[currentYear][sNum]) attData[currentYear][sNum]={};
  }
  renderYearlyTable();
}
function renderYearlyTable(){
  const sNum=document.getElementById('yr-samter')?.value,body=document.getElementById('yearly-table-body');if(!sNum||!body)return;
  const members=getMemberList(sNum),mL=['1월','2월','3월','4월','5월','6월','7월','8월','9월','10월','11월','12월'];

  // 데이터가 입력된 달 개수 (분모)
  let enteredMonths=0;
  for(let m=1;m<=12;m++){ if(attData[currentYear]?.[sNum]?.[m] || attData[currentYear]?.[sNum]?.[String(m)]) enteredMonths++; }

  let html='<table style="width:100%;border-collapse:collapse;font-size:.75rem;min-width:700px"><thead><tr style="background:#1a2744;color:#fff"><th style="padding:7px 8px;border:1px solid rgba(255,255,255,.2);text-align:left">번호</th><th style="padding:7px 8px;border:1px solid rgba(255,255,255,.2);text-align:left;min-width:90px">성명</th>';
  mL.forEach(m=>{html+='<th style="padding:7px 4px;border:1px solid rgba(255,255,255,.2);text-align:center;min-width:40px">'+m+'</th>';});
  html+='<th style="padding:7px 4px;border:1px solid rgba(255,255,255,.2);text-align:center;min-width:55px">출석달수<br><span style="font-size:.65rem;opacity:.8">('+enteredMonths+'개월중)</span></th><th style="padding:7px 4px;border:1px solid rgba(255,255,255,.2);text-align:center;min-width:44px">출석률</th></tr></thead><tbody>';
  members.forEach((name,idx)=>{
    let attM=0,cells='',myMonths=0;for(let m=1;m<=12;m++){const rec=attData[currentYear]?.[sNum]?.[m]||attData[currentYear]?.[sNum]?.[String(m)];if(rec&&isActiveMember(name,currentYear,m)===false){cells+='<td style="border:1px solid #ddd;text-align:center;color:#bbb;font-size:.65rem">해지</td>';continue;}if(rec)myMonths++;if(!rec){cells+='<td style="border:1px solid #ddd;text-align:center;color:#ccc">-</td>';continue;}const v=rec[name]||'';if(v==='O')attM++;const col=v==='O'?'#2d6a4f':v==='X'?'#c0392b':'#888';cells+='<td style="border:1px solid #ddd;text-align:center;color:'+col+';font-weight:'+(v?'700':'400')+'">'+(v||'·')+'</td>';}
    const rate=myMonths>0?Math.round(attM/myMonths*100):0,rc=rate>=80?'#2d6a4f':rate>=50?'#856404':'#c0392b';
    html+='<tr style="background:'+(idx%2?'#f9fafc':'#fff')+'"><td style="border:1px solid #ddd;padding:5px 6px;text-align:center">'+(idx+1)+'</td><td style="border:1px solid #ddd;padding:5px 8px">'+name+'</td>'+cells+'<td style="border:1px solid #ddd;padding:5px 4px;text-align:center;font-weight:700;color:#1a2744">'+attM+'/'+myMonths+'</td><td style="border:1px solid #ddd;padding:5px 4px;text-align:center;font-weight:700;color:'+rc+'">'+rate+'%</td></tr>';
  });
  html+='<tr style="background:#e8edf7;font-weight:700"><td colspan="2" style="border:1px solid #ddd;padding:5px 6px;text-align:center">월별 참석수</td>';
  for(let m=1;m<=12;m++){const rec=attData[currentYear]?.[sNum]?.[m]||attData[currentYear]?.[sNum]?.[String(m)];if(!rec){html+='<td style="border:1px solid #ddd;text-align:center;color:#bbb">-</td>';continue;}html+='<td style="border:1px solid #ddd;text-align:center">'+members.filter(n=>rec[n]==='O'&&isActiveMember(n,currentYear,m)).length+'</td>';}
  html+='<td colspan="2" style="border:1px solid #ddd"></td></tr></tbody></table>';body.innerHTML=html;
}
function printYearlyReport(){
  const sNum=document.getElementById('yr-samter')?.value,body=document.getElementById('yearly-table-body');if(!body)return;const samter=getSamterByNum(sNum);
  const w=window.open('','_blank');w.document.write('<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"><title>'+sNum+'샘터 년중 출석상황</title><style>body{font-family:"Noto Sans KR",sans-serif;padding:16px;font-size:11px}h2{font-family:"Nanum Myeongjo",serif;color:#1a2744;margin-bottom:8px}table{width:100%;border-collapse:collapse}td,th{border:1px solid #aaa;padding:3px 5px}@media print{button{display:none}}</style></head><body><h2>'+currentYear+'년 시카고 언약장로교회 '+sNum+'샘터 년중 출석 상황</h2><p style="font-size:10px;color:#888;margin-bottom:8px">청지기: '+(samter?.keeper||'')+'</p>'+body.innerHTML+'<script>window.onload=function(){window.print();}<\/script></body></html>');w.document.close();
}

function openFullModal(html){let ov=document.getElementById('full-modal');if(!ov){ov=document.createElement('div');ov.id='full-modal';ov.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:8000;overflow-y:auto;padding:20px;display:flex;justify-content:center;align-items:flex-start';document.body.appendChild(ov);}ov.innerHTML=html;ov.style.display='flex';}
function closeFullModal(){const ov=document.getElementById('full-modal');if(ov)ov.style.display='none';}
let _tt;
function toast(msg,type){const el=document.getElementById('toast');if(!el)return;el.textContent=(type==='ok'?'✓ ':'✕ ')+msg;el.className='show '+(type||'ok');clearTimeout(_tt);_tt=setTimeout(()=>{el.className='';},3500);}
document.addEventListener('click',e=>{if(!document.getElementById('yw')?.contains(e.target))closeYP();if(!document.getElementById('dpw')?.contains(e.target))closeDp();if(!document.getElementById('expw')?.contains(e.target))closeExport();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeYP();closeDp();cancelModal();closeFullModal();}});


// ===== 이메일 발송 명단 편집 =====
function openEmailTargets(){
  requireAdminAuth('btn-email',async()=>{
    const old=document.getElementById('email-overlay');if(old)old.remove();
    const box=document.createElement('div');
    box.id='email-box';
    box.style.cssText='background:#fff;border:1.5px solid #1a2744;border-radius:10px;padding:16px 18px;box-shadow:0 10px 40px rgba(0,0,0,.3);width:92%;max-width:420px;max-height:85vh;overflow:auto';
    const title=document.createElement('div');
    title.style.cssText='font-size:.8rem;font-weight:700;margin-bottom:4px';
    title.textContent='월 전체 보고서 이메일 발송 명단';
    const sub=document.createElement('div');
    sub.style.cssText='font-size:.68rem;color:#888;margin-bottom:8px';
    sub.textContent='이름은 교인 명부의 name과 일치해야 하며, 명부에 이메일이 있어야 발송됩니다.';
    const listEl=document.createElement('div');
    listEl.style.cssText='display:flex;flex-wrap:wrap;gap:5px;margin-bottom:8px';
    listEl.textContent='불러오는 중...';
    const addRow=document.createElement('div');
    addRow.style.cssText='display:flex;gap:6px;margin-bottom:8px';
    const inp=document.createElement('input');
    inp.type='text';inp.placeholder='이름 추가';
    inp.style.cssText='flex:1;padding:6px 8px;border:1.5px solid #ddd;border-radius:6px;font-size:.8rem;font-family:inherit;min-width:0';
    const addBtn=document.createElement('button');
    addBtn.textContent='추가';
    addBtn.style.cssText='padding:6px 10px;background:#1a2744;color:#fff;border:none;border-radius:6px;font-size:.76rem;cursor:pointer;font-family:inherit';
    addRow.appendChild(inp);addRow.appendChild(addBtn);
    const btnRow=document.createElement('div');
    btnRow.style.cssText='display:flex;gap:6px;justify-content:flex-end';
    const saveBtn=document.createElement('button');
    saveBtn.textContent='저장';
    saveBtn.style.cssText='padding:6px 12px;background:#2e7d32;color:#fff;border:none;border-radius:6px;font-size:.76rem;font-weight:600;cursor:pointer;font-family:inherit';
    const closeBtn=document.createElement('button');
    closeBtn.textContent='닫기';
    closeBtn.style.cssText='padding:6px 12px;background:#f0f0f0;color:#555;border:none;border-radius:6px;font-size:.76rem;cursor:pointer;font-family:inherit';
    btnRow.appendChild(saveBtn);btnRow.appendChild(closeBtn);
    box.appendChild(title);box.appendChild(sub);box.appendChild(listEl);box.appendChild(addRow);box.appendChild(btnRow);
    const ov=document.createElement('div');
    ov.id='email-overlay';
    ov.style.cssText='position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center';
    ov.addEventListener('click',e=>{if(e.target===ov)ov.remove();});
    ov.appendChild(box);document.body.appendChild(ov);

    let names=[];
    const draw=()=>{
      listEl.textContent='';
      names.forEach((n,i)=>{
        const chip=document.createElement('span');
        chip.style.cssText='display:inline-flex;align-items:center;gap:4px;background:#eef1f8;border-radius:12px;padding:3px 8px;font-size:.76rem';
        const t=document.createElement('span');t.textContent=n;
        const x=document.createElement('span');x.textContent='×';x.style.cssText='cursor:pointer;color:#c0392b;font-weight:700';
        x.addEventListener('click',()=>{names.splice(i,1);draw();});
        chip.appendChild(t);chip.appendChild(x);listEl.appendChild(chip);
      });
      if(!names.length)listEl.textContent='(명단 없음)';
    };
    const add=()=>{
      const v=inp.value.trim();
      if(!v)return;
      if(names.indexOf(v)<0)names.push(v);
      inp.value='';draw();inp.focus();
    };
    addBtn.addEventListener('click',add);
    inp.addEventListener('keydown',e=>{if(e.key==='Enter')add();});
    closeBtn.addEventListener('click',()=>ov.remove());
    saveBtn.addEventListener('click',async()=>{
      saveBtn.disabled=true;saveBtn.textContent='저장 중...';
      try{
        const r=await apiCall({action:'saveEmailTargets',names:names});
        toast('이메일 발송 명단 저장 완료 ('+(r&&r.saved!=null?r.saved:names.length)+'명) ✓','ok');
        ov.remove();
      }catch(e){
        toast('저장 실패: '+e.message,'err');
        saveBtn.disabled=false;saveBtn.textContent='저장';
      }
    });
    try{
      const res=await apiCall({action:'getEmailTargets'});
      names=(res&&res.names)||[];
    }catch(e){
      toast('명단 불러오기 실패: '+e.message,'err');
    }
    draw();
  });
}
