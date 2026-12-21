// Jeang Toolkit 회귀 테스트 — node userscripts/tests/test-aio.js
// Playwright(Chromium)로 모의 페이지를 띄우고 스크립트를 document-start에 주입해 모듈별 동작/오탐을 검사.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'jeang-toolkit.user.js'), 'utf8');

const VP = '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">';
const H = (body, head = '') => `<!doctype html><html><head><meta charset="utf-8">${VP}${head}</head><body style="margin:0">${body}</body></html>`;
const LONG = '<p>' + '본문 텍스트 '.repeat(400) + '</p>';

const PAGES = {
  'https://blog.example.com/post': H(`<article id="art">이 글은 복사가 막혀 있는 블로그 본문입니다. 충분히 긴 텍스트가 들어가야 판정이 됩니다. 테스트.</article>
    <div contenteditable id="ed">editor</div>
    <script>document.body.setAttribute('oncontextmenu','return false');
      document.addEventListener('copy', e => e.preventDefault());
      document.addEventListener('selectstart', e => { e.returnValue = false; });
      ed.addEventListener('copy', e => e.preventDefault());</script>`, '<style>body{user-select:none}</style>'),
  'https://www.kbstar.com/x': H(`bank<script>document.addEventListener('copy', e => e.preventDefault())</script>`),
  'https://news.example.com/a?id=1&utm_source=fb&fbclid=xx&q=%ED%95%9C+a': H(`
    <a id="g" ping="/p" href="https://www.google.com/url?q=https://example.org/page%3Fid%3D3%26utm_source%3Dx&sa=U">g</a>
    <a id="nested" href="https://www.google.com/url?q=https%3A%2F%2Fl.facebook.com%2Fl.php%3Fu%3Dhttps%253A%252F%252Ffinal.com%252Fz">n</a>
    <a id="f" href="https://l.facebook.com/l.php?u=https%3A%2F%2Fsite.com%2Fx%3Ffbclid%3D1">f</a>
    <a id="y" href="https://youtu.be/abc?si=TRACK&t=10">y</a>
    <a id="gen" href="https://shop.example.com/out?url=https%3A%2F%2Fother.com%2Fx%3Futm_source%3D1">gen</a>
    <a id="login" href="https://news.example.com/login/redirect?url=https://other.com/">login</a>
    <a id="same" href="https://news.example.com/go?url=https://news.example.com/b">same</a>
    <a id="cp" href="https://www.coupang.com/vp/products/1?itemId=2&vendorItemId=5&q=%EB%85%B8%ED%8A%B8%EB%B6%81&src=1&wpcid=3&traceid=9">cp</a>
    <a id="nl" href="https://normal.com/login?url=https://evil.com">nl</a>
    <button id="nav">nav</button>
    <script>
      window.lenStart = history.length;
      for (let i = 0; i < 3; i++) history.pushState(null, '', location.href);
      history.pushState(null, '', '#none');
      window.lenAfterTrap = history.length;
      setTimeout(() => { history.pushState({}, '', '/other-path'); window.lenAfterSPA = history.length; }, 900);
      nav.onclick = () => history.pushState(null, '', location.href);
    </script>`),
  'https://adblock.example.com/': H(`<header style="position:fixed;top:0;left:0;right:0;height:50px;z-index:999;background:#eee">사이트 메뉴</header>${LONG}
    <script>setTimeout(() => {
      document.body.style.overflow = 'hidden';
      const bg = document.createElement('div'); bg.id = 'bg'; bg.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:9998';
      const m = document.createElement('div'); m.id = 'modal'; m.style.cssText = 'position:fixed;top:20%;left:10%;width:80%;height:50%;background:#fff;z-index:9999';
      const t = document.createElement('h2'); t.textContent = '광고 차단 프로그램이 감지되었습니다';
      m.append(t); document.body.append(bg, m);
    }, 300)</script>`),
  'https://app.example.com/': H(`
    <header id="hdr" style="position:fixed;top:0;left:0;right:0;height:56px;z-index:500;background:#fff"><nav>로고 <a href="#">앱으로 보기</a> 메뉴</nav></header>
    ${LONG}
    <div id="sheet" style="position:fixed;left:0;right:0;bottom:0;height:35%;background:#fff;z-index:1000">
      <p>앱으로 보면 더 편해요!</p><a href="intent://x">앱으로 보기</a> <button id="web" onclick="window.webClicked=true">모바일 웹으로 볼게요</button></div>
    <div id="banner" style="position:fixed;left:0;right:0;top:45%;height:60px;background:#ffd;z-index:1000">
      앱 설치하고 쿠폰 받기 <button onclick="window.bannerClosed=true">닫기</button></div>`),
  'https://video.example.com/': H(`<video id="v" disablepictureinpicture style="width:320px;height:180px"></video>
    <video id="v2" style="width:320px;height:180px"></video>
    <video id="bgv" muted loop style="width:320px;height:180px"></video>
    <script>setTimeout(() => { const n = document.createElement('video'); n.id = 'late'; n.setAttribute('disablepictureinpicture', ''); document.body.append(n); }, 100)</script>`),
  'https://m.youtube.com/watch?v=x': H(`<div id="movie_player" class="html5-video-player"><video id="v" style="width:320px;height:180px"></video>
    <button class="ytp-ad-skip-button" onclick="window.skipped=(window.skipped||0)+1">skip</button></div>
    <script>window.vis = []; document.addEventListener('visibilitychange', () => vis.push(1));
      movie_player.getAvailableQualityLevels = () => ['hd1080', 'hd720', 'auto'];
      movie_player.getPlaybackQuality = () => window.q || 'auto';
      movie_player.setPlaybackQualityRange = (a) => { window.q = a; };
      movie_player.setPlaybackQuality = (a) => { window.q = a; };</script>`),
  'https://fault.example.com/': H(`${LONG}<script>
    window.onerrorCount = 0; window.addEventListener('error', () => window.onerrorCount++);
    window.getComputedStyle = () => { throw new Error('boom'); };   // 고장 주입
    setTimeout(() => { for (let i = 0; i < 5; i++) document.body.append(document.createElement('div')); }, 50);
  </script>`),
  'https://hostile.example.com/': H(`<video id="v" style="width:320px;height:180px"></video><script>
    EventTarget.prototype.addEventListener = function () {};          // 페이지가 리스너 등록을 무력화
    Element.prototype.attachShadow = function () { throw new Error('no shadow'); };
    Document.prototype.createElement = function () { throw new Error('no create'); };
  </script>`),
  'https://tamper.example.com/': H(`<article id="art">이 글은 복사가 막혀 있는 본문입니다. 충분히 긴 텍스트 테스트 테스트 테스트.</article>
    <video id="v" style="width:320px;height:180px"></video>
    <script>document.addEventListener('copy', e => e.preventDefault());</script>`),
  'https://plain.example.com/raw.txt': 'plain text file',
  'https://normal.example.com/': H(`<nav style="user-select:none">메뉴</nav><p>평범한 본문 텍스트입니다. 차단이 없는 일반 페이지 테스트 테스트 테스트.</p>
    <div style="position:fixed;inset:0;z-index:5000;pointer-events:none" id="legit"></div>
    <div id="cookie" style="position:fixed;left:0;right:0;bottom:0;height:20%;z-index:600;background:#fff">쿠키 사용에 동의하시나요? <button>동의</button></div>`),
};

let failures = 0;
const results = [];
const expect = (name, cond, detail) => {
  results.push(`${cond ? '✅' : '❌'} ${name}${cond ? '' : '  → ' + JSON.stringify(detail)}`);
  if (!cond) failures++;
};

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 412, height: 860 } });
  await ctx.route('**/*', (r) => {
    const url = r.request().url();
    const body = PAGES[url] || PAGES[url.split('#')[0]] || H('<p>other</p>');
    const contentType = url.endsWith('.txt') ? 'text/plain; charset=utf-8' : 'text/html; charset=utf-8';
    return r.fulfill({ contentType, body });
  });
  await ctx.addInitScript(SCRIPT);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const fire = (sel, type) => p.evaluate(([s, t]) => {
    const e = new Event(t, { bubbles: true, cancelable: true });
    document.querySelector(s).dispatchEvent(e);
    return e.defaultPrevented;
  }, [sel, type]);
  const shadow = (id, fn, arg) => p.evaluate(([i, f, a]) => (new Function('root', 'arg', f))(document.getElementById(i).shadowRoot, a), [id, fn, arg]);

  // ── 복사해제 ──
  await p.goto('https://blog.example.com/post'); await p.waitForTimeout(300);
  expect('복사해제: 길게누르기(contextmenu)', !(await fire('#art', 'contextmenu')));
  expect('복사해제: copy', !(await fire('#art', 'copy')));
  expect('복사해제: selectstart(returnValue 방식)', !(await fire('#art', 'selectstart')));
  expect('복사해제: 편집기 내부는 사이트 동작 유지', await fire('#ed', 'copy'));
  expect('복사해제: 선택 CSS 해제', (await p.evaluate(() => getComputedStyle(art).userSelect)) === 'text');
  expect('위장: preventDefault toString이 네이티브로 보임', await p.evaluate(() => /\[native code\]/.test(Event.prototype.preventDefault.toString())));
  expect('위장: pushState toString이 네이티브로 보임', await p.evaluate(() => /\[native code\]/.test(History.prototype.pushState.toString())));
  expect('위장: Function.prototype.toString 자신도 네이티브로 보임', await p.evaluate(() => /\[native code\]/.test(Function.prototype.toString.toString())));

  // ── 보호 사이트 ──
  await p.goto('https://www.kbstar.com/x');
  expect('은행: 스크립트 미실행', await p.evaluate(() => window.__jeangToolkit__ === undefined));
  expect('은행: 사이트 복사차단 그대로', await fire('body', 'copy'));
  expect('은행: viewport 그대로', (await p.evaluate(() => document.querySelector('meta[name=viewport]').content)).includes('user-scalable=no'));

  // ── 링크 · 주소 · 뒤로가기 · 확대 ──
  await p.goto('https://news.example.com/a?id=1&utm_source=fb&fbclid=xx&q=%ED%95%9C+a'); await p.waitForTimeout(150);
  expect('주소창 추적 파라미터 제거(한글 q 보존)', (await p.evaluate(() => location.search)) === '?id=1&q=%ED%95%9C+a', await p.evaluate(() => location.href));
  expect('확대 허용', (await p.evaluate(() => document.querySelector('meta[name=viewport]').content)).includes('user-scalable=yes'));
  expect('뒤로가기 가로채기 차단', await p.evaluate(() => window.lenAfterTrap === window.lenStart));
  for (const id of ['g', 'nested', 'f', 'y', 'gen', 'login', 'same', 'cp', 'nl']) await p.dispatchEvent('#' + id, 'mousedown');
  const L = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('a[id]')].map((a) => [a.id, a.getAttribute('href')])));
  expect('구글 경유 + 내부 추적 제거', L.g === 'https://example.org/page?id=3', L.g);
  expect('ping 제거', await p.evaluate(() => !g.hasAttribute('ping')));
  expect('다중 경유(구글→페이스북) 풀기', L.nested === 'https://final.com/z', L.nested);
  expect('페이스북 경유', L.f === 'https://site.com/x', L.f);
  expect('유튜브 si 제거', L.y === 'https://youtu.be/abc?t=10', L.y);
  expect('자동 판별 경유 링크', L.gen === 'https://other.com/x', L.gen);
  expect('로그인 경로는 안 건드림', L.login === 'https://news.example.com/login/redirect?url=https://other.com/', L.login);
  expect('같은 사이트로 가는 /go 링크는 유지', L.same === 'https://news.example.com/go?url=https://news.example.com/b', L.same);
  expect('쿠팡: itemId·검색어 보존, 추적값 제거', L.cp === 'https://www.coupang.com/vp/products/1?itemId=2&vendorItemId=5&q=%EB%85%B8%ED%8A%B8%EB%B6%81', L.cp);
  expect('일반 ?url= 로그인 링크 유지', L.nl === 'https://normal.com/login?url=https://evil.com', L.nl);
  await p.waitForTimeout(900);
  expect('SPA 경로 이동은 허용', await p.evaluate(() => location.pathname === '/other-path' && window.lenAfterSPA === window.lenStart + 1));
  const before = await p.evaluate(() => history.length);
  await p.click('#nav');
  expect('사용자 클릭 기록은 허용', (await p.evaluate(() => history.length)) === before + 1);

  // ── 광고차단 감지 팝업 ──
  await p.goto('https://adblock.example.com/'); await p.waitForTimeout(1300);
  const A = await p.evaluate(() => ({ modal: getComputedStyle(modal).display, bg: getComputedStyle(bg).display,
    header: getComputedStyle(document.querySelector('header')).display, overflow: getComputedStyle(document.body).overflow }));
  expect('광고차단 팝업 제거', A.modal === 'none', A);
  expect('배경막 제거', A.bg === 'none', A);
  expect('스크롤 잠금 해제', A.overflow === 'auto', A);
  expect('일반 고정 헤더 유지', A.header === 'block', A);

  // ── 앱 유도 ──
  await p.goto('https://app.example.com/'); await p.waitForTimeout(800);
  const P = await p.evaluate(() => ({ sheet: getComputedStyle(sheet).display, web: !!window.webClicked, banner: getComputedStyle(banner).display,
    bannerClosed: !!window.bannerClosed, hdr: getComputedStyle(hdr).display }));
  expect('앱 유도 시트: "모바일 웹으로" 클릭', P.web, P);
  expect('앱 유도 시트 숨김', P.sheet === 'none', P);
  expect('앱 설치 배너: 닫기 클릭 + 숨김', P.bannerClosed && P.banner === 'none', P);
  expect('"앱으로 보기" 버튼 있는 상단 메뉴는 유지', P.hdr === 'block', P);

  // ── 동영상 ──
  await p.goto('https://video.example.com/'); await p.waitForTimeout(400);
  await p.evaluate(() => bgv.dispatchEvent(new Event('play')));
  expect('배경용 무음 반복 영상엔 패널 없음', await p.evaluate(() => !document.getElementById('jeang-video')));
  expect('나중에 추가된 영상도 PiP 허용', await p.evaluate(() => !late.hasAttribute('disablepictureinpicture')));
  await p.evaluate(() => v.dispatchEvent(new Event('play')));
  expect('재생 시 PiP 허용', await p.evaluate(() => !v.hasAttribute('disablepictureinpicture')));
  expect('동영상 버튼 표시', (await shadow('jeang-video', 'return root.querySelector(".fab").className')) === 'fab on');
  await shadow('jeang-video', 'const b=root.querySelector(".fab"); b.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,composed:true})); b.dispatchEvent(new PointerEvent("pointerup",{bubbles:true,composed:true}));');
  expect('탭하면 메뉴 열림', !(await shadow('jeang-video', 'return root.querySelector(".menu").hidden')));
  await shadow('jeang-video', '[...root.querySelectorAll(".grid button")].find(b=>b.textContent==="1.5×").click()');
  expect('메뉴로 1.5배 설정', (await p.evaluate(() => v.playbackRate)) === 1.5);
  expect('배속 사이트별 저장', (await p.evaluate(() => JSON.parse(localStorage.getItem('jeang:v3')).videoRate)) === 1.5);
  expect('선택 후 메뉴 닫힘', await shadow('jeang-video', 'return root.querySelector(".menu").hidden'));
  await p.keyboard.press(']');
  expect('키보드 ] 로 1.75배', (await p.evaluate(() => v.playbackRate)) === 1.75);
  await p.evaluate(() => {
    Object.defineProperty(v, 'paused', { get: () => false });
    v2.pause = () => { window.v2Paused = true; };
    Object.defineProperty(v2, 'paused', { get: () => false });
  });
  await p.evaluate(() => v.dispatchEvent(new Event('play')));
  expect('한 번에 하나만 재생', await p.evaluate(() => !!window.v2Paused));
  await p.reload(); await p.waitForTimeout(300);
  await p.evaluate(() => v.dispatchEvent(new Event('play')));
  expect('새로고침 후 저장된 배속 자동 적용', (await p.evaluate(() => v.playbackRate)) === 1.75);

  // ── 유튜브 ──
  await p.goto('https://m.youtube.com/watch?v=x'); await p.waitForTimeout(300);
  expect('유튜브 백그라운드', await p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); return document.hidden === false && vis.length === 0; }));
  await p.evaluate(() => movie_player.classList.add('ad-showing')); await p.waitForTimeout(400);
  const AD = await p.evaluate(() => ({ muted: v.muted, rate: v.playbackRate, skipped: window.skipped || 0 }));
  expect('광고: 스킵 클릭 + 음소거 + 16배', AD.muted && AD.rate === 16 && AD.skipped >= 1, AD);
  await p.evaluate(() => movie_player.classList.remove('ad-showing')); await p.waitForTimeout(300);
  expect('광고 끝나면 소리·배속 복구', await p.evaluate(() => v.muted === false && v.playbackRate === 1));
  await p.evaluate(() => {
    const d = document.createElement('yt-confirm-dialog-renderer');
    d.textContent = '동영상이 일시중지되었습니다. 계속 시청하시겠습니까?';
    const c = document.createElement('div'); c.id = 'confirm-button';
    const b = document.createElement('button'); b.onclick = () => { window.idleOk = true; }; c.append(b); d.append(c);
    document.body.append(d);
  });
  await p.waitForTimeout(600);
  expect('"계속 시청" 창 자동 확인', await p.evaluate(() => !!window.idleOk));
  expect('화질 고정은 기본 꺼짐', await p.evaluate(() => window.q === undefined));
  await p.evaluate(() => localStorage.setItem('jeang:v3', JSON.stringify({ modules: { ytQuality: true } })));
  await p.reload(); await p.waitForTimeout(300);
  expect('사이트별로 켜면 최고 화질 고정', (await p.evaluate(() => window.q)) === 'hd1080');

  // ── 설정 패널 ──
  await p.goto('https://blog.example.com/post#jeang'); await p.waitForTimeout(300);
  const rows = await shadow('jeang-panel', 'return root.querySelectorAll("label.r").length');
  expect('#jeang 으로 설정 패널 열림 (모듈 23개 + 마스터)', rows === 24, rows);
  expect('패널 열면 주소의 #jeang 제거', await p.evaluate(() => !location.hash));
  const badge = await shadow('jeang-panel', 'const r=[...root.querySelectorAll("label.r")].find(x=>x.textContent.includes("복사 · 선택")); return r.querySelector(".badge").textContent');
  expect('모듈 상태 표시(작동 중)', badge === '작동 중', badge);
  const ytBadge = await shadow('jeang-panel', 'const r=[...root.querySelectorAll("label.r")].find(x=>x.textContent.includes("백그라운드 재생")); return [r.querySelector(".badge").textContent, r.querySelector("input").disabled]');
  expect('해당 없는 모듈은 비활성 표시', ytBadge[0] === '해당 없음' && ytBadge[1] === true, ytBadge);
  expect('통계 표시', (await shadow('jeang-panel', 'return root.querySelector(".stats") !== null')));
  await shadow('jeang-panel', 'const r=[...root.querySelectorAll("label.r")].find(x=>x.textContent.includes("복사 · 선택")); r.querySelector("input").click()');
  expect('토글 → 사이트 설정 저장', (await p.evaluate(() => JSON.parse(localStorage.getItem('jeang:v3')).modules.copyUnlock)) === false);
  expect('새로고침 안내 표시', !(await shadow('jeang-panel', 'return root.querySelector(".dirty").hidden')));
  await p.reload(); await p.waitForTimeout(300);
  expect('끈 모듈은 새로고침 후 미동작 (사이트 차단 유지)', await fire('#art', 'copy'));
  await p.evaluate(() => { location.hash = 'jeang'; }); await p.waitForTimeout(200);
  await shadow('jeang-panel', 'const r=[...root.querySelectorAll("label.r")].find(x=>x.textContent.includes("복사 · 선택")); r.querySelector("input").click()');
  expect('기본값으로 되돌리면 설정에서 삭제', await p.evaluate(() => !(JSON.parse(localStorage.getItem('jeang:v3')).modules)));
  await shadow('jeang-panel', 'root.querySelector(".x").click()');
  expect('닫기 버튼', await p.evaluate(() => !document.getElementById('jeang-panel')));

  // ── 안정성 ──
  let rateOk = 0;
  for (let i = 0; i < 6; i++) { // 배속 저장 직후 즉시 새로고침해도 유지 (이벤트 지연 경쟁 상태 회귀 방지)
    await p.goto('https://video.example.com/'); await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.evaluate(() => v.dispatchEvent(new Event('play')));
    await p.keyboard.press(']'); await p.keyboard.press(']'); await p.keyboard.press(']');
    await p.reload();
    await p.evaluate(() => v.dispatchEvent(new Event('play')));
    if ((await p.evaluate(() => v.playbackRate)) === 1.75) rateOk++;
  }
  expect('배속 저장 직후 새로고침 6회 연속 유지', rateOk === 6, rateOk);

  const before2 = errors.length;
  await p.goto('https://fault.example.com/'); await p.waitForTimeout(900);
  const F = await p.evaluate(() => window.onerrorCount);
  expect('고장 주입: 우리 오류가 페이지(window.onerror)로 새지 않음', F === 0 && errors.length === before2, { F, errs: errors.slice(before2) });
  await p.evaluate(() => { location.hash = 'jeang'; }); await p.waitForTimeout(300);
  const errBadges = await shadow('jeang-panel', 'return [...root.querySelectorAll(".badge.err")].map(b=>b.textContent)').catch((e) => 'panel-fail:' + e.message);
  expect('고장 주입: 설정 패널에 모듈 오류 표시', Array.isArray(errBadges) && errBadges.length > 0, errBadges);

  await p.goto('https://hostile.example.com/'); await p.waitForTimeout(200);
  await p.evaluate(() => v.dispatchEvent(new Event('play')));
  const hostile = await p.evaluate(() => { const hst = document.getElementById('jeang-video'); return !!(hst && hst.shadowRoot && hst.shadowRoot.querySelector('.fab')); });
  expect('적대적 페이지(addEventListener·attachShadow·createElement 변조)에서도 동영상 패널 동작', hostile);
  await shadow('jeang-video', 'const b=root.querySelector(".fab"); b.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,composed:true})); b.dispatchEvent(new PointerEvent("pointerup",{bubbles:true,composed:true}));');
  expect('적대적 페이지에서도 메뉴 조작 가능', !(await shadow('jeang-video', 'return root.querySelector(".menu").hidden')));

  await p.goto('https://tamper.example.com/');
  await p.evaluate(() => localStorage.setItem('jeang:v3', JSON.stringify({ disabled: 'true', modules: { copyUnlock: 'no', evil: true }, videoRate: 99 })));
  await p.reload(); await p.waitForTimeout(200);
  expect('조작된 저장값 무시: 사이트 비활성화 안 됨 + 복사해제 유지', !(await fire('#art', 'copy')));
  await p.evaluate(() => v.dispatchEvent(new Event('play')));
  expect('조작된 저장값 무시: 범위 밖 배속(99) 미적용', (await p.evaluate(() => v.playbackRate)) === 1);

  await p.goto('https://plain.example.com/raw.txt');
  expect('텍스트 문서에서는 미실행', await p.evaluate(() => window.__jeangToolkit__ === undefined));

  // ── 일반 페이지 오탐 ──
  await p.goto('https://normal.example.com/'); await p.waitForTimeout(600);
  const NP = await p.evaluate(() => ({ legit: getComputedStyle(legit).display, cookie: getComputedStyle(cookie).display, hidden: document.querySelectorAll('[data-jeang-hidden]').length }));
  expect('일반 페이지: 아무것도 숨기지 않음', NP.legit === 'block' && NP.cookie === 'block' && NP.hidden === 0, NP);

  expect('페이지 오류 0건', errors.length === 0, errors);
  console.log(results.join('\n'));
  console.log(`\n${results.length - failures}/${results.length} 통과`);
  await browser.close();
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
