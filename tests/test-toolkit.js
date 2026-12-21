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
  'https://m.youtube.com/watch?v=x': H(`<style>ytm-comment-renderer{user-select:none;-webkit-user-select:none}</style>
    <ytm-comment-renderer><div class="comment-text" id="ytc">유튜브 댓글 본문</div></ytm-comment-renderer>
    <div class="ytp-ce-element" id="endcard">추천</div><div id="movie_player" class="html5-video-player"><video id="v" style="width:320px;height:180px"></video>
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
  'https://long.example.com/': H(`<div style="height:9000px;background:linear-gradient(#fff,#ccc)">긴 페이지</div>`),
  'https://touch.example.com/': H(`
    <style>.cmt{user-select:none;-webkit-user-select:none}</style>
    <div class="cmt" id="cmt" style="padding:20px;font-size:18px">유튜브 댓글처럼 선택이 막힌 글입니다 복사되어야 해요</div>
    <div id="wrap" style="position:relative;width:300px;height:200px;margin-top:20px">
      <img id="pic" src="https://touch.example.com/pic.png" style="width:300px;height:200px;display:block">
      <div id="cover" style="position:absolute;inset:0"></div></div>
    <p id="free" style="margin-top:20px">자유롭게 선택 가능한 일반 글</p>
    <a id="lnk" href="https://touch.example.com/x" style="display:block;padding:20px">그냥 링크</a>
    <p id="url">https://example.com/a?utm_source=x&id=1</p>
    <video id="v" muted style="width:320px;height:180px"></video>
    <div style="height:3000px"></div>
    <script>window.opened = []; window.open = (u) => { window.opened.push(u); return null; };
      window.lockCalls = []; if (screen.orientation) screen.orientation.lock = (o) => { lockCalls.push(o); return Promise.resolve(); };</script>`, '<title>터치 테스트</title>'),
  'https://cookie.example.com/': H(`${LONG}<div id="cb" style="position:fixed;left:0;right:0;bottom:0;height:22%;background:#fff;z-index:900">
      이 사이트는 쿠키를 사용합니다. <button onclick="window.accepted=true">모두 동의</button> <button id="rej" onclick="window.rejected=true">모두 거부</button></div>`),
  'https://perm.example.com/': H(`
    <form id="login" autocomplete="off"><input id="uid" type="text" autocomplete="off"><input id="pw" type="password" autocomplete="off"></form>
    <form><input id="newpw" type="password" autocomplete="new-password"></form>
    <button id="vibBtn" onclick="window.vb2 = navigator.vibrate(50)">진동</button>
    <script>
      Notification.requestPermission().then((r) => { window.np = r; });
      window.vb = navigator.vibrate(200);
      navigator.geolocation.getCurrentPosition(() => { window.geo = 'ok'; }, (e) => { window.geo = e.code; });
    </script>`),
  'https://dark.example.com/': H(`<p>이미 어두운 사이트</p>`, '<style>html,body{background:#111;color:#eee}</style>'),
  'https://m.youtube.com/watch?v=abcdef12': H(`<div id="movie_player" class="html5-video-player"><video id="v" style="width:320px;height:180px"></video></div>`),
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
  // UTF-8 로캘: 기본(C) 로캘에서는 Chromium이 비ASCII 다운로드 파일명을 'download'로 바꿈 (휴대폰은 UTF-8)
  const browser = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const ctx = await browser.newContext({ viewport: { width: 412, height: 860 } });
  await ctx.route('**/*', (r) => {
    const url = r.request().url();
    const body = PAGES[url] || PAGES[url.split('#')[0]] || H('<p>other</p>');
    const contentType = url.endsWith('.txt') ? 'text/plain; charset=utf-8' : 'text/html; charset=utf-8';
    return r.fulfill({ contentType, body });
  });
  // 헤드리스는 알림 권한이 처음부터 'denied' → 실제 휴대폰처럼 '아직 묻지 않음(default)' 상태를 재현하고 원본 호출을 기록
  await ctx.addInitScript(() => {
    if (location.hostname !== 'perm.example.com' || typeof Notification === 'undefined') return;
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'default' });
    Notification.requestPermission = function requestPermission() { window.origNotifCalls = (window.origNotifCalls || 0) + 1; return Promise.resolve('ORIG'); };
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
  expect('#jeang 으로 설정 패널 열림 (모듈 38개 + 마스터)', rows === 39, rows);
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

  // ── v3.2: 맨 위로/아래로 ──
  await p.goto('https://long.example.com/'); await p.waitForTimeout(200);
  await p.evaluate(() => window.scrollTo(0, 4000)); await p.waitForTimeout(100);
  await p.evaluate(() => window.scrollTo(0, 3700)); await p.waitForTimeout(200);
  expect('위로 스크롤하면 ↑ 버튼 표시', (await shadow('jeang-top', 'return root.querySelector("button").className')) === 'on');
  await shadow('jeang-top', 'root.querySelector("button").click()'); await p.waitForTimeout(1200);
  expect('↑ 탭 → 맨 위로', (await p.evaluate(() => scrollY)) < 5);
  await p.evaluate(() => window.scrollTo(0, 4000)); await p.waitForTimeout(100);
  await p.evaluate(() => window.scrollTo(0, 3700)); await p.waitForTimeout(200);
  await shadow('jeang-top', 'const b=root.querySelector("button"); b.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,composed:true}))');
  await p.waitForTimeout(550);
  await shadow('jeang-top', 'const b=root.querySelector("button"); b.dispatchEvent(new PointerEvent("pointerup",{bubbles:true,composed:true})); b.click()');
  await p.waitForTimeout(1200);
  expect('↑ 길게 → 맨 아래로', (await p.evaluate(() => scrollY + innerHeight >= document.documentElement.scrollHeight - 5)));

  // ── v3.2: 유튜브 글 선택 · 플레이어 정리 ──
  await p.goto('https://m.youtube.com/watch?v=x'); await p.waitForTimeout(200);
  expect('유튜브 댓글 글 선택 허용', (await p.evaluate(() => getComputedStyle(ytc).userSelect)) === 'text');
  expect('엔드 스크린 카드 숨김', (await p.evaluate(() => getComputedStyle(endcard).display)) === 'none');

  // ── v3.2: 터치 기기 전용 (길게 눌러 복사 · 링크 정리 · 캡처 · 가로 고정) ──
  const tctx = await browser.newContext({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true });
  await tctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://touch.example.com' });
  await tctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://m.youtube.com' });
  await tctx.route('**/*', (r) => {
    const url = r.request().url();
    if (url.endsWith('.png')) return r.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
    return r.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGES[url] || H('<p>other</p>') });
  });
  await tctx.addInitScript(SCRIPT);
  const t = await tctx.newPage();
  t.on('pageerror', (e) => errors.push('touch:' + e.message));
  const press = (sel, ms) => t.evaluate(async ([s, d]) => {
    const el = document.querySelector(s); const r = el.getBoundingClientRect();
    const o = { bubbles: true, composed: true, pointerType: 'touch', isPrimary: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    el.dispatchEvent(new PointerEvent('pointerdown', o));
    await new Promise((res) => setTimeout(res, d));
    el.dispatchEvent(new PointerEvent('pointerup', o));
    await new Promise((res) => setTimeout(res, 400));
    const c = document.getElementById('jeang-chip');
    return c && c.isConnected ? [...c.shadowRoot.querySelectorAll('button')].map((b) => b.textContent) : [];
  }, [sel, ms]);
  const chipClick = (label) => t.evaluate((l) => [...document.getElementById('jeang-chip').shadowRoot.querySelectorAll('button')].find((b) => b.textContent === l).click(), label);
  await t.goto('https://touch.example.com/'); await t.waitForTimeout(200);
  const c1 = await press('#cmt', 700);
  expect('길게 누르기: 선택 막힌 글에 "글 복사" 표시', c1.includes('📋 글 복사'), c1);
  await chipClick('📋 글 복사'); await t.waitForTimeout(200);
  expect('길게 누르기: 글이 클립보드에 복사됨', (await t.evaluate(() => navigator.clipboard.readText())) === '유튜브 댓글처럼 선택이 막힌 글입니다 복사되어야 해요');
  expect('짧은 탭에는 버튼 없음', (await press('#cmt', 120)).length === 0);
  const c2 = await press('#cover', 700);
  expect('투명막에 덮인 이미지: "이미지 열기" 표시', c2.includes('🖼 이미지 열기'), c2);
  await chipClick('🖼 이미지 열기');
  expect('이미지 열기 → 원본 주소', (await t.evaluate(() => window.opened[0])) === 'https://touch.example.com/pic.png');
  expect('일반 링크 길게 누르기엔 개입 안 함(브라우저 메뉴 유지)', (await press('#lnk', 700)).length === 0);
  await t.evaluate(() => { getSelection().selectAllChildren(document.getElementById('free')); });
  expect('브라우저 선택이 된 경우 개입 안 함', (await t.evaluate(async () => {
    const el = document.getElementById('free'); const r = el.getBoundingClientRect();
    const o = { bubbles: true, pointerType: 'touch', isPrimary: true, clientX: r.left + 5, clientY: r.top + 5 };
    el.dispatchEvent(new PointerEvent('pointerdown', o)); getSelection().selectAllChildren(el);
    await new Promise((res) => setTimeout(res, 1000));
    return !document.getElementById('jeang-chip') || !document.getElementById('jeang-chip').isConnected;
  })));
  await t.evaluate(() => getSelection().removeAllRanges());

  await t.evaluate(() => navigator.clipboard.writeText('https://youtu.be/abc?si=XYZ123'));
  expect('공유 버튼 복사(Clipboard API) 링크 정리: si 제거', (await t.evaluate(() => navigator.clipboard.readText())) === 'https://youtu.be/abc');
  await t.evaluate(() => navigator.clipboard.writeText('그냥 글 https://youtu.be/abc?si=1'));
  expect('URL만 있는 게 아니면 그대로 복사', (await t.evaluate(() => navigator.clipboard.readText())) === '그냥 글 https://youtu.be/abc?si=1');
  expect('위장: Clipboard.writeText toString 네이티브', await t.evaluate(() => /\[native code\]/.test(Clipboard.prototype.writeText.toString())));
  const copied = await t.evaluate(() => {
    getSelection().selectAllChildren(document.getElementById('url'));
    const dt = new DataTransfer();
    document.getElementById('url').dispatchEvent(new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true }));
    getSelection().removeAllRanges();
    return dt.getData('text/plain');
  });
  expect('직접 선택 복사한 주소도 정리', copied === 'https://example.com/a?id=1', copied);

  // 캡처 · 가로 고정: 캔버스 스트림을 실제 영상 소스로 사용
  await t.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 180;
    const g = c.getContext('2d'); g.fillStyle = '#c00'; g.fillRect(0, 0, 320, 180);
    window.__paint = setInterval(() => { g.fillRect(Math.random() * 300, 0, 5, 5); }, 50);
    v.srcObject = c.captureStream(15); await v.play();
    await new Promise((r) => setTimeout(r, 400));
  });
  const vopen = () => t.evaluate(() => { const b = document.getElementById('jeang-video').shadowRoot.querySelector('.fab'); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true })); b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true })); });
  await vopen();
  const [dl] = await Promise.all([
    t.waitForEvent('download', { timeout: 5000 }).catch(() => null),
    t.evaluate(() => [...document.getElementById('jeang-video').shadowRoot.querySelectorAll('button')].find((b) => b.textContent === '📷 캡처').click()),
  ]);
  expect('동영상 캡처 → PNG 다운로드 (한글 제목 파일명)', !!dl && /^터치 테스트 0-0\d\.png$/.test(dl.suggestedFilename()), dl && dl.suggestedFilename());
  await t.evaluate(() => {
    Object.defineProperty(Document.prototype, 'fullscreenElement', { configurable: true, get: () => document.getElementById('v') });
    document.dispatchEvent(new Event('fullscreenchange'));
  });
  await t.waitForTimeout(100);
  expect('가로 영상 전체화면 → 가로 고정 요청', (await t.evaluate(() => window.lockCalls[0])) === 'landscape', await t.evaluate(() => window.lockCalls));
  await t.evaluate(() => clearInterval(window.__paint));

  await t.goto('https://m.youtube.com/watch?v=x'); await t.waitForTimeout(200);
  await t.evaluate(() => v.dispatchEvent(new Event('play')));
  await vopen();
  await t.evaluate(() => [...document.getElementById('jeang-video').shadowRoot.querySelectorAll('button')].find((b) => b.textContent === '🔗 시간 링크').click());
  await t.waitForTimeout(200);
  expect('유튜브 링크 복사', (await t.evaluate(() => navigator.clipboard.readText())) === 'https://youtu.be/x');
  await tctx.close();

  // ── v3.3: 편의 기능 2차 ──
  const panelStats = async (pg) => {
    await pg.evaluate(() => { location.hash = 'jeang'; }); await pg.waitForTimeout(250);
    const txt = await pg.evaluate(() => document.getElementById('jeang-panel').shadowRoot.querySelector('.stats, .empty').textContent);
    await pg.evaluate(() => document.getElementById('jeang-panel').shadowRoot.querySelector('.x').click());
    return txt;
  };
  await p.goto('https://cookie.example.com/'); await p.waitForTimeout(900);
  const CK = await p.evaluate(() => ({ rejected: !!window.rejected, accepted: !!window.accepted, shown: getComputedStyle(cb).display }));
  expect('쿠키 동의창: "모두 거부" 클릭, 동의는 안 누름', CK.rejected && !CK.accepted, CK);
  expect('쿠키 동의창 닫힘', CK.shown === 'none', CK);
  await p.goto('https://normal.example.com/'); await p.waitForTimeout(600);
  expect('거부 버튼 없는 쿠키창은 그대로', (await p.evaluate(() => getComputedStyle(cookie).display)) === 'block');

  await p.goto('https://perm.example.com/'); await p.waitForTimeout(300);
  const PM = await p.evaluate(() => ({ np: window.np, vb: window.vb }));
  expect('자동 알림 요청 차단 (원본 미호출, default 응답)', PM.np === 'default' && !(await p.evaluate(() => window.origNotifCalls)), PM);
  expect('자동 진동 차단', PM.vb === false, PM);
  await p.click('#vibBtn');
  await p.evaluate(() => { document.getElementById('vibBtn').onclick = null; });
  await p.evaluate(() => { const b = document.createElement('button'); b.id = 'nBtn'; b.textContent = '알림'; b.onclick = () => Notification.requestPermission().then((r) => { window.np2 = r; }); document.body.append(b); });
  await p.click('#nBtn'); await p.waitForTimeout(50);
  expect('사용자가 누른 알림 요청은 원본으로 통과', (await p.evaluate(() => window.np2)) === 'ORIG');
  expect('사용자가 누른 진동은 허용', (await p.evaluate(() => window.vb2)) === true, await p.evaluate(() => window.vb2));
  expect('위장: 교체한 requestPermission은 원본 toString, vibrate는 네이티브', await p.evaluate(() => Notification.requestPermission.toString().includes('origNotifCalls') && /\[native code\]/.test(navigator.vibrate.toString())));
  const AC = await p.evaluate(() => ({ uid: uid.getAttribute('autocomplete'), pw: pw.getAttribute('autocomplete'), form: login.getAttribute('autocomplete'), np: newpw.getAttribute('autocomplete') }));
  expect('로그인 폼 autocomplete=off 해제', AC.uid === null && AC.pw === null && AC.form === null, AC);
  expect('가입용 new-password는 유지', AC.np === 'new-password', AC);
  const st1 = await panelStats(p);
  expect('통계: 막은 알림/진동 집계', st1.includes('막은 알림 요청') && st1.includes('막은 진동'), st1);
  expect('위치 요청 차단은 기본 꺼짐', !st1.includes('막은 위치 요청'), st1);
  await p.evaluate(() => localStorage.setItem('jeang:v3', JSON.stringify({ modules: { geoPrompt: true } })));
  await p.reload(); await p.waitForTimeout(300);
  expect('켜면 자동 위치 요청 차단 (거부 코드 1)', (await p.evaluate(() => window.geo)) === 1);
  expect('통계: 막은 위치 요청', (await panelStats(p)).includes('막은 위치 요청'));

  await p.goto('https://normal.example.com/');
  await p.evaluate(() => localStorage.setItem('jeang:v3', JSON.stringify({ modules: { forceDark: true } })));
  await p.reload(); await p.waitForTimeout(200);
  expect('강제 다크 모드 (켰을 때)', /invert/.test(await p.evaluate(() => getComputedStyle(document.documentElement).filter)));
  await p.evaluate(() => localStorage.removeItem('jeang:v3'));
  await p.goto('https://dark.example.com/');
  await p.evaluate(() => localStorage.setItem('jeang:v3', JSON.stringify({ modules: { forceDark: true } })));
  await p.reload(); await p.waitForTimeout(200);
  expect('이미 어두운 사이트는 다크 미적용', !/invert/.test(await p.evaluate(() => getComputedStyle(document.documentElement).filter)));
  await p.goto('https://long.example.com/');
  await p.evaluate(() => localStorage.setItem('jeang:v3', JSON.stringify({ modules: { readingProgress: true } })));
  await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(() => window.scrollTo(0, 4000)); await p.waitForTimeout(300);
  const bw = await shadow('jeang-progress', 'return parseFloat(root.querySelector(".b").style.width)');
  expect('읽기 진행 막대', bw > 30 && bw < 70, bw);

  // 유튜브 이어보기: 실제 길이가 있는 미디어(무음 WAV 120초)
  await p.goto('https://m.youtube.com/watch?v=abcdef12');
  await p.evaluate(() => {
    localStorage.setItem('jeang:v3', JSON.stringify({ modules: { ytResume: true } }));
    localStorage.setItem('jeang:yt:pos', JSON.stringify({ abcdef12: [60, Date.now()] }));
  });
  await p.reload(); await p.waitForTimeout(200);
  await p.evaluate(async () => {
    const sec = 120, rate = 8000, n = sec * rate, buf = new ArrayBuffer(44 + n), d = new DataView(buf);
    const w = (o, str) => [...str].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF'); d.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
    d.setUint32(24, rate, true); d.setUint32(28, rate, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true); w(36, 'data'); d.setUint32(40, n, true);
    new Uint8Array(buf, 44).fill(128);
    v.src = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
    await new Promise((r) => v.addEventListener('loadedmetadata', r, { once: true }));
    await new Promise((r) => setTimeout(r, 200));
  });
  expect('이어보기: 저장된 위치(60초)부터', Math.round(await p.evaluate(() => v.currentTime)) === 60, await p.evaluate(() => v.currentTime));
  await p.evaluate(() => { v.currentTime = 90; });
  await p.waitForTimeout(150);
  await p.evaluate(() => v.dispatchEvent(new Event('pause')));
  expect('이어보기: 일시정지 시 위치 저장', (await p.evaluate(() => JSON.parse(localStorage.getItem('jeang:yt:pos')).abcdef12[0])) === 90);
  await p.evaluate(() => localStorage.clear());

  // ── 터치: 선택 검색 · 제목+주소 복사 ──
  const tctx2 = await browser.newContext({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true });
  await tctx2.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://touch.example.com' });
  await tctx2.route('**/*', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGES[r.request().url().split('#')[0]] || H('<p>other</p>') }));
  await tctx2.addInitScript(SCRIPT);
  const t2 = await tctx2.newPage();
  t2.on('pageerror', (e) => errors.push('touch2:' + e.message));
  await t2.goto('https://touch.example.com/');
  await t2.evaluate(() => localStorage.setItem('jeang:v3', JSON.stringify({ modules: { selectionActions: true } })));
  await t2.reload(); await t2.waitForTimeout(200);
  await t2.evaluate(() => getSelection().selectAllChildren(document.getElementById('free'))); await t2.waitForTimeout(700);
  const selBtns = await t2.evaluate(() => { const c = document.getElementById('jeang-sel'); return c && c.isConnected ? [...c.shadowRoot.querySelectorAll('button')].map((b) => b.textContent) : []; });
  expect('글 선택 → 검색·번역·복사 버튼', selBtns.join() === '🔍 검색,🌐 번역,📋 복사', selBtns);
  await t2.evaluate(() => [...document.getElementById('jeang-sel').shadowRoot.querySelectorAll('button')][0].click());
  expect('검색 → 네이버 검색 열기', (await t2.evaluate(() => window.opened[0])) === 'https://search.naver.com/search.naver?query=' + encodeURIComponent('자유롭게 선택 가능한 일반 글'));
  await t2.evaluate(() => getSelection().removeAllRanges());
  await t2.evaluate(() => { location.hash = 'jeang'; }); await t2.waitForTimeout(250);
  await t2.evaluate(() => [...document.getElementById('jeang-panel').shadowRoot.querySelectorAll('.acts button')].find((b) => b.textContent.includes('제목+주소')).click());
  await t2.waitForTimeout(200);
  expect('패널: 제목+주소 복사', (await t2.evaluate(() => navigator.clipboard.readText())) === '터치 테스트\nhttps://touch.example.com/');
  await tctx2.close();

  // ── v3.4: 실제 터치(CDP 입력)로 유튜브 모바일 쇼츠 댓글 패널 모형 검증 ──
  // 실제 m.youtube 처럼 댓글 본문이 "눌러서 펼치는 버튼/링크" 안에 있고, 패널은 스크롤 영역, body는 선택 금지
  const YC = (i, txt, wrap) => {
    const open = wrap === 'a' ? `<a class="YtmCommentRendererDetails" href="/shorts/abcdefgh?lc=${i}" style="display:block;color:inherit;text-decoration:none;margin-left:52px;padding:8px 0">`
      : wrap === 'role' ? `<div role="button" tabindex="0" class="YtmCommentRendererDetails" style="display:block;margin-left:52px;padding:8px 0">`
      : `<button class="YtmCommentRendererDetails" onclick="window.cmtTaps=(window.cmtTaps||0)+1" style="all:unset;display:block;margin-left:52px;padding:8px 0">`;
    const close = wrap === 'a' ? '</a>' : wrap === 'role' ? '</div>' : '</button>';
    return `<ytm-comment-thread-renderer><ytm-comment-view-model class="YtmCommentRendererHost">
      <div style="float:left;width:40px;height:40px;border-radius:50%;background:#33c"></div>${open}
      <div class="YtmCommentRendererHeader"><span>@user${i}</span> • 1년 전</div>
      <div class="YtmCommentRendererText"><span class="yt-core-attributed-string" id="c${i}" role="text">${txt}</span></div>${close}
      <div class="actions"><button id="like${i}" onclick="window.likes=(window.likes||0)+1">👍 2.2만</button><button>👎</button></div>
    </ytm-comment-view-model></ytm-comment-thread-renderer>`;
  };
  const YT_LONG = '개인이 사려면 경매에 참여하거나 직접 들여와도 세금 엄청나게 내야하는데 CU에서 모든 문제를 해결해줬다? 돈 많은 수집가에겐 땡큐일듯';
  let ycs = YC(1, YT_LONG) + YC(2, '링크로 감싼 댓글 본문도 복사가 되어야 합니다 테스트', 'a') + YC(3, 'role 버튼으로 감싼 댓글 본문도 복사되어야 합니다', 'role');
  for (let i = 4; i <= 30; i++) ycs += YC(i, '댓글 본문 번호 ' + i + ' 입니다 테스트 텍스트');
  const SHORTS = H(`<style>html,body{background:#000;color:#fff;-webkit-user-select:none;user-select:none;font:16px sans-serif}
    .sheet{position:fixed;left:0;right:0;bottom:0;height:70%;background:#111;z-index:5;display:flex;flex-direction:column}
    .body{overflow-y:auto;flex:1}</style>
    <div style="height:30vh"><a id="ttl" href="/watch?v=zz" style="display:block;color:#fff">CU도 팔려서 당황한 편의점 초고가 위스키 영상 제목 링크입니다</a></div>
    <ytm-engagement-panel-section-list-renderer class="sheet"><div>댓글 1.3천</div><div class="body" id="scroller">${ycs}</div></ytm-engagement-panel-section-list-renderer>
    <script>document.addEventListener('contextmenu', (e) => e.preventDefault());</script>`);
  const tctx3 = await browser.newContext({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true });
  await tctx3.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://m.youtube.com' });
  await tctx3.route('**/*', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: SHORTS }));
  await tctx3.addInitScript(SCRIPT);
  const y = await tctx3.newPage();
  y.on('pageerror', (e) => errors.push('shorts:' + e.message));
  await y.goto('https://m.youtube.com/shorts/abcdefgh'); await y.waitForTimeout(300);
  const cdp = await tctx3.newCDPSession(y);
  const chipNow = () => y.evaluate(() => { const c = document.getElementById('jeang-chip'); return c && c.isConnected ? [...c.shadowRoot.querySelectorAll('button')].map((b) => b.textContent) : []; });
  const touch = async (sel, ms, { dy = 0, fingers = 1 } = {}) => {
    const r = await y.evaluate((s) => { const el = document.querySelector(s); el.scrollIntoView({ block: 'center' }); const b = el.getBoundingClientRect(); return { x: b.left + 20, y: b.top + b.height / 2 }; }, sel);
    await y.waitForTimeout(50);
    const pts = (yy) => (fingers === 2 ? [{ x: r.x, y: yy, id: 0 }, { x: r.x + 80, y: yy, id: 1 }] : [{ x: r.x, y: yy }]);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(r.y) });
    for (let i = 1; dy && i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(r.y - dy * i / 10) }); await y.waitForTimeout(16); }
    await y.waitForTimeout(ms);
    const during = await chipNow();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await y.waitForTimeout(250);
    return { during, after: await chipNow() };
  };
  const r1 = await touch('#c1', 1000);
  expect('[실제 터치] 쇼츠 댓글(버튼 안 본문) 길게 → "글 복사" 표시', r1.during.includes('📋 글 복사') && r1.after.includes('📋 글 복사'), r1);
  const taps0 = await y.evaluate(() => window.cmtTaps || 0);
  await y.evaluate(() => [...document.getElementById('jeang-chip').shadowRoot.querySelectorAll('button')].find((b) => b.textContent === '📋 글 복사').click());
  await y.waitForTimeout(200);
  expect('[실제 터치] 댓글 본문만 정확히 복사 (작성자·시간 제외)', (await y.evaluate(() => navigator.clipboard.readText())) === YT_LONG);
  expect('[실제 터치] 길게 누른 뒤 떼도, 칩을 눌러도 댓글 버튼이 눌리지 않음', taps0 === 0 && (await y.evaluate(() => window.cmtTaps || 0)) === 0, taps0);
  const r2 = await touch('#c2', 1000);
  expect('[실제 터치] 링크로 감싼 댓글도 "글 복사" (떼는 순간 링크 이동 안 함)', r2.after.includes('📋 글 복사') && y.url().endsWith('/shorts/abcdefgh'), { r2, url: y.url() });
  const r3 = await touch('#c3', 1000);
  expect('[실제 터치] role=button 으로 감싼 댓글도 "글 복사"', r3.after.includes('📋 글 복사'), r3);
  const r4 = await touch('#c12', 1000, { dy: 160 });
  expect('[실제 터치] 스와이프(스크롤) 후 멈춤 → 버튼 안 뜸', r4.during.length === 0 && r4.after.length === 0, r4);
  const tapBefore = await y.evaluate(() => window.cmtTaps || 0);
  const r5 = await touch('#c6', 80);
  expect('[실제 터치] 짧은 탭 → 버튼 안 뜨고 댓글 펼치기는 정상 동작', r5.after.length === 0 && (await y.evaluate(() => window.cmtTaps || 0)) === tapBefore + 1, r5);
  const r6 = await touch('#like5', 1000);
  expect('[실제 터치] 좋아요 같은 짧은 버튼은 개입 안 함', r6.after.length === 0, r6);
  const r7 = await touch('#c7', 1000, { fingers: 2 });
  expect('[실제 터치] 두 손가락(확대)은 무시', r7.after.length === 0, r7);
  const r8 = await touch('#ttl', 1000);
  expect('[실제 터치] 댓글이 아닌 일반 링크(영상 제목)는 브라우저 링크 메뉴에 맡김', r8.after.length === 0, r8);

  // 작동 확인 알림: 사이트마다 버전당 한 번
  await y.evaluate(() => localStorage.removeItem('jeang:seen'));
  await y.reload(); await y.waitForTimeout(1000);
  const toastTxt = () => y.evaluate(() => { const hst = document.getElementById('jeang-toast'); const t = hst && hst.shadowRoot.querySelector('.t.on'); return t ? t.textContent : ''; });
  expect('작동 확인 알림: 처음 방문 시 "작동 중" 표시', /작동 중/.test(await toastTxt()), await toastTxt());
  await y.reload(); await y.waitForTimeout(1000);
  expect('작동 확인 알림: 두 번째부터는 안 뜸', !/작동 중/.test(await toastTxt()));
  await tctx3.close();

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
