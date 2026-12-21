// ==UserScript==
// @name         Jeang Toolkit
// @namespace    jeang-userscripts
// @version      3.4.0
// @description  모듈형 브라우징 툴킷 — 복사/확대 해제, 길게 눌러 복사(유튜브 댓글 등), 복사 링크 정리, 경유·추적 링크 정리, 뒤로가기 가로채기·광고차단 감지·앱 설치 유도 차단, 동영상 컨트롤 패널, 유튜브 강화. 사이트별 설정(#jeang).
// @match        *://*/*
// @include      *
// @run-at       document-start
// @grant        none
// @homepageURL  https://github.com/jhj951127080429-max/jeang-userscripts
// @updateURL    https://raw.githubusercontent.com/jhj951127080429-max/jeang-userscripts/main/jeang-toolkit.user.js
// @downloadURL  https://raw.githubusercontent.com/jhj951127080429-max/jeang-userscripts/main/jeang-toolkit.user.js
// ==/UserScript==

/*
 * 구조
 *  0. 사용자 기본값 (USER)            ← 모든 사이트 공통 기본값을 바꾸려면 여기
 *  1. 환경 · 보호 도메인 · 네이티브 참조
 *  2. 코어: Store / Stats / log / 스케줄러 / Stealth / Css / UI(h, shadowHost, Toast)
 *  3. 엔진: DomWatch / HistoryHook / UrlWatch / EventGuard / Links / Overlay / VideoHub
 *  4. 모듈 정의 (define)               ← 기능 하나 = 모듈 하나, 서로 독립 · 오류 격리
 *  5. 설정 패널 (주소 끝에 #jeang)     ← 사이트별 켜기/끄기, 동작 상태, 통계
 *  6. 부팅
 *
 * 설계 원칙
 *  - 은행·결제·로그인·정부 도메인에서는 어떤 코드도 실행하지 않음
 *  - innerHTML 미사용(Trusted Types/CSP 안전), UI는 전부 Shadow DOM으로 격리
 *  - 페이지 스크립트보다 먼저 네이티브 함수를 확보하고, 교체한 함수는 toString 위장
 *  - MutationObserver 하나를 모든 모듈이 공유, 작업은 묶어서 지연 처리
 *  - 모든 콜백은 Health.guard로 감쌈: 예외를 삼키고 소속 모듈에 기록, 오류가 쌓이면 그 모듈만 자동 차단
 *    (우리 오류가 페이지의 window.onerror/오류 수집기로 새지 않음)
 *  - 저장값은 읽을 때 스키마 검증 — 손상·조작된 값은 버림
 */

(() => {
  'use strict';

  /* ═══════════════════════════ 0. 사용자 기본값 ═══════════════════════════ */
  // 모듈 id: true/false — 모든 사이트의 기본값을 바꿈 (사이트별 설정은 #jeang 패널에서)
  // 예) const USER = { ytQuality: true, newTabToSame: true };
  const USER = {};

  /* ═══════════════════════════ 1. 환경 ═══════════════════════════ */
  const VERSION = '3.4.0';
  const FLAG = '__jeangToolkit__';

  const SENSITIVE = [
    'kbstar.com', 'kbcard.com', 'shinhan.com', 'shinhancard.com', 'wooribank.com', 'wooricard.com',
    'hanabank.com', 'hanacard.co.kr', 'ibk.co.kr', 'nonghyup.com', 'nhcard.co.kr', 'kakaobank.com',
    'tossbank.com', 'toss.im', 'kbank.com', 'epostbank.go.kr', 'kfcc.co.kr', 'cu.co.kr', 'suhyup-bank.com',
    'busanbank.co.kr', 'dgb.co.kr', 'knbank.co.kr', 'kjbank.com', 'jbbank.co.kr', 'citibank.co.kr',
    'standardchartered.co.kr', 'samsungcard.com', 'hyundaicard.com', 'lottecard.co.kr', 'bccard.com',
    'samsungpop.com', 'miraeasset.com', 'kiwoom.com', 'truefriend.com', 'nhqv.com', 'kbsec.com',
    'kakaopay.com', 'pay.naver.com', 'payco.com', 'inicis.com', 'kcp.co.kr', 'nicepay.co.kr',
    'tosspayments.com', 'danalpay.com', 'danal.co.kr', 'ksnet.co.kr', 'paypal.com', 'stripe.com',
    'nid.naver.com', 'accounts.kakao.com', 'accounts.google.com', 'login.microsoftonline.com',
    'appleid.apple.com', 'pass.go.kr', 'niceid.co.kr', 'kmcert.com', 'checkplus.co.kr',
    'gov.kr', 'go.kr', 'hometax.go.kr', 'nhis.or.kr',
  ];
  const UNLOCK_SKIP = [
    'docs.google.com', 'sheets.google.com', 'slides.google.com', 'maps.google.com', 'mail.google.com',
    'figma.com', 'notion.so', 'notion.site', 'canva.com', 'office.com', 'live.com', 'github.dev',
    'codepen.io', 'codesandbox.io', 'stackblitz.com', 'excalidraw.com',
  ];
  const ZOOM_SKIP = [
    'map.naver.com', 'map.kakao.com', 'maps.google.com', 'figma.com', 'canva.com', 'excalidraw.com',
    'photopea.com', 'tldraw.com',
  ];

  const ENV = (() => {
    const host = location.hostname.toLowerCase();
    const ua = navigator.userAgent;
    let top = true;
    try { top = window.top === window; } catch (_) { top = false; }
    return Object.freeze({
      host, top,
      isWhale: /\bWhale\//.test(ua),
      isMobile: /Android|iPhone|iPad|Mobile/i.test(ua),
      isYouTube: /(^|\.)youtube(-nocookie)?\.com$/.test(host),
      isNaver: /(^|\.)naver\.com$/.test(host),
      isGoogleMaps: /(^|\.)google\.[a-z.]+$/.test(host) && location.pathname.startsWith('/maps'),
    });
  })();
  const onDomain = (list, host = ENV.host) => list.some((d) => host === d || host.endsWith('.' + d));
  if (onDomain(SENSITIVE)) return; // 보호 도메인: 플래그조차 남기지 않고 즉시 종료
  if (!/html/i.test(document.contentType || 'text/html')) return; // 텍스트·JSON·XML·SVG 문서 제외

  if (window[FLAG] || window.__jeangAIO) return; // 중복 실행 · 구버전과 동시 실행 방지
  try {
    Object.defineProperty(window, FLAG, { value: VERSION });
    Object.defineProperty(window, '__jeangAIO', { value: true }); // 구버전(v1/v2)이 뒤늦게 실행돼도 스스로 멈추게
  } catch (_) { return; }

  // 페이지 스크립트가 바꾸기 전에 원본 확보
  const N = Object.freeze({
    preventDefault: Event.prototype.preventDefault,
    pushState: History.prototype.pushState,
    replaceState: History.prototype.replaceState,
    fnToString: Function.prototype.toString,
    addEventListener: EventTarget.prototype.addEventListener,
    attachShadow: Element.prototype.attachShadow,
    createElement: Document.prototype.createElement,
    setTimeout: window.setTimeout,
    setInterval: window.setInterval,
    raf: window.requestAnimationFrame,
    MutationObserver: window.MutationObserver,
    clipWrite: typeof Clipboard !== 'undefined' && Clipboard.prototype.writeText ? Clipboard.prototype.writeText : null,
  });

  /* ═══════════════════════════ 2. 코어 ═══════════════════════════ */
  const DEBUG = (() => { try { return localStorage.getItem('jeang:debug') === '1'; } catch (_) { return false; } })();
  const log = (...a) => { if (DEBUG) console.debug('%c[Jeang]', 'color:#2e7d32;font-weight:600', ...a); };

  // 실행 상태 관리: 콜백 예외 격리 · 소속 모듈별 오류 집계 · 오류 누적 시 해당 모듈 자동 차단(circuit breaker)
  const Health = (() => {
    const errors = Object.create(null);
    const LIMIT = 25;
    let owner = 'core';
    return {
      errors,
      LIMIT,
      tripped: (id) => (errors[id] || 0) >= LIMIT,
      run(id, fn) { const prev = owner; owner = id; try { return fn(); } finally { owner = prev; } },
      guard(fn) {
        const own = owner;
        return function guarded() {
          if ((errors[own] || 0) >= LIMIT) return undefined;
          const prev = owner;
          owner = own;
          try { return fn.apply(this, arguments); } catch (e) {
            errors[own] = (errors[own] || 0) + 1;
            log('error in', own, e);
            if (errors[own] === LIMIT) log('module tripped:', own);
            return undefined;
          } finally { owner = prev; }
        };
      },
    };
  })();
  // 네이티브 기반 + 보호 래퍼가 씌워진 기본 도구
  const listen = (t, type, fn, opts) => N.addEventListener.call(t, type, Health.guard(fn), opts);
  const later = (fn, ms) => N.setTimeout.call(window, Health.guard(fn), ms);
  const every = (fn, ms) => N.setInterval.call(window, Health.guard(fn), ms);
  const raf = (fn) => N.raf.call(window, Health.guard(fn));
  const newMO = (fn) => new N.MutationObserver(Health.guard(fn));

  // 사이트별 저장소 (localStorage는 사이트와 공유되므로 읽을 때 항상 검증)
  const Store = {
    KEY: 'jeang:v3',
    read() { try { const v = JSON.parse(localStorage.getItem(this.KEY)); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (_) { return {}; } },
    write(v) { try { localStorage.setItem(this.KEY, JSON.stringify(v)); return true; } catch (_) { return false; } },
  };
  const site = {}; // { disabled?: true, modules?: {id: bool}, videoRate?: number } — 부팅 때 검증 후 채움
  const updateSite = (fn) => { fn(site); Store.write(site); };

  const Stats = {
    data: Object.create(null),
    inc(k, n = 1) { this.data[k] = (this.data[k] || 0) + n; },
  };

  const onReady = (fn) => (document.readyState === 'loading'
    ? listen(document, 'DOMContentLoaded', fn, { once: true }) : fn());
  const onLoad = (fn) => (document.readyState === 'complete' ? fn() : listen(window, 'load', fn, { once: true }));
  const throttle = (fn, ms) => {
    let pending = false;
    return () => { if (pending) return; pending = true; later(() => { pending = false; fn(); }, ms); };
  };
  const elOf = (t) => (t && t.nodeType === 3 ? t.parentElement : t);
  const isEditable = (t) => {
    const el = elOf(t);
    if (!el || el.nodeType !== 1) return false;
    return el.isContentEditable || !!(el.closest && el.closest('input, textarea, select'));
  };
  const isOurUI = (t) => { const el = elOf(t); return !!(el && el.closest && el.closest('[data-jeang-ui]')); };
  const fmtRate = (r) => (Math.round(r * 100) / 100) + '×';

  // 교체한 네이티브 함수의 toString을 원본처럼 보이게 (감지 스크립트 대응) — 처음 쓸 때만 설치
  const stealth = (() => {
    let map = null;
    const install = () => {
      map = new WeakMap();
      const toString = function toString() { return N.fnToString.call(map.get(this) || this); };
      map.set(toString, N.fnToString);
      try { Function.prototype.toString = toString; } catch (_) {}
    };
    return (fake, real) => {
      if (!map) install();
      map.set(fake, real);
      try { Object.defineProperty(fake, 'name', { value: real.name }); } catch (_) {}
      return fake;
    };
  })();

  // CSS 주입: 구성형 스타일시트 우선(CSP style-src 영향 없음), 실패 시 <style>
  const Css = {
    add(root, text) {
      try {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(text);
        root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
        return;
      } catch (_) { /* fallback */ }
      const st = N.createElement.call(document, 'style');
      st.textContent = text;
      (root === document ? (document.head || document.documentElement) : root).appendChild(st);
    },
    page(text) { onReady(() => this.add(document, text)); },
  };

  // 요소 생성기 (innerHTML 없이)
  function h(tag, attrs, ...kids) {
    const el = N.createElement.call(document, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k.startsWith('on') && typeof v === 'function') listen(el, k.slice(2), v);
        else if (k === 'hidden') el.hidden = true;
        else el.setAttribute(k, v === true ? '' : String(v));
      }
    }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
    return el;
  }
  const UI_EVENTS = ['pointerdown', 'pointerup', 'click', 'dblclick', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'contextmenu', 'keydown'];
  function shadowHost(id, css, hostStyle) {
    const host = h('div', { id, 'data-jeang-ui': true });
    host.style.cssText = 'all:initial;' + hostStyle;
    const root = N.attachShadow.call(host, { mode: 'open' });
    Css.add(root, css);
    // 우리 UI 조작이 페이지 스크립트로 새어나가지 않게
    UI_EVENTS.forEach((t) => listen(host, t, (e) => e.stopPropagation()));
    return { host, root };
  }
  const fsParent = () => {
    const fs = document.fullscreenElement || document.webkitFullscreenElement;
    return fs && fs.tagName !== 'VIDEO' ? fs : document.documentElement;
  };
  const mount = (host) => { const p = fsParent(); if (host.parentNode !== p) p.appendChild(host); };

  const Toast = (() => {
    let s = null, box = null, timer = 0;
    return {
      show(msg, ms = 1400) {
        if (!s) {
          s = shadowHost('jeang-toast', '.t{position:fixed;left:50%;bottom:12%;transform:translateX(-50%);max-width:80vw;' +
            'background:rgba(20,20,20,.88);color:#fff;font:600 14px/1.4 system-ui,sans-serif;padding:8px 14px;border-radius:18px;' +
            'pointer-events:none;transition:opacity .25s;opacity:0;white-space:pre-line;text-align:center}.t.on{opacity:1}',
          'position:fixed;inset:auto;z-index:2147483647;');
          box = h('div', { class: 't' });
          s.root.append(box);
        }
        mount(s.host);
        box.textContent = msg;
        box.className = 't on';
        clearTimeout(timer);
        timer = later(() => { box.className = 't'; }, ms);
      },
    };
  })();

  // 클립보드 쓰기: Clipboard API(원본) → 실패 시 execCommand 폴백. 성공 여부 반환
  const Clip = {
    async write(text) {
      if (N.clipWrite && navigator.clipboard) {
        try { await N.clipWrite.call(navigator.clipboard, text); return true; } catch (_) { /* 권한/포커스 문제 → 폴백 */ }
      }
      try {
        const ta = h('textarea', { 'data-jeang-ui': true, readonly: true, 'aria-hidden': 'true' });
        ta.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0;';
        ta.value = text;
        document.documentElement.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch (_) { return false; }
    },
  };
  const fmtClock = (sec) => {
    const t = Math.max(0, Math.floor(sec || 0));
    const hh = Math.floor(t / 3600), mm = Math.floor((t % 3600) / 60), ss = t % 60;
    return (hh ? hh + '-' + String(mm).padStart(2, '0') : String(mm)) + '-' + String(ss).padStart(2, '0');
  };

  /* ═══════════════════════════ 3. 엔진 ═══════════════════════════ */

  // 공유 DOM 감시: 추가된 요소를 모아 250ms 단위로 구독자에게 전달
  const DomWatch = (() => {
    const subs = new Set();
    let queue = [], overflow = false, mo = null, starting = false;
    const flush = throttle(() => {
      const nodes = queue, of = overflow;
      queue = []; overflow = false;
      for (const fn of subs) fn(nodes, of);
    }, 250);
    const start = () => onReady(() => {
      mo = newMO((recs) => {
        for (const r of recs) {
          for (const n of r.addedNodes) {
            if (n.nodeType !== 1) continue;
            if (queue.length < 400) queue.push(n); else overflow = true;
          }
        }
        if (queue.length || overflow) flush();
      });
      mo.observe(document.documentElement, { childList: true, subtree: true });
    });
    return {
      on(fn) { const g = Health.guard(fn); subs.add(g); if (!mo && !starting) { starting = true; start(); } return () => subs.delete(g); },
    };
  })();
  // 요소 대기: 즉시 → DOMContentLoaded 시점 → 이후 DOM 변경 (파서가 만든 요소도 놓치지 않음)
  const waitFor = (sel, cb) => {
    let done = false, off = null;
    const tryFind = () => {
      if (done) return;
      const e = document.querySelector(sel);
      if (!e) return;
      done = true;
      if (off) off();
      cb(e);
    };
    tryFind();
    if (done) return;
    off = DomWatch.on(tryFind);
    onReady(tryFind);
  };

  // history 후킹: 필터(차단 판단) + 주소 변경 알림 (SPA 대응)
  const UrlWatch = (() => {
    const subs = new Set();
    let last = location.href;
    const check = () => {
      if (location.href === last) return;
      const prev = last;
      last = location.href;
      for (const fn of subs) fn(location.href, prev);
    };
    return {
      check,
      on(fn) {
        HistoryHook.install();
        if (!subs.size) { listen(window, 'popstate', check); listen(window, 'hashchange', check); }
        subs.add(Health.guard(fn));
      },
    };
  })();
  const HistoryHook = (() => {
    const filters = [];
    let installed = false;
    return {
      install() {
        if (installed) return;
        installed = true;
        const push = function pushState(state, title, url) {
          for (const f of filters) { try { if (f(url) === false) return undefined; } catch (_) {} }
          const r = N.pushState.apply(this, arguments);
          queueMicrotask(UrlWatch.check);
          return r;
        };
        const replace = function replaceState() {
          const r = N.replaceState.apply(this, arguments);
          queueMicrotask(UrlWatch.check);
          return r;
        };
        History.prototype.pushState = stealth(push, N.pushState);
        History.prototype.replaceState = stealth(replace, N.replaceState);
      },
      addFilter(fn) { this.install(); filters.push(Health.guard(fn)); },
    };
  })();

  // 사이트의 "취소(preventDefault/returnValue/인라인 return false)"를 규칙에 따라 무력화
  const EventGuard = (() => {
    const rules = [];
    const types = new Set();
    let installed = false;
    const ignore = (ev) => {
      if (!types.has(ev.type)) return false;
      for (const r of rules) { try { if (r(ev)) return true; } catch (_) {} }
      return false;
    };
    const install = () => {
      installed = true;
      const pd = function preventDefault() {
        if (ignore(this)) { Stats.inc('blocksBypassed'); return undefined; }
        return N.preventDefault.call(this);
      };
      Event.prototype.preventDefault = stealth(pd, N.preventDefault);
      const rv = Object.getOwnPropertyDescriptor(Event.prototype, 'returnValue');
      if (rv && rv.set && rv.configurable) {
        const set = function (v) {
          if ((v === false || this.type === 'beforeunload') && ignore(this)) return;
          rv.set.call(this, v);
        };
        Object.defineProperty(Event.prototype, 'returnValue', {
          configurable: true, enumerable: rv.enumerable, get: rv.get, set: stealth(set, rv.set),
        });
      }
    };
    return {
      add(evTypes, rawRule) {
        if (!installed) install();
        const rule = Health.guard(rawRule);
        rules.push(rule);
        for (const type of evTypes) {
          types.add(type);
          listen(window, type, (e) => {
            if (!rule(e)) return;
            const prop = 'on' + type; // oncontextmenu="return false" 등 인라인 차단 제거
            for (const n of e.composedPath()) if (n && n[prop]) n[prop] = null;
          }, true);
        }
      },
    };
  })();

  // 링크 엔진: 경유 링크 풀기 · 추적 파라미터 제거 · 사이트별 보정
  const Links = (() => {
    const TRACK = new Set([
      'fbclid', 'gclid', 'gclsrc', 'dclid', 'gbraid', 'wbraid', 'msclkid', 'yclid', 'igshid', 'igsh',
      'mc_cid', 'mc_eid', '_hsenc', '_hsmi', 'mkt_tok', 'oly_anon_id', 'oly_enc_id', 'vero_id',
      'rb_clickid', 's_cid', 'twclid', 'ttclid', 'li_fat_id', '_openstat', 'napm', 'srsltid', 'epik',
    ]);
    const HOST_TRACK = [
      [/(^|\.)(youtube\.com|youtu\.be)$/, ['si', 'feature', 'pp']],
      [/(^|\.)spotify\.com$/, ['si']],
      [/(^|\.)(twitter|x)\.com$/, ['ref_src', 'ref_url', 's', 't']],
      // 쿠팡: 상품 식별값(itemId, vendorItemId)과 검색어(q)는 보존, 유입·광고 추적값만 제거
      [/(^|\.)coupang\.com$/, ['src', 'spec', 'addtag', 'ctag', 'lptag', 'itime', 'wpcid', 'wref', 'wtime', 'mcid', 'placementid',
        'clickbeacon', 'campaignid', 'puidtype', 'contentcategory', 'imgsize', 'pageid', 'deviceid', 'contenttype', 'subid',
        'impressionid', 'campaigntype', 'requestid', 'contentkeyword', 'subparam', 'traceid', 'sourcetype', 'sharesource',
        'sharechannel', 'trcid', 'trid']],
    ];
    const KNOWN = [
      { host: /^(www\.|m\.)?google\.[a-z.]+$/, path: /^\/url$/, params: ['q', 'url'] },
      { host: /^(l|lm)\.facebook\.com$/, path: /^\/l\.php$/, params: ['u'] },
      { host: /^l\.instagram\.com$/, path: /^\/?$/, params: ['u'] },
      { host: /^l\.threads\.(net|com)$/, path: /^\/?$/, params: ['u'] },
      { host: /^(www\.|m\.)?youtube\.com$/, path: /^\/redirect$/, params: ['q'] },
      { host: /^out\.reddit\.com$/, path: /.*/, params: ['url'] },
      { host: /^steamcommunity\.com$/, path: /^\/linkfilter\/?$/, params: ['url', 'u'] },
      { host: /^(html\.)?duckduckgo\.com$/, path: /^\/l\/?$/, params: ['uddg'] },
      { host: /^away\.vk\.com$/, path: /^\/away\.php$/, params: ['to'] },
      { host: /^slack-redir\.net$/, path: /^\/link$/, params: ['url'] },
      { host: /^(www\.)?linkedin\.com$/, path: /^\/redir\/redirect/, params: ['url'] },
      { host: /^(m\.)?search\.naver\.com$/, path: /^\/p\/crd\/rd$/, params: ['u'] },
      { host: /^link\.zhihu\.com$/, path: /^\/?$/, params: ['target'] },
      { host: /^(www\.)?pixiv\.net$/, path: /^\/jump\.php$/, params: ['url'] },
      { host: /^t\.umblr\.com$/, path: /^\/redirect$/, params: ['z'] },
    ];
    const GENERIC_PATH = /\/(redirect|redir|out|outlink|outgoing|away|go|goto|link|r|url|click|jump|leave|exit)(\.php|\.aspx?|\.jsp|\.html?)?\/?$/i;
    const GENERIC_PARAMS = ['url', 'u', 'q', 'to', 'target', 'dest', 'destination', 'link', 'goto', 'redirect', 'redirect_url', 'href', 'r'];
    const AUTHISH = /(log(in|out)|sign(in|out|up)|auth|oauth|sso|account|session|callback|consent|verify|password|checkout|payment)/i;
    const NAVER_CR = /^\s*(return\s+)?(goOtherCR|nclk(_v2)?|clickcr)\([^;]*\)\s*;?\s*(return\s+true\s*;?)?\s*$/;

    const parse = (href) => { try { return new URL(href, location.href); } catch (_) { return null; } };
    const decode = (s) => { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch (_) { return s; } };

    function strip(href) {
      const u = parse(href);
      if (!u || !/^https?:$/.test(u.protocol) || u.search.length < 2) return null;
      const extra = [];
      for (const [re, ps] of HOST_TRACK) if (re.test(u.hostname)) extra.push(...ps);
      let changed = false;
      const kept = u.search.slice(1).split('&').filter((p) => {
        const k = decode(p.split('=')[0]).toLowerCase();
        const drop = k.startsWith('utm_') || TRACK.has(k) || extra.includes(k);
        if (drop) changed = true;
        return !drop;
      });
      if (!changed) return null;
      u.search = kept.length ? '?' + kept.join('&') : '';
      return u.href;
    }
    function unwrapOnce(href, generic) {
      const u = parse(href);
      if (!u || !/^https?:$/.test(u.protocol)) return null;
      for (const r of KNOWN) {
        if (!r.host.test(u.hostname) || !r.path.test(u.pathname)) continue;
        for (const p of r.params) {
          const v = u.searchParams.get(p);
          if (v && /^https?:\/\//i.test(v)) return v;
        }
      }
      if (generic && GENERIC_PATH.test(u.pathname) && !AUTHISH.test(u.hostname + u.pathname)) {
        for (const p of GENERIC_PARAMS) {
          const v = u.searchParams.get(p);
          if (!v || !/^https?:\/\//i.test(v)) continue;
          const t = parse(v);
          if (t && t.hostname !== u.hostname) return t.href;
        }
      }
      return null;
    }
    function unwrap(href, generic) {
      let cur = href, hops = 0, next;
      while (hops < 3 && (next = unwrapOnce(cur, generic))) { cur = next; hops++; }
      return hops ? cur : null;
    }

    const opts = { unwrap: false, generic: false, strip: false, naver: false, shorts: false, newTab: false };
    let installed = false;
    function fix(a) {
      if (typeof a.href !== 'string') return; // SVG <a>
      let touched = false;
      if (a.hasAttribute('ping')) { a.removeAttribute('ping'); touched = true; }
      const md = a.getAttribute('onmousedown');
      if (md && /\b(rwt|clk)\(/.test(md)) { a.removeAttribute('onmousedown'); touched = true; }
      if (opts.naver) {
        const oc = a.getAttribute('onclick');
        if (oc && NAVER_CR.test(oc) && /^https?:/i.test(a.href)) { a.removeAttribute('onclick'); touched = true; }
      }
      const raw = a.getAttribute('href');
      if (!raw || /^(javascript:|#|mailto:|tel:|sms:|intent:|data:|blob:)/i.test(raw)) return;
      let next = a.href;
      if (opts.unwrap) { const r = unwrap(next, opts.generic); if (r) next = r; }
      if (opts.strip) { const c = strip(next); if (c) next = c; }
      if (opts.shorts) {
        const m = next.match(/^(https?:\/\/[^/]*youtube\.com)\/shorts\/([\w-]{6,})/);
        if (m) next = m[1] + '/watch?v=' + m[2];
      }
      if (next !== a.href) { a.setAttribute('href', next); touched = true; }
      if (touched && !a.__jeangCounted) { a.__jeangCounted = true; Stats.inc('linksCleaned'); }
    }
    function install() {
      if (installed) return;
      installed = true;
      const onAct = (e) => {
        const t = elOf(e.target);
        const a = t && t.closest && !isOurUI(t) && t.closest('a[href]');
        if (!a) return;
        fix(a);
        if (e.type === 'click' && opts.newTab && a.target === '_blank' && !e.ctrlKey && !e.metaKey && !e.shiftKey &&
            /^https?:/i.test(a.href) && !a.hasAttribute('download')) {
          a.removeAttribute('target');
          Stats.inc('newTabPrevented');
        }
      };
      ['touchstart', 'mousedown', 'click', 'auxclick', 'contextmenu', 'focusin'].forEach((t) =>
        listen(document, t, onAct, { capture: true, passive: true }));
    }
    return {
      strip, unwrap,
      enable(o) { Object.assign(opts, o); install(); },
    };
  })();

  // 오버레이 엔진: 화면 위 레이어를 좌표로 탐지(elementsFromPoint) → 규칙에 맞으면 "닫기" 클릭 또는 숨김
  const Overlay = (() => {
    const rules = [];
    let started = false;
    const area = (el) => {
      const r = el.getBoundingClientRect();
      const w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
      const hh = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
      return (w * hh) / ((innerWidth * innerHeight) || 1);
    };
    const isLayer = (el) => {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false;
      // sticky는 문서 흐름 안의 헤더라 제외 — 진짜 팝업은 fixed 또는 높은 z-index의 absolute
      return cs.position === 'fixed' || (cs.position === 'absolute' && (parseInt(cs.zIndex, 10) || 0) >= 100);
    };
    const hide = (el) => { el.style.setProperty('display', 'none', 'important'); el.setAttribute('data-jeang-hidden', ''); };
    const label = (el) => (el.textContent || '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '');
    const unlockScroll = () => {
      for (const el of [document.documentElement, document.body]) {
        if (!el) continue;
        const cs = getComputedStyle(el);
        if (cs.overflow === 'hidden' || cs.overflowY === 'hidden') el.style.setProperty('overflow', 'auto', 'important');
        if (el === document.body && cs.position === 'fixed') {
          const top = parseInt(el.style.top, 10);
          el.style.setProperty('position', 'static', 'important');
          el.style.top = '';
          if (top < 0) window.scrollTo(0, -top);
        }
      }
      document.querySelectorAll('body > *').forEach((el) => {
        if (/blur/.test(getComputedStyle(el).filter)) el.style.setProperty('filter', 'none', 'important');
      });
    };
    const hideBackdrops = () => {
      const seen = new Set();
      for (const el of document.elementsFromPoint(innerWidth / 2, innerHeight / 2)) {
        if (seen.has(el) || el === document.body || el === document.documentElement || isOurUI(el)) continue;
        seen.add(el);
        if ((el.textContent || '').trim().length > 10 || el.querySelector('video, img, iframe, canvas')) continue;
        if (isLayer(el) && area(el) >= 0.6) hide(el);
      }
    };
    // 탐지 지점에서 바깥쪽으로 올라가며, 규칙 텍스트를 가진 가장 바깥 레이어(모달 크기)를 고름
    const findLayer = (start, rule) => {
      let el = start, best = null, depth = 0;
      while (el && el !== document.body && el !== document.documentElement && depth++ < 20) {
        if (isLayer(el)) {
          const text = label(el);
          if (text.length < (rule.maxText || 1800) && rule.re.test(text) && area(el) >= rule.minArea &&
              !(rule.avoid && el.querySelector(rule.avoid))) best = el;
        }
        el = el.parentElement;
      }
      return best;
    };
    const handle = (layer, rule) => {
      const btn = rule.dismiss && [...layer.querySelectorAll('button, a, [role="button"], [onclick]')]
        .find((b) => { const t = label(b).trim(); return t.length < 40 && rule.dismiss.test(t); });
      // 안전조건: 작은 레이어(헤더 등)는 "닫기/웹으로" 버튼이 있을 때만 처리
      if (!btn && rule.needDismissBelow && area(layer) < rule.needDismissBelow) {
        rule.skipped.add(layer); // 이 규칙으로는 다시 검사하지 않음 (DOM에 흔적 남기지 않음)
        return false;
      }
      if (btn) btn.click();
      if (layer.isConnected && isLayer(layer)) hide(layer);
      Stats.inc(rule.stat);
      log('overlay removed', rule.stat, layer);
      return true;
    };
    const POINTS = [[0.5, 0.5], [0.5, 0.25], [0.5, 0.75], [0.5, 0.94], [0.5, 0.04]];
    const probe = () => {
      if (!document.body || !rules.length) return;
      let acted = false;
      const done = new Set();
      for (const [px, py] of POINTS) {
        for (const el of document.elementsFromPoint(innerWidth * px, innerHeight * py).slice(0, 8)) {
          if (done.has(el) || isOurUI(el)) continue;
          done.add(el);
          for (const rule of rules) {
            const layer = findLayer(el, rule);
            if (layer && !layer.hasAttribute('data-jeang-hidden') && !rule.skipped.has(layer) && handle(layer, rule)) {
              acted = true;
              if (rule.backdrop) hideBackdrops();
            }
          }
        }
      }
      if (acted) unlockScroll();
    };
    const queue = throttle(probe, 300);
    const start = () => {
      if (started) return;
      started = true;
      onLoad(() => {
        probe();
        [1500, 4000, 8000, 15000, 30000].forEach((t) => later(probe, t));
        DomWatch.on(queue);
        // 모달은 body/html의 class·style 변경과 함께 뜨는 경우가 많음
        const mo = newMO(queue);
        mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
        if (document.body) mo.observe(document.body, { attributes: true, attributeFilter: ['class', 'style'] });
        listen(window, 'scroll', throttle(probe, 1500), { passive: true });
      });
    };
    return { add(rule) { rule.skipped = new WeakSet(); rules.push(rule); start(); } };
  })();

  // 미디어 허브: 현재 주 영상 추적, 재생 이벤트 구독
  const VideoHub = (() => {
    let current = null;
    const subs = new Set();
    const loadedAt = new WeakMap();
    const isMain = (v) => {
      if (!(v instanceof HTMLVideoElement)) return false;
      const r = v.getBoundingClientRect();
      return r.width >= 160 && r.height >= 90 && !(v.muted && v.loop && !v.controls);
    };
    listen(document, 'play', (e) => {
      const m = e.target;
      if (!(m instanceof HTMLMediaElement)) return;
      if (isMain(m)) current = m;
      for (const fn of subs) fn(m);
    }, true);
    listen(document, 'loadstart', (e) => {
      if (e.target instanceof HTMLMediaElement) loadedAt.set(e.target, performance.now());
    }, true);
    return {
      get current() { return current && current.isConnected ? current : null; },
      isMain,
      onPlay(fn) { subs.add(Health.guard(fn)); },
      justLoaded: (v) => performance.now() - (loadedAt.get(v) || -1e9) < 2000,
    };
  })();

  // 배속 서비스: 설정 즉시 동기 저장(ratechange 이벤트 지연과 무관), 범위 검증, 페이지 이탈 시 최종 저장
  const Rate = (() => {
    const subs = new Set();
    const clamp = (r) => Math.min(4, Math.max(0.25, Math.round(r * 100) / 100));
    let remember = false, desired = 1, hooked = false;
    const save = (r) => {
      if (!(r > 0) || r > 4) return; // 광고 16배 등은 기억하지 않음
      const c = clamp(r);
      if (c === desired) return;
      desired = c;
      if (remember) updateSite((x) => { if (c === 1) delete x.videoRate; else x.videoRate = c; });
      for (const fn of subs) fn(c);
    };
    return {
      get desired() { return desired; },
      enableMemory(initial) {
        remember = true;
        desired = initial > 0 ? clamp(initial) : 1;
        if (hooked) return;
        hooked = true;
        listen(window, 'pagehide', () => {
          const v = VideoHub.current;
          if (v && !VideoHub.justLoaded(v)) save(v.playbackRate);
        });
      },
      set(v, r, toast = true) {
        const c = clamp(r);
        if (v) v.playbackRate = c;
        save(c);
        if (toast) Toast.show(fmtRate(c));
        return c;
      },
      follow: save, // 사이트 자체 메뉴로 바뀐 배속 반영
      onChange(fn) { subs.add(Health.guard(fn)); },
    };
  })();

  /* ═══════════════════════════ 4. 모듈 ═══════════════════════════ */
  const Modules = [];
  const define = (m) => Modules.push(m);
  const GROUPS = { read: '읽기', privacy: '링크 · 개인정보', browse: '브라우징', video: '동영상', youtube: '유튜브' };

  /* ── 읽기 ── */
  define({
    id: 'copyUnlock', group: 'read', default: true,
    name: '복사 · 선택 · 길게누르기 해제',
    desc: '블로그/카페의 복사·우클릭·드래그 차단과 강제 "출처" 삽입을 무력화. 입력창·편집기는 그대로',
    when: () => !onDomain(UNLOCK_SKIP),
    run() {
      // dragstart는 제외: 슬라이더가 이미지 끌림 방지용으로 쓰는 경우가 많아 풀면 오히려 불편
      const T = new Set(['contextmenu', 'copy', 'cut', 'selectstart']);
      EventGuard.add([...T], (ev) => T.has(ev.type) && !isEditable(ev.target) && !isOurUI(ev.target));
      // CSS user-select:none — 본문이 실제로 막혀 있을 때만 해제 (일반 UI 오작동 방지)
      let done = false;
      const blocked = (el) => { const cs = getComputedStyle(el); return cs.userSelect === 'none' || cs.webkitUserSelect === 'none'; };
      const check = () => {
        if (done || !document.body) return;
        const cand = [document.documentElement, document.body];
        document.querySelectorAll('article, main, p, pre, blockquote, [class*="content"], [id*="content"], [class*="post"], [class*="view"], [class*="article"]')
          .forEach((el, i) => { if (i < 80) cand.push(el); });
        const hit = cand.some((el) => blocked(el) &&
          (el === document.documentElement || el === document.body || (el.textContent || '').trim().length > 40));
        if (!hit) return;
        done = true;
        Css.add(document, 'html, body, body *:not(button):not([role="button"]):not(input):not(textarea):not(select):not(img):not(svg):not(video):not(canvas) {' +
          '-webkit-user-select: text !important; user-select: text !important; -webkit-touch-callout: default !important; }');
        Stats.inc('selectUnlocked');
      };
      onReady(check);
      onLoad(() => { check(); later(check, 2000); });
      UrlWatch.on(() => later(check, 800));
    },
  });

  define({
    id: 'pasteUnlock', group: 'read', default: false,
    name: '붙여넣기 차단 해제',
    desc: '비밀번호 확인칸 등에서 막아둔 붙여넣기 허용 (일부 자동서식 입력칸은 두 번 붙을 수 있어 기본 꺼짐)',
    run() {
      EventGuard.add(['paste'], (ev) => {
        const el = elOf(ev.target);
        return ev.type === 'paste' && !!el && !el.isContentEditable && !!(el.closest && el.closest('input, textarea'));
      });
    },
  });

  define({
    id: 'zoomUnlock', group: 'read', default: true, top: true,
    name: '확대 허용',
    desc: 'user-scalable=no 로 막힌 두 손가락 확대 허용 (지도·그림판 제외)',
    when: () => !onDomain(ZOOM_SKIP) && !ENV.isGoogleMaps,
    run() {
      const fix = (m) => {
        const c = m.getAttribute('content') || '';
        let changed = false;
        const out = c.split(/[,;]/).map((s) => s.trim()).filter(Boolean).filter((pair) => {
          const [k, v = ''] = pair.split('=').map((x) => x.trim().toLowerCase());
          if (k === 'user-scalable' && (v === 'no' || v === '0')) { changed = true; return false; }
          if (k === 'maximum-scale' && parseFloat(v) < 5) { changed = true; return false; }
          return true;
        });
        if (!changed) return;
        out.push('maximum-scale=10', 'user-scalable=yes');
        m.setAttribute('content', out.join(', '));
        Stats.inc('zoomUnlocked');
      };
      const scan = () => document.querySelectorAll('meta[name="viewport" i]').forEach(fix);
      onReady(() => {
        scan();
        newMO(scan).observe(document.head || document.documentElement,
          { childList: true, subtree: true, attributes: true, attributeFilter: ['content'] });
      });
    },
  });

  /* ── 링크 · 개인정보 ── */
  define({
    id: 'redirectUnwrap', group: 'privacy', default: true,
    name: '경유 링크 풀기',
    desc: '구글·페이스북·인스타·스레드·유튜브·레딧·네이버 등 중간 경유/추적 주소 → 원래 주소로 바로 이동',
    run() { Links.enable({ unwrap: true }); },
  });
  define({
    id: 'redirectGeneric', group: 'privacy', default: true,
    name: '경유 링크 자동 판별',
    desc: '목록에 없는 사이트도 /redirect?url=… 형태의 외부 이동 링크를 판별해서 풀기 (로그인·결제 경로는 제외)',
    run() { Links.enable({ unwrap: true, generic: true }); },
  });
  define({
    id: 'trackingStrip', group: 'privacy', default: true,
    name: '추적 파라미터 제거',
    desc: 'utm_*, fbclid, gclid, 유튜브 si, 쿠팡 추적값 등을 주소창과 링크에서 제거 (나머지는 그대로 보존)',
    run() {
      Links.enable({ strip: true });
      if (ENV.top) {
        onLoad(() => {
          const c = Links.strip(location.href);
          if (c) { try { N.replaceState.call(history, history.state, '', c); Stats.inc('urlCleaned'); } catch (_) {} }
        });
      }
    },
  });
  define({
    id: 'naverTracking', group: 'privacy', default: true,
    name: '네이버 클릭 추적 제거',
    desc: '검색결과의 goOtherCR/nclk/clickcr 추적 전용 onclick 제거 (다른 동작이 섞인 것은 유지)',
    when: () => ENV.isNaver,
    run() { Links.enable({ naver: true }); },
  });
  define({
    id: 'newTabToSame', group: 'privacy', default: false,
    name: '새 탭 대신 현재 탭에서 열기',
    desc: '탭이 계속 쌓이는 사이트용. target=_blank 링크를 현재 탭에서 열기',
    run() { Links.enable({ newTab: true }); },
  });

  /* ── 브라우징 ── */
  define({
    id: 'backTrap', group: 'browse', default: true,
    name: '뒤로가기 가로채기 차단',
    desc: '누르지도 않았는데 같은 페이지 기록을 쌓아 못 나가게 하는 것 차단. 정상 페이지 이동은 그대로',
    when: () => !!navigator.userActivation,
    run() {
      const ua = navigator.userActivation;
      const JUNK = new Set(['', '#', '#none', '#back', '#!', '#;', '#close', '#popup']);
      HistoryHook.addFilter((url) => {
        if (ua.isActive) return true;
        const cur = new URL(location.href);
        const tgt = url == null ? cur : new URL(String(url), location.href);
        const same = tgt.origin === cur.origin && tgt.pathname === cur.pathname && tgt.search === cur.search;
        if (same && (tgt.hash === cur.hash || JUNK.has(tgt.hash))) { Stats.inc('trapsBlocked'); return false; }
        return true;
      });
    },
  });
  define({
    id: 'leaveConfirmBlock', group: 'browse', default: false,
    name: '"페이지를 나가시겠습니까?" 차단',
    desc: '나갈 때 뜨는 확인창 차단 (작성 중인 글 보호 기능도 꺼지므로 기본 꺼짐)',
    run() {
      EventGuard.add(['beforeunload'], (ev) => {
        if (ev.type !== 'beforeunload') return false;
        Stats.inc('leaveBlocked');
        return true;
      });
    },
  });
  define({
    id: 'antiAdblock', group: 'browse', default: true,
    name: '광고차단 감지 팝업 제거',
    desc: '"광고 차단을 꺼주세요" 팝업과 배경막 제거, 스크롤 잠금·흐림 해제',
    run() {
      Overlay.add({
        stat: 'adblockWalls', minArea: 0.12, backdrop: true, avoid: 'video, article',
        re: /(ad\s*-?\s*block|ad\s*blocker|광고\s*차단|애드\s*블(록|럭)|광고를?\s*(허용|꺼|해제)|allow\s+ads|disable\s+(your\s+)?(ad|content)\s*-?\s*blocker|whitelist\s+(this|our)\s+site)/i,
        dismiss: /^(닫기|확인|close|×|✕|x|dismiss|continue( without)?.*)$/i,
      });
    },
  });
  define({
    id: 'appNag', group: 'browse', default: true,
    name: '"앱으로 보기" 유도 닫기',
    desc: '앱 설치/앱으로 열기 레이어·하단 배너에서 "웹으로 볼게요"를 대신 눌러주거나 숨김',
    run() {
      Overlay.add({
        stat: 'appNags', minArea: 0.04, backdrop: true, maxText: 600, needDismissBelow: 0.25,
        avoid: 'input:not([type="hidden"]), textarea, nav, [role="navigation"], [role="search"], video',
        re: /(앱으로\s*(보기|열기|이동|계속|보면)|앱에서\s*(보기|열기|계속|보면)|앱\s*설치|앱\s*다운|APP\s*으로|open\s+in\s+(the\s+)?app|open\s+app|get\s+the\s+app|use\s+the\s+app|download\s+(the\s+)?app)/i,
        dismiss: /(모바일\s*웹|웹으로|브라우저로|계속\s*(볼게요|보기|이용)|괜찮아요|다음에|나중에|오늘\s*(하루|그만)|닫기|not\s+now|no\s+thanks|continue\s+(in|on|with)\s+(the\s+)?(browser|web|mobile)|stay\s+on\s+web|^close$|^×$|^✕$)/i,
      });
    },
  });
  define({
    id: 'scrollTop', group: 'browse', default: true, top: true,
    name: '맨 위로 버튼',
    desc: '긴 페이지에서 위로 스크롤할 때만 잠깐 나타나는 ↑ 버튼',
    run() {
      onReady(() => {
        const s = shadowHost('jeang-top', 'button{width:42px;height:42px;border-radius:50%;border:0;background:rgba(0,0,0,.55);color:#fff;' +
          'font:700 18px/1 system-ui,sans-serif;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:opacity .25s,transform .25s}' +
          '.off{opacity:0;pointer-events:none;transform:translateY(8px)}.on{opacity:.85}',
        'position:fixed;right:12px;bottom:88px;z-index:2147483645;');
        let t = 0, lastY = scrollY, frame = 0, downAt = 0, held = false;
        const hideBtn = () => { btn.className = 'off'; };
        // 탭: 맨 위로 · 길게: 맨 아래로
        const btn = h('button', {
          class: 'off', 'aria-label': '맨 위로 (길게 누르면 맨 아래로)',
          onpointerdown: () => { downAt = performance.now(); },
          onpointerup: () => { held = performance.now() - downAt >= 500; },
          onclick: () => {
            const bottom = held;
            held = false;
            window.scrollTo({ top: bottom ? document.documentElement.scrollHeight : 0, behavior: 'smooth' });
            Stats.inc(bottom ? 'scrolledBottom' : 'scrolledTop');
            hideBtn();
          },
        }, '↑');
        s.root.append(btn);
        listen(window, 'scroll', () => {
          if (frame) return;
          frame = raf(() => {
            frame = 0;
            const y = scrollY, up = y < lastY - 6;
            lastY = y;
            if (y > innerHeight * 2 && up) {
              mount(s.host);
              btn.className = 'on';
              clearTimeout(t);
              t = later(hideBtn, 2500);
            } else if (y < innerHeight) hideBtn();
          });
        }, { passive: true });
      });
    },
  });

  define({
    id: 'bootNotice', group: 'browse', default: true, top: true,
    name: '작동 확인 알림',
    desc: '스크립트가 이 사이트에서 실행되면 처음 한 번(버전마다) 아래쪽에 "✓ Jeang 작동 중" 표시 — 설치 확인용',
    run() {
      const KEY = 'jeang:seen';
      let seen = null;
      try { seen = localStorage.getItem(KEY); } catch (_) { return; } // 저장소를 못 쓰면 매번 뜨게 되므로 생략
      if (seen === VERSION) return;
      onLoad(() => later(() => {
        try { localStorage.setItem(KEY, VERSION); } catch (_) { return; }
        Toast.show('✓ Jeang Toolkit v' + VERSION + ' 작동 중\n설정: 주소 끝에 #jeang', 3000);
      }, 700));
    },
  });

  /* ── 동영상 ── */
  define({
    id: 'videoPanel', group: 'video', default: true,
    name: '동영상 컨트롤 패널',
    desc: '영상 재생 시 오른쪽 버튼 — 탭: 메뉴(배속 0.5~3배, ±10초, PiP, 반복, 설정) / 길게: PiP. 사이트별 배속 기억',
    run() {
      const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
      let ui = null;
      Rate.enableMemory(site.videoRate);
      Rate.onChange(() => { if (ui) ui.render(); });
      const cur = () => VideoHub.current;
      const setRate = (r) => Rate.set(cur(), r);
      const seek = (d) => {
        const v = cur(); if (!v) return;
        v.currentTime = Math.max(0, Math.min((isFinite(v.duration) ? v.duration : Infinity), v.currentTime + d));
        Toast.show((d > 0 ? '+' : '') + d + '초');
      };
      const pip = () => {
        const v = cur(); if (!v) return;
        v.removeAttribute('disablepictureinpicture');
        try { v.disablePictureInPicture = false; } catch (_) {}
        if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
        else if (v.requestPictureInPicture) v.requestPictureInPicture().catch(() => Toast.show('이 브라우저/영상은 PiP 미지원'));
        else Toast.show('이 브라우저는 PiP 미지원');
      };
      const toggleLoop = () => { const v = cur(); if (!v) return; v.loop = !v.loop; Toast.show(v.loop ? '반복 켜짐' : '반복 꺼짐'); if (ui) ui.render(); };
      // 현재 화면 캡처 → PNG 저장 (보호된/교차 출처 영상은 브라우저가 막으므로 안내)
      const snapshot = () => {
        const v = cur();
        if (!v) return;
        if (v.readyState < 2 || !v.videoWidth) { Toast.show('아직 캡처할 화면이 없어요'); return; }
        try {
          const c = N.createElement.call(document, 'canvas');
          c.width = v.videoWidth;
          c.height = v.videoHeight;
          c.getContext('2d').drawImage(v, 0, 0);
          c.toBlob(Health.guard((blob) => {
            if (!blob) { Toast.show('이 영상은 캡처할 수 없어요'); return; }
            const name = ((document.title || 'video').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'video') + ' ' + fmtClock(v.currentTime) + '.png';
            const a = h('a', { href: URL.createObjectURL(blob), download: name });
            a.click();
            later(() => URL.revokeObjectURL(a.href), 5000);
            Stats.inc('snapshots');
            Toast.show('캡처 저장: ' + name);
          }), 'image/png');
        } catch (_) { Toast.show('이 영상은 캡처할 수 없어요 (보호된 영상)'); }
      };
      // 링크 복사: 유튜브는 "지금 시간부터" 링크, 그 외는 추적값 없는 페이지 주소
      const ytId = () => {
        if (!ENV.isYouTube) return null;
        const q = new URLSearchParams(location.search).get('v');
        if (q) return q;
        const m = location.pathname.match(/^\/(shorts|live|embed)\/([\w-]{6,})/);
        return m ? m[2] : null;
      };
      const copyLink = () => {
        const v = cur();
        const t = v ? Math.floor(v.currentTime) : 0;
        const id = ytId();
        const url = id ? 'https://youtu.be/' + id + (t > 0 ? '?t=' + t : '') : (Links.strip(location.href) || location.href).split('#')[0];
        Clip.write(url).then(Health.guard((ok) => {
          Stats.inc('linksCopied');
          Toast.show((ok ? (id && t > 0 ? '현재 시간 링크 복사됨' : '링크 복사됨') : '복사 실패 — 직접 복사하세요') + '\n' + url, 3000);
        }));
      };

      const CSS = `
        .fab{width:44px;height:44px;border-radius:50%;border:0;background:rgba(0,0,0,.6);color:#fff;font:700 13px/1 system-ui,sans-serif;
          cursor:pointer;-webkit-tap-highlight-color:transparent;-webkit-touch-callout:none;user-select:none;touch-action:manipulation;transition:opacity .3s}
        .fab.on{opacity:.92}.fab.dim{opacity:.3}.fab.off{opacity:0;pointer-events:none}
        .menu{position:absolute;right:52px;top:50%;transform:translateY(-50%);background:rgba(24,24,24,.94);color:#fff;border-radius:14px;
          padding:8px;width:208px;box-shadow:0 4px 18px rgba(0,0,0,.4);font:600 13px/1 system-ui,sans-serif}
        .menu[hidden]{display:none}
        .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:6px}
        .row{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
        .menu button{border:0;border-radius:9px;background:rgba(255,255,255,.12);color:#fff;font:inherit;padding:9px 0;cursor:pointer}
        .menu button.act{background:#2e7d32}
        .row2{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:6px}
        .cfg{width:100%;margin-top:6px}`;

      const build = () => {
        const s = shadowHost('jeang-video', CSS, 'position:fixed;right:8px;top:40%;z-index:2147483646;');
        const fab = h('button', { class: 'fab off', 'aria-label': '동영상 메뉴' }, '1×');
        const speedBtns = SPEEDS.map((r) => h('button', { onclick: () => { setRate(r); close(); } }, fmtRate(r)));
        const loopBtn = h('button', { onclick: toggleLoop }, '반복');
        const menu = h('div', { class: 'menu', hidden: true },
          h('div', { class: 'grid' }, speedBtns),
          h('div', { class: 'row' },
            h('button', { onclick: () => seek(-10) }, '−10'),
            h('button', { onclick: () => seek(10) }, '+10'),
            h('button', { onclick: () => { pip(); close(); } }, 'PiP'),
            loopBtn),
          h('div', { class: 'row2' },
            h('button', { onclick: () => { snapshot(); close(); } }, '📷 캡처'),
            h('button', { onclick: () => { copyLink(); close(); } }, ENV.isYouTube ? '🔗 시간 링크' : '🔗 링크')),
          h('button', { class: 'cfg', onclick: () => { close(); Panel.open(); } }, '⚙ Jeang 설정'));
        s.root.append(menu, fab);

        let fadeT = 0, downAt = 0;
        const close = () => { menu.hidden = true; };
        const render = () => {
          const v = cur();
          fab.textContent = fmtRate(v ? v.playbackRate : Rate.desired);
          speedBtns.forEach((b, i) => { b.className = v && Math.abs(v.playbackRate - SPEEDS[i]) < 0.01 ? 'act' : ''; });
          loopBtn.className = v && v.loop ? 'act' : '';
        };
        const wake = () => {
          mount(s.host);
          fab.className = 'fab on';
          clearTimeout(fadeT);
          fadeT = later(() => {
            if (!menu.hidden) return;
            const v = cur();
            fab.className = 'fab ' + (v && !v.paused ? 'dim' : 'off');
          }, 3000);
        };
        listen(fab, 'pointerdown', () => { downAt = performance.now(); });
        listen(fab, 'pointerup', () => {
          if (performance.now() - downAt >= 500) { close(); pip(); } else { menu.hidden = !menu.hidden; render(); }
          wake();
        });
        listen(fab, 'contextmenu', (e) => N.preventDefault.call(e));
        listen(document, 'pointerdown', (e) => { if (!menu.hidden && !e.composedPath().includes(s.host)) close(); }, true);
        const remount = () => { if (s.host.isConnected) mount(s.host); };
        listen(document, 'fullscreenchange', remount);
        listen(document, 'webkitfullscreenchange', remount);
        return { render, wake, close };
      };

      VideoHub.onPlay((v) => {
        if (!VideoHub.isMain(v)) return;
        if (Rate.desired !== 1 && Math.abs(v.playbackRate - 1) < 0.01) v.playbackRate = Rate.desired;
        if (!ui) ui = build();
        ui.render();
        ui.wake();
      });
      ['pause', 'ended'].forEach((t) => listen(document, t, (e) => { if (ui && e.target === cur()) ui.wake(); }, true));
      listen(document, 'ratechange', (e) => {
        const v = e.target;
        if (v !== cur()) return;
        if (VideoHub.justLoaded(v)) { // 플레이어가 새 영상에서 1배로 초기화 → 기억한 배속 재적용
          if (Rate.desired !== 1 && Math.abs(v.playbackRate - 1) < 0.01) v.playbackRate = Rate.desired;
        } else Rate.follow(v.playbackRate); // 사이트 자체 메뉴로 바꾼 경우 따라감 (16배 광고 처리값은 무시)
        if (ui) ui.render();
      }, true);
    },
  });
  define({
    id: 'pipUnlock', group: 'video', default: true,
    name: 'PiP 허용',
    desc: '사이트가 막아둔 화면 속 화면(PiP) 허용',
    run() {
      const fix = (v) => {
        if (v.hasAttribute('disablepictureinpicture')) { v.removeAttribute('disablepictureinpicture'); Stats.inc('pipUnlocked'); }
        try { v.disablePictureInPicture = false; } catch (_) {}
      };
      ['loadedmetadata', 'play'].forEach((t) => listen(document, t, (e) => { if (e.target instanceof HTMLVideoElement) fix(e.target); }, true));
      DomWatch.on((nodes) => {
        for (const n of nodes) {
          if (n.tagName === 'VIDEO') fix(n);
          else if (n.querySelectorAll) n.querySelectorAll('video[disablepictureinpicture]').forEach(fix);
        }
      });
    },
  });
  define({
    id: 'singlePlayback', group: 'video', default: true,
    name: '한 번에 하나만 재생',
    desc: '소리 나는 영상/오디오를 틀면 같은 페이지의 다른 소리 나는 미디어를 일시정지',
    run() {
      // 같은 플레이어(영상+오디오 분리형) 판별: 2단계 안의 공통 조상이 body/main이 아니고 미디어가 2개 이하
      const near = (a, b) => {
        let p = a;
        for (let i = 0; i < 2 && p; i++) {
          p = p.parentElement;
          if (!p || p === document.body || p === document.documentElement || /^(MAIN|ARTICLE|SECTION)$/.test(p.tagName)) return false;
          if (p.contains(b)) return p.querySelectorAll('video, audio').length <= 2;
        }
        return false;
      };
      VideoHub.onPlay((m) => {
        if (m.muted) return;
        document.querySelectorAll('video, audio').forEach((o) => {
          if (o === m || o.paused || o.muted || near(o, m)) return;
          o.pause();
          Stats.inc('mediaPaused');
        });
      });
    },
  });
  define({
    id: 'videoKeys', group: 'video', default: true,
    name: '키보드 배속 단축키',
    desc: '키보드 연결 시 ] 빠르게 · [ 느리게 · \\ 1배 (입력 중에는 동작 안 함)',
    run() {
      listen(window, 'keydown', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey || isEditable(e.target)) return;
        const v = VideoHub.current;
        if (!v) return;
        let r;
        if (e.key === ']') r = v.playbackRate + 0.25;
        else if (e.key === '[') r = v.playbackRate - 0.25;
        else if (e.key === '\\') r = 1;
        else return;
        e.stopPropagation();
        N.preventDefault.call(e);
        Rate.set(v, r); // 범위 보정 + 즉시 저장(동영상 패널이 켜져 있으면 사이트별 기억)
      }, true);
    },
  });

  /* ── 유튜브 ── */
  const ytPlayer = (cb) => {
    let player = null;
    const find = () => waitFor('#movie_player, .html5-video-player', (p) => { if (p !== player) { player = p; cb(p); } });
    find();
    UrlWatch.on(() => { if (!player || !player.isConnected) find(); });
  };
  define({
    id: 'ytBackground', group: 'youtube', default: true,
    name: '백그라운드 재생',
    desc: '화면 꺼짐/앱 전환 시 유튜브가 스스로 멈추는 것 방지 (브라우저·배터리 설정에 따라 효과 다름)',
    when: () => ENV.isYouTube,
    run() {
      const def = (name, val) => {
        try { Object.defineProperty(Document.prototype, name, { configurable: true, get: () => val }); } catch (_) {}
        try { Object.defineProperty(document, name, { configurable: true, get: () => val }); } catch (_) {}
      };
      def('hidden', false);
      def('webkitHidden', false);
      def('visibilityState', 'visible');
      def('webkitVisibilityState', 'visible');
      for (const t of ['visibilitychange', 'webkitvisibilitychange']) listen(window, t, (e) => e.stopImmediatePropagation(), true);
    },
  });
  define({
    id: 'ytIdle', group: 'youtube', default: true,
    name: '"계속 시청하시겠습니까?" 방지',
    desc: '활동 시각을 주기적으로 갱신하고, 그래도 창이 뜨면 자동으로 "예"를 눌러 이어서 재생',
    when: () => ENV.isYouTube,
    run() {
      every(() => { window._lact = Date.now(); }, 60 * 1000);
      DomWatch.on(() => {
        const d = document.querySelector('yt-confirm-dialog-renderer');
        if (!d || !d.offsetParent || !/(계속\s*시청|continue watching|일시중지|paused)/i.test(d.textContent || '')) return;
        // 선택자 목록은 "문서 순서상 첫 요소"를 돌려주므로 안쪽 버튼을 먼저 따로 찾음
        const b = d.querySelector('#confirm-button button') || d.querySelector('#confirm-button');
        if (!b) return;
        b.click();
        const v = document.querySelector('#movie_player video, video');
        if (v && v.paused) v.play().catch(() => {});
        Stats.inc('idleDismissed');
      });
    },
  });
  define({
    id: 'ytAdSkip', group: 'youtube', default: true,
    name: '광고 자동 스킵 (백업)',
    desc: '유니콘이 놓친 광고가 나오면 건너뛰기 클릭 · 음소거 · 빨리감기, 끝나면 소리·배속 복구',
    when: () => ENV.isYouTube,
    run() {
      ytPlayer((p) => {
        let saved = null, timer = 0;
        const tick = () => {
          const v = p.querySelector('video');
          if (!v) return;
          const ad = p.classList.contains('ad-showing') || p.classList.contains('ad-interrupting');
          if (ad) {
            if (!saved) { saved = { muted: v.muted, rate: v.playbackRate }; Stats.inc('adsSkipped'); }
            const skip = p.querySelector('.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, .ytp-ad-skip-button-slot button');
            if (skip) skip.click();
            const close = p.querySelector('.ytp-ad-overlay-close-button');
            if (close) close.click();
            v.muted = true;
            try { v.playbackRate = 16; } catch (_) {}
            if (isFinite(v.duration) && v.duration > 0 && v.currentTime < v.duration - 0.5) v.currentTime = v.duration - 0.1;
            if (!timer) timer = every(tick, 250);
          } else {
            if (saved) { v.muted = saved.muted; try { v.playbackRate = saved.rate; } catch (_) {} saved = null; }
            if (timer) { clearInterval(timer); timer = 0; }
          }
        };
        newMO(tick).observe(p, { attributes: true, attributeFilter: ['class'] });
        tick();
      });
    },
  });
  define({
    id: 'ytQuality', group: 'youtube', default: false,
    name: '항상 최고 화질',
    desc: '영상이 바뀔 때마다 가능한 최고 화질로 고정 (데이터 사용량 증가 — 기본 꺼짐)',
    when: () => ENV.isYouTube,
    run() {
      ytPlayer((p) => {
        const apply = () => {
          try {
            const levels = p.getAvailableQualityLevels && p.getAvailableQualityLevels();
            const best = levels && levels.find((l) => l !== 'auto');
            if (!best || (p.getPlaybackQuality && p.getPlaybackQuality() === best)) return;
            if (p.setPlaybackQualityRange) p.setPlaybackQualityRange(best, best);
            if (p.setPlaybackQuality) p.setPlaybackQuality(best);
            Stats.inc('qualitySet');
          } catch (e) { log('ytQuality', e); }
        };
        listen(document, 'loadeddata', (e) => { if (p.contains(e.target)) { later(apply, 300); later(apply, 1500); } }, true);
        apply();
      });
    },
  });
  define({
    id: 'ytShortsRedirect', group: 'youtube', default: false,
    name: '쇼츠를 일반 플레이어로',
    desc: '쇼츠 주소를 일반 영상 플레이어(배속·탐색 가능)로 열기',
    when: () => ENV.isYouTube && ENV.top,
    run() {
      Links.enable({ shorts: true });
      const go = () => {
        const m = location.pathname.match(/^\/shorts\/([\w-]{6,})/);
        if (m) location.replace('/watch?v=' + m[1]);
      };
      go();
      UrlWatch.on(go);
    },
  });
  define({
    id: 'ytHideShorts', group: 'youtube', default: false,
    name: '쇼츠 선반 숨기기',
    desc: '홈·검색·구독 피드의 쇼츠 묶음과 쇼츠 탭 숨기기',
    when: () => ENV.isYouTube,
    run() {
      Css.page('ytd-reel-shelf-renderer, ytd-rich-shelf-renderer[is-shorts], ytm-reel-shelf-renderer, ytm-shorts-lockup-view-model,' +
        'ytm-shorts-lockup-view-model-v2, ytd-guide-entry-renderer:has(a[title="Shorts"]), ytd-mini-guide-entry-renderer[aria-label="Shorts"],' +
        'ytm-pivot-bar-item-renderer:has(.pivot-shorts), grid-shelf-view-model:has(ytm-shorts-lockup-view-model) { display: none !important; }');
    },
  });

  define({
    id: 'ytTextSelect', group: 'youtube', default: true,
    name: '댓글 · 설명 · 제목 글 선택',
    desc: '유튜브 댓글·영상 설명·제목의 글 선택/복사 허용 (선택이 안 되면 "길게 눌러 복사"가 대신 처리)',
    when: () => ENV.isYouTube,
    run() {
      const T = [
        // PC
        '#content-text', 'ytd-comment-view-model #content-text', 'yt-attributed-string#content-text',
        'ytd-text-inline-expander', '#description-inline-expander', '#description', 'h1.ytd-watch-metadata', '#title h1',
        // 모바일
        'ytm-comment-renderer .comment-text', '.comment-content', 'ytm-comment-view-model', '.YtmCommentRendererText',
        'ytm-expandable-video-description-body-renderer', '.slim-video-metadata-title', '.slim-video-information-title',
        'ytm-slim-video-metadata-section-renderer h2', '.yt-core-attributed-string--white-space-pre-wrap',
      ];
      const sel = T.map((x) => x + ', ' + x + ' *').join(', ');
      Css.page(sel + ' { -webkit-user-select: text !important; user-select: text !important; -webkit-touch-callout: default !important; }');
    },
  });
  define({
    id: 'ytCleanPlayer', group: 'youtube', default: true,
    name: '플레이어 화면 정리',
    desc: '영상 끝부분 추천 카드(엔드 스크린)·정보 카드 알림·일시정지 시 "동영상 더보기" 숨기기',
    when: () => ENV.isYouTube,
    run() {
      Css.page('.ytp-ce-element, .ytp-cards-teaser, .ytp-pause-overlay, .ytp-pause-overlay-container { display: none !important; }');
    },
  });
  define({
    id: 'longPressCopy', group: 'read', default: true,
    name: '길게 눌러 복사 도우미',
    desc: '글 선택이 안 되는 곳(유튜브 댓글 등)을 길게 누르면 "📋 글 복사", 투명막에 덮인 이미지는 "🖼 이미지 열기" 버튼 표시',
    when: () => navigator.maxTouchPoints > 0 || 'ontouchstart' in window,
    run() {
      const HOLD = 500, SETTLE = 200, MOVE = 12;
      const HARD_SKIP = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [data-jeang-ui]';
      const CONTROL = 'button, [role="button"], a[href], [role="link"], summary, label';
      // 댓글처럼 "눌러서 펼치는" 버튼/링크 안에 본문이 들어 있는 구조 (유튜브 모바일 등)
      const COMMENTISH = 'ytm-comment-renderer, ytm-comment-view-model, ytd-comment-view-model, ytd-comment-renderer, ' +
        '[class*="comment" i], [id*="comment" i], [class*="reply" i]';
      const CTRL_MIN = 20; // 버튼/링크 글자가 이보다 짧으면 "진짜 버튼"으로 보고 개입 안 함
      let hold = null, chip = null, hideTimer = 0, shownAt = 0, swallow = 0, swallowUntil = 0;

      const textOf = (el) => (el.innerText || '').trim();
      // 누른 지점에서 위로 올라가며 "글 덩어리" 찾기
      const textBlock = (t) => {
        let el = elOf(t);
        if (!el || !el.closest || el.closest(HARD_SKIP)) return null;
        const ctl = el.closest(CONTROL);
        if (ctl) {
          // 짧은 버튼·링크(좋아요, 메뉴, 일반 링크)는 브라우저/사이트 동작 유지
          if (textOf(ctl).length < CTRL_MIN) return null;
          // 링크는 댓글 영역 안일 때만 (일반 링크는 브라우저 링크 메뉴가 떠야 함)
          if (ctl.matches('a[href], [role="link"]') && !ctl.closest(COMMENTISH)) return null;
        }
        let best = null;
        for (let i = 0; el && el !== document.body && el !== document.documentElement && i < 7; i++, el = el.parentElement) {
          const txt = textOf(el);
          if (!txt) continue;
          if (txt.length > 6000) break;
          best = el;
          if (txt.length >= 2 && /^(block|flex|grid|list-item|table-cell|-webkit-box|inline-block)$/.test(getComputedStyle(el).display)) break;
        }
        return best;
      };
      const hideChip = () => { clearTimeout(hideTimer); if (chip) chip.host.remove(); };
      const showChip = (x, y, actions) => {
        if (!chip) {
          const s = shadowHost('jeang-chip', `
            .c{position:fixed;display:flex;gap:6px;padding:6px;border-radius:14px;background:rgba(24,24,24,.94);box-shadow:0 4px 16px rgba(0,0,0,.35);
              transform:translate(-50%,-100%);animation:in .12s ease-out}
            @keyframes in{from{opacity:0;transform:translate(-50%,-90%)}to{opacity:1;transform:translate(-50%,-100%)}}
            button{border:0;border-radius:10px;background:rgba(255,255,255,.14);color:#fff;font:600 14px/1 system-ui,sans-serif;padding:11px 12px;
              white-space:nowrap;cursor:pointer;-webkit-tap-highlight-color:transparent}`, 'position:fixed;inset:0 auto auto 0;z-index:2147483647;');
          chip = { host: s.host, box: h('div', { class: 'c', role: 'menu' }) };
          // 칩을 누를 때 페이지(댓글 버튼 등)로 터치가 새지 않게
          for (const type of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'click']) {
            listen(chip.box, type, (e) => e.stopPropagation());
          }
          s.root.append(chip.box);
        }
        chip.box.replaceChildren(...actions.map(([label, fn]) => h('button', { role: 'menuitem', onclick: () => { hideChip(); fn(); } }, label)));
        const px = Math.min(Math.max(x, 90), innerWidth - 90);
        const py = Math.max(y - 24, 64);
        chip.box.style.left = px + 'px';
        chip.box.style.top = py + 'px';
        mount(chip.host);
        shownAt = performance.now();
        swallow = 1; // 이 누름을 떼는 순간 생기는 클릭(링크 이동·댓글 펼치기)은 막음
        clearTimeout(hideTimer);
        hideTimer = later(hideChip, 6000);
      };
      const evaluate = (hd) => {
        const { x, y, target } = hd;
        // 누르는 동안 화면이 움직였으면(스크롤·스와이프) 길게 누르기가 아님
        const el0 = elOf(target);
        if (!el0 || !el0.isConnected) return;
        const r = el0.getBoundingClientRect();
        if (Math.abs(r.top - hd.top) > MOVE || Math.abs(r.left - hd.left) > MOVE) return;
        const selTxt = String(getSelection() || '').trim();
        if (selTxt) return; // 브라우저 기본 선택이 됐으면 개입하지 않음
        const stack = document.elementsFromPoint(x, y).filter((el) => !isOurUI(el));
        const img = stack.find((el) => el.tagName === 'IMG' && (el.currentSrc || el.src));
        const coveredImg = img && stack[0] !== img && !(stack[0].closest && stack[0].closest('a[href]')) ? img : null;
        const block = coveredImg && stack[0] && !textOf(stack[0]) ? null : textBlock(target);
        const actions = [];
        if (block) {
          actions.push(['📋 글 복사', () => {
            const text = textOf(block);
            Clip.write(text).then(Health.guard((ok) => {
              if (ok) Stats.inc('textCopied');
              Toast.show(ok ? '복사했어요 (' + text.length + '자)' : '복사 실패');
            }));
          }]);
        }
        if (coveredImg) {
          actions.push(['🖼 이미지 열기', () => {
            window.open(coveredImg.currentSrc || coveredImg.src, '_blank', 'noopener');
            Stats.inc('imagesOpened');
          }]);
        }
        if (actions.length) showChip(x, y, actions);
      };
      const cancelHold = () => { if (hold) { clearTimeout(hold.timer); hold = null; } };
      // 포인터 이벤트와 터치 이벤트 둘 다 받음 — 사이트가 한쪽을 막아도 동작. 같은 누름은 한 번만 처리
      const begin = (x, y, target) => {
        if (isOurUI(target)) return;
        if (hold && performance.now() - hold.t0 < 80 && Math.hypot(x - hold.x, y - hold.y) < MOVE) return;
        hideChip();
        cancelHold();
        const el = elOf(target);
        const r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : { top: 0, left: 0 };
        const hd = { x, y, target, top: r.top, left: r.left, t0: performance.now(), timer: 0 };
        hd.timer = later(() => { hd.timer = later(() => { if (hold === hd) { hold = null; evaluate(hd); } }, SETTLE); }, HOLD);
        hold = hd;
      };
      const moved = (x, y) => { if (hold && Math.hypot(x - hold.x, y - hold.y) > MOVE) cancelHold(); };
      // 손을 일찍 떼면(짧은 탭) 취소. 길게 누른 뒤 떼는 것은 그대로 진행
      const release = () => {
        if (hold && performance.now() - hold.t0 < HOLD) cancelHold();
        if (swallow) { swallow = 0; swallowUntil = performance.now() + 700; }
      };
      const opt = { capture: true, passive: true };
      listen(window, 'pointerdown', (e) => { if (e.pointerType === 'touch' && e.isPrimary) begin(e.clientX, e.clientY, e.target); }, opt);
      listen(window, 'pointermove', (e) => { if (e.pointerType === 'touch') moved(e.clientX, e.clientY); }, opt);
      listen(window, 'pointerup', (e) => { if (e.pointerType === 'touch') release(); }, opt);
      listen(window, 'touchstart', (e) => {
        if (e.touches.length !== 1) { cancelHold(); return; } // 두 손가락(확대)은 무시
        const p = e.touches[0];
        begin(p.clientX, p.clientY, e.target);
      }, opt);
      listen(window, 'touchmove', (e) => { const p = e.touches[0]; if (p) moved(p.clientX, p.clientY); }, opt);
      listen(window, 'touchend', release, opt);
      listen(window, 'click', (e) => {
        if (!swallowUntil) return;
        const until = swallowUntil;
        swallowUntil = 0;
        if (performance.now() > until || isOurUI(e.target)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
      }, { capture: true });
      // 칩이 뜬 직후의 미세한 스크롤(손가락 떼는 순간 등)로 바로 사라지지 않게
      listen(window, 'scroll', () => { if (chip && chip.host.isConnected && performance.now() - shownAt > 400) hideChip(); }, opt);
    },
  });
  define({
    id: 'cleanCopiedLinks', group: 'privacy', default: true,
    name: '복사한 링크 자동 정리',
    desc: '주소를 복사하면(공유 버튼 포함) 경유·추적값을 뺀 깨끗한 주소로 복사 — 유튜브 공유 링크의 si 등',
    run() {
      const cleanText = (text) => {
        if (typeof text !== 'string' || text.length > 4000) return null;
        const t = text.trim();
        if (!/^https?:\/\/\S+$/i.test(t)) return null;
        let next = Links.unwrap(t, false) || t;
        next = Links.strip(next) || next;
        return next !== t ? text.replace(t, next) : null;
      };
      // (1) 사이트 공유 버튼이 쓰는 Clipboard API
      if (N.clipWrite) {
        const writeText = function writeText(text) {
          let c = null;
          try { c = cleanText(text); } catch (_) { c = null; }
          if (c) Stats.inc('copiedLinksCleaned');
          return N.clipWrite.call(this, c || text);
        };
        Clipboard.prototype.writeText = stealth(writeText, N.clipWrite);
      }
      // (2) 사용자가 직접 선택해 복사 / 사이트가 textarea+execCommand로 복사 — 가장 마지막 단계(window 버블)에서 처리
      listen(window, 'copy', (e) => {
        if (!e.clipboardData) return;
        const el = elOf(e.target);
        let sel = '';
        if (el && /^(INPUT|TEXTAREA)$/.test(el.tagName) && typeof el.selectionStart === 'number') sel = el.value.slice(el.selectionStart, el.selectionEnd);
        if (!sel) sel = String(getSelection() || '');
        const c = cleanText(sel);
        if (!c) return;
        e.clipboardData.setData('text/plain', c);
        N.preventDefault.call(e);
        Stats.inc('copiedLinksCleaned');
      });
    },
  });
  define({
    id: 'fullscreenLandscape', group: 'video', default: true,
    name: '전체화면 시 가로 고정',
    desc: '가로 영상을 전체화면으로 보면 자동으로 가로 화면으로 회전 (휴대폰)',
    when: () => !!(screen.orientation && screen.orientation.lock) && (navigator.maxTouchPoints > 0 || ENV.isMobile),
    run() {
      const onFs = () => {
        const fs = document.fullscreenElement || document.webkitFullscreenElement;
        if (!fs) { try { screen.orientation.unlock(); } catch (_) {} return; }
        const v = fs.tagName === 'VIDEO' ? fs : (VideoHub.current && fs.contains(VideoHub.current) ? VideoHub.current : fs.querySelector('video'));
        if (!v || !v.videoWidth || v.videoWidth <= v.videoHeight) return;
        screen.orientation.lock('landscape').then(Health.guard(() => Stats.inc('landscapeLocked')), () => {});
      };
      listen(document, 'fullscreenchange', onFs);
      listen(document, 'webkitfullscreenchange', onFs);
    },
  });

  /* ── 편의 기능 2차 (v3.3) ── */
  const UA = navigator.userActivation;
  const userActive = () => !UA || UA.isActive; // 판정 불가 브라우저에서는 막지 않음

  define({
    id: 'cookieBanner', group: 'browse', default: true,
    name: '쿠키 동의창 자동 거부',
    desc: '"모두 거부·필수만 허용" 버튼이 있을 때만 대신 눌러 닫기 (동의 버튼만 있는 창은 건드리지 않음)',
    run() {
      Overlay.add({
        stat: 'cookieRejected', minArea: 0.03, backdrop: false, maxText: 3000, needDismissBelow: 1.01,
        avoid: 'video',
        re: /(cookie|쿠키)/i,
        dismiss: /^(reject(\s+all)?(\s+cookies)?|decline(\s+all)?|deny(\s+all)?|refuse(\s+all)?|disagree|(use\s+|allow\s+|accept\s+)?(only\s+)?(strictly\s+)?(necessary|essential|required)(\s+cookies)?(\s+only)?|모두\s*거부|전체\s*거부|거부(하기)?|필수(\s*쿠키)?(만)?(\s*(허용|사용|동의))?)$/i,
      });
    },
  });
  define({
    id: 'blockNotifPrompt', group: 'browse', default: true,
    name: '알림 허용 요청 차단',
    desc: '아무것도 누르지 않았는데 뜨는 "알림을 허용하시겠습니까?" 차단 (내가 버튼을 눌러 요청한 경우는 허용)',
    when: () => !!UA && typeof Notification !== 'undefined',
    run() {
      const orig = Notification.requestPermission;
      if (typeof orig === 'function') {
        const requestPermission = function requestPermission(cb) {
          if (Notification.permission === 'default' && !userActive()) {
            Stats.inc('notifBlocked');
            if (typeof cb === 'function') later(() => cb('default'), 0);
            return Promise.resolve('default');
          }
          return orig.apply(this, arguments);
        };
        Notification.requestPermission = stealth(requestPermission, orig);
      }
      if (typeof PushManager !== 'undefined' && PushManager.prototype.subscribe) {
        const sub = PushManager.prototype.subscribe;
        const subscribe = function subscribe() {
          if (Notification.permission !== 'granted' && !userActive()) {
            Stats.inc('notifBlocked');
            return Promise.reject(new DOMException('Registration failed - permission denied', 'NotAllowedError'));
          }
          return sub.apply(this, arguments);
        };
        PushManager.prototype.subscribe = stealth(subscribe, sub);
      }
    },
  });
  define({
    id: 'blockVibrate', group: 'browse', default: true,
    name: '진동 차단',
    desc: '광고 등이 사용자 조작 없이 휴대폰을 진동시키는 것 차단',
    when: () => !!UA && typeof navigator.vibrate === 'function',
    run() {
      const orig = Navigator.prototype.vibrate || navigator.vibrate;
      const vibrate = function vibrate() {
        if (!userActive()) { Stats.inc('vibrateBlocked'); return false; }
        return orig.apply(this, arguments);
      };
      try { Navigator.prototype.vibrate = stealth(vibrate, orig); } catch (_) {}
    },
  });
  define({
    id: 'geoPrompt', group: 'browse', default: false,
    name: '위치 권한 요청 차단',
    desc: '누르지 않았는데 뜨는 위치 권한 요청 차단 (지도 앱에서 내 위치 버튼을 누르면 정상 동작)',
    when: () => !!UA && !!navigator.geolocation,
    run() {
      const G = Object.getPrototypeOf(navigator.geolocation);
      const denied = () => ({ code: 1, message: 'User denied Geolocation', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
      for (const name of ['getCurrentPosition', 'watchPosition']) {
        const orig = G[name];
        if (typeof orig !== 'function') continue;
        const fake = { [name](ok, err) {
          if (!userActive()) {
            Stats.inc('geoBlocked');
            if (typeof err === 'function') later(() => err(denied()), 0);
            return name === 'watchPosition' ? 0 : undefined;
          }
          return orig.apply(this, arguments);
        } }[name];
        try { G[name] = stealth(fake, orig); } catch (_) {}
      }
    },
  });
  define({
    id: 'allowAutocomplete', group: 'read', default: true,
    name: '비밀번호 저장 · 자동완성 허용',
    desc: '로그인 폼의 autocomplete="off"를 풀어 브라우저 비밀번호 저장·자동입력 사용 (가입용 new-password는 유지)',
    run() {
      const fix = (root) => {
        if (!root.querySelectorAll) return;
        root.querySelectorAll('input[type="password"]').forEach((pw) => {
          const form = pw.form || pw.closest('form') || pw.parentElement;
          const targets = [pw, ...(form ? form.querySelectorAll('input[type="text"], input[type="email"], input[type="tel"], input:not([type])') : [])];
          if (form && form.getAttribute && form.getAttribute('autocomplete') === 'off') form.removeAttribute('autocomplete');
          for (const el of targets) {
            if ((el.getAttribute('autocomplete') || '').toLowerCase() === 'off') { el.removeAttribute('autocomplete'); Stats.inc('autocompleteFixed'); }
          }
        });
      };
      onReady(() => fix(document));
      // 많이 추가되면 노드별 검색 대신 문서 전체를 한 번만 (비밀번호 칸은 보통 몇 개뿐이라 더 저렴)
      DomWatch.on((nodes, overflow) => { if (overflow || nodes.length > 20) fix(document); else nodes.forEach(fix); });
    },
  });
  define({
    id: 'forceDark', group: 'read', default: false,
    name: '강제 다크 모드',
    desc: '다크 모드가 없는 사이트를 어둡게 (이미 어두운 사이트는 그대로, 사진·영상은 원래 색 유지)',
    top: true,
    run() {
      const lum = (c) => {
        const m = String(c).match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/);
        if (!m || (m[4] !== undefined && +m[4] === 0)) return null; // 투명
        return (0.299 * m[1] + 0.587 * m[2] + 0.114 * m[3]) / 255;
      };
      onReady(() => {
        const l = lum(getComputedStyle(document.body).backgroundColor) ?? lum(getComputedStyle(document.documentElement).backgroundColor) ?? 1;
        if (l < 0.45) return; // 이미 어두움
        Css.add(document, 'html { filter: invert(0.92) hue-rotate(180deg) !important; background: #fff !important; }' +
          'img, video, picture, canvas, iframe, embed, object, svg image, [style*="background-image"] { filter: invert(1) hue-rotate(180deg) !important; }');
        Stats.inc('darkApplied');
      });
    },
  });
  define({
    id: 'readingProgress', group: 'read', default: false, top: true,
    name: '읽기 진행 막대',
    desc: '긴 글에서 화면 맨 위에 얼마나 읽었는지 얇은 막대로 표시',
    run() {
      onReady(() => {
        const s = shadowHost('jeang-progress', '.b{position:fixed;top:0;left:0;height:3px;width:0;background:#2e7d32;transition:width .1s;pointer-events:none}',
          'position:fixed;top:0;left:0;right:0;height:0;z-index:2147483646;pointer-events:none;');
        const bar = h('div', { class: 'b' });
        s.root.append(bar);
        let frame = 0;
        const update = () => {
          frame = 0;
          const max = document.documentElement.scrollHeight - innerHeight;
          if (max < innerHeight * 2) { bar.style.width = '0'; return; }
          mount(s.host);
          bar.style.width = Math.min(100, (scrollY / max) * 100).toFixed(1) + '%';
        };
        listen(window, 'scroll', () => { if (!frame) frame = raf(update); }, { passive: true });
        update();
      });
    },
  });
  define({
    id: 'selectionActions', group: 'read', default: false,
    name: '선택한 글 바로 검색 · 번역',
    desc: '글을 선택하면 🔍 네이버 검색 · 🌐 파파고 번역 · 📋 복사 버튼 표시',
    run() {
      let chip = null, timer = 0;
      const hide = () => { if (chip) chip.host.remove(); };
      const show = (text, rect) => {
        if (!chip) {
          const s = shadowHost('jeang-sel', `.c{position:fixed;display:flex;gap:6px;padding:6px;border-radius:14px;background:rgba(24,24,24,.94);
            box-shadow:0 4px 16px rgba(0,0,0,.35);transform:translateX(-50%)}
            button{border:0;border-radius:10px;background:rgba(255,255,255,.14);color:#fff;font:600 13px/1 system-ui,sans-serif;padding:10px 11px;white-space:nowrap}`,
          'position:fixed;inset:0 auto auto 0;z-index:2147483647;');
          chip = { host: s.host, box: h('div', { class: 'c' }) };
          s.root.append(chip.box);
        }
        const q = encodeURIComponent(text.slice(0, 500));
        const go = (url, stat) => () => { window.open(url, '_blank', 'noopener'); Stats.inc(stat); hide(); };
        chip.box.replaceChildren(
          h('button', { onclick: go('https://search.naver.com/search.naver?query=' + q, 'selSearch') }, '🔍 검색'),
          h('button', { onclick: go('https://papago.naver.com/?sk=auto&tk=ko&st=' + q, 'selTranslate') }, '🌐 번역'),
          h('button', { onclick: () => { Clip.write(text).then(Health.guard((ok) => Toast.show(ok ? '복사했어요' : '복사 실패'))); hide(); } }, '📋 복사'));
        // 선택 영역 아래(안드로이드 기본 메뉴는 보통 위에 뜸)
        chip.box.style.left = Math.min(Math.max(rect.left + rect.width / 2, 110), innerWidth - 110) + 'px';
        chip.box.style.top = Math.min(rect.bottom + 12, innerHeight - 60) + 'px';
        mount(chip.host);
      };
      listen(document, 'selectionchange', () => {
        clearTimeout(timer);
        timer = later(() => {
          const sel = getSelection();
          const text = String(sel || '').trim();
          if (!text || text.length > 2000 || !sel.rangeCount) { hide(); return; }
          const node = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
          if (node && (isEditable(node) || isOurUI(node))) { hide(); return; }
          const rect = sel.getRangeAt(0).getBoundingClientRect();
          if (!rect.width && !rect.height) { hide(); return; }
          show(text, rect);
        }, 450);
      });
      listen(window, 'scroll', hide, { passive: true, capture: true });
    },
  });
  define({
    id: 'ytResume', group: 'youtube', default: false,
    name: '이어보기 (로그인 없이)',
    desc: '보던 위치를 기억했다가 다시 열면 이어서 재생 (30초 이상 본 영상, 최근 300개). 주소에 시간(t=)이 있으면 그 시간 우선',
    when: () => ENV.isYouTube,
    run() {
      const KEY = 'jeang:yt:pos', MAX = 300;
      const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (_) { return {}; } };
      const store = (db) => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (_) {} };
      const vid = () => {
        const q = new URLSearchParams(location.search).get('v');
        return q && /^[\w-]{6,20}$/.test(q) ? q : null;
      };
      let lastSave = 0;
      const save = (v, force) => {
        const id = vid();
        if (!id || !isFinite(v.duration) || v.duration < 60) return;
        const now = Date.now();
        if (!force && now - lastSave < 5000) return;
        lastSave = now;
        const db = load();
        const t = Math.floor(v.currentTime);
        if (t < 30 || t > v.duration - 20) delete db[id]; // 초반·끝부분이면 기록 삭제
        else db[id] = [t, now];
        const ids = Object.keys(db);
        if (ids.length > MAX) ids.sort((a, b) => db[a][1] - db[b][1]).slice(0, ids.length - MAX).forEach((k) => delete db[k]);
        store(db);
      };
      const inPlayer = (v) => v instanceof HTMLVideoElement && !!v.closest('#movie_player, .html5-video-player, #player');
      listen(document, 'timeupdate', (e) => {
        const v = e.target;
        if (!inPlayer(v) || document.querySelector('.ad-showing')) return;
        save(v, false);
      }, true);
      listen(document, 'pause', (e) => { if (inPlayer(e.target) && !document.querySelector('.ad-showing')) save(e.target, true); }, true);
      listen(document, 'loadedmetadata', (e) => {
        const v = e.target;
        if (!inPlayer(v) || document.querySelector('.ad-showing')) return;
        const id = vid();
        if (!id || /[?&#]t=/.test(location.href)) return;
        const rec = load()[id];
        if (!Array.isArray(rec) || typeof rec[0] !== 'number') return;
        const t = rec[0];
        if (!isFinite(v.duration) || t < 30 || t > v.duration - 20 || v.currentTime > 5) return;
        v.currentTime = t;
        Stats.inc('ytResumed');
        Toast.show('이어보기 ' + fmtClock(t).replace(/-/g, ':'), 2500);
      }, true);
    },
  });

  /* ═══════════════════════════ 5. 설정 패널 (#jeang) ═══════════════════════════ */
  const status = new Map(); // id → 'on' | 'off' | 'n/a' | 'error'
  const defaultOf = (m) => (m.id in USER ? !!USER[m.id] : m.default);
  const enabledOf = (m) => (site.modules && m.id in site.modules ? !!site.modules[m.id] : defaultOf(m));
  const STAT_LABEL = {
    blocksBypassed: '무력화한 복사·선택 차단', selectUnlocked: '선택 잠금 해제', zoomUnlocked: '확대 허용',
    linksCleaned: '정리한 링크', urlCleaned: '정리한 주소창', newTabPrevented: '현재 탭으로 연 링크',
    trapsBlocked: '막은 뒤로가기 가로채기', leaveBlocked: '막은 나가기 확인창',
    adblockWalls: '제거한 광고차단 팝업', appNags: '닫은 앱 설치 유도',
    pipUnlocked: 'PiP 허용한 영상', mediaPaused: '멈춘 중복 재생',
    adsSkipped: '건너뛴 유튜브 광고', idleDismissed: '넘긴 "계속 시청" 창', qualitySet: '화질 고정',
    textCopied: '길게 눌러 복사한 글', imagesOpened: '연 이미지', copiedLinksCleaned: '정리해서 복사한 링크',
    snapshots: '동영상 캡처', linksCopied: '복사한 영상 링크', landscapeLocked: '가로 고정', scrolledTop: '맨 위로', scrolledBottom: '맨 아래로',
    cookieRejected: '거부한 쿠키 동의창', notifBlocked: '막은 알림 요청', vibrateBlocked: '막은 진동', geoBlocked: '막은 위치 요청',
    autocompleteFixed: '자동완성 허용한 입력칸', darkApplied: '다크 모드', selSearch: '선택 검색', selTranslate: '선택 번역', ytResumed: '이어보기',
  };

  const Panel = (() => {
    let s = null;
    const CSS = `
      .bg{position:fixed;inset:0;background:rgba(0,0,0,.45)}
      .sheet{position:fixed;left:0;right:0;bottom:0;margin:0 auto;max-width:640px;max-height:86vh;overflow:auto;-webkit-overflow-scrolling:touch;
        background:#fff;color:#16181a;border-radius:18px 18px 0 0;padding:14px 16px 22px;box-shadow:0 -6px 28px rgba(0,0,0,.28);
        font:14px/1.45 system-ui,-apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif}
      header{display:flex;align-items:center;justify-content:space-between}
      header b{font-size:17px}.ver{color:#888;font-size:12px;margin-left:6px}
      .x{border:0;background:none;font-size:20px;color:inherit;padding:4px 8px;cursor:pointer}
      .site{color:#666;font-size:12px;margin:2px 0 10px}
      h3{font-size:12px;color:#2e7d32;margin:16px 0 4px;letter-spacing:.02em}
      .r{display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid rgba(0,0,0,.07)}
      .r .t{flex:1;min-width:0}.r .n{font-weight:600}.r .d{color:#777;font-size:12px;margin-top:1px}
      .badge{font-size:11px;padding:2px 7px;border-radius:9px;white-space:nowrap;background:#eee;color:#666}
      .badge.ok{background:#e3f4e5;color:#1b5e20}.badge.err{background:#fde7e7;color:#b71c1c}
      input[type=checkbox]{appearance:none;-webkit-appearance:none;flex:none;width:44px;height:26px;border-radius:13px;background:#c9c9c9;
        position:relative;cursor:pointer;transition:background .15s;margin:0}
      input[type=checkbox]::after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;
        box-shadow:0 1px 3px rgba(0,0,0,.3);transition:left .15s}
      input[type=checkbox]:checked{background:#2e7d32}input[type=checkbox]:checked::after{left:21px}
      input[type=checkbox]:disabled{opacity:.35}
      .master{background:rgba(46,125,50,.07);border-radius:12px;padding:10px 12px;border:0}
      .stats{display:grid;grid-template-columns:1fr auto;gap:4px 12px;font-size:13px}
      .stats .v{font-weight:700;text-align:right}.empty{color:#888;font-size:13px}
      .acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
      .acts button,.dirty button{border:0;border-radius:10px;padding:10px 12px;background:#eef1f3;color:inherit;font:600 13px system-ui,sans-serif;cursor:pointer}
      .dirty{position:sticky;bottom:-22px;margin:14px -16px -22px;padding:10px 16px;background:#2e7d32;color:#fff;display:flex;align-items:center;justify-content:space-between;font-weight:600}
      .dirty[hidden]{display:none}.dirty button{background:#fff;color:#1b5e20}
      .foot{color:#999;font-size:11px;margin-top:12px}
      @media (prefers-color-scheme: dark){
        .sheet{background:#1d1f21;color:#e8eaed}.site,.r .d,.foot,.empty{color:#9aa0a6}
        .r{border-bottom-color:rgba(255,255,255,.08)}.badge{background:#333;color:#aaa}
        .badge.ok{background:#1e3a22;color:#81c784}.badge.err{background:#3d1f1f;color:#ef9a9a}
        .acts button{background:#2d3033}h3{color:#81c784}input[type=checkbox]{background:#555}
      }`;

    function row(name, desc, checked, badge, disabled, onChange, extraClass) {
      const input = h('input', { type: 'checkbox', 'aria-label': name });
      input.checked = checked;
      input.disabled = !!disabled;
      listen(input, 'change', () => onChange(input.checked));
      return h('label', { class: 'r' + (extraClass ? ' ' + extraClass : '') },
        h('div', { class: 't' }, h('div', { class: 'n' }, name), desc && h('div', { class: 'd' }, desc)),
        badge && h('span', { class: 'badge ' + badge[1] }, badge[0]),
        input);
    }

    function open() {
      if (!ENV.top) return;
      close();
      if (/#jeang$/.test(location.href)) { try { N.replaceState.call(history, history.state, '', location.href.replace(/#jeang$/, '')); } catch (_) {} }
      s = shadowHost('jeang-panel', CSS, 'position:fixed;inset:0;z-index:2147483647;');

      const dirty = h('div', { class: 'dirty', hidden: true }, '새로고침하면 적용돼요', h('button', { onclick: () => location.reload() }, '새로고침'));
      const markDirty = () => { dirty.hidden = false; };
      const BADGE = { on: ['작동 중', 'ok'], off: ['꺼짐', ''], 'n/a': ['해당 없음', ''], error: ['오류', 'err'] };

      const groups = Object.entries(GROUPS).map(([gid, gname]) => [
        h('h3', null, gname),
        Modules.filter((m) => m.group === gid).map((m) => {
          const st = status.get(m.id) || 'off';
          const errs = Health.errors[m.id] || 0;
          const badge = st === 'on' && errs
            ? [Health.tripped(m.id) ? '오류로 중지' : '오류 ' + errs + '회', 'err']
            : BADGE[st];
          return row(m.name, m.desc, enabledOf(m), badge, st === 'n/a', (on) => {
            updateSite((x) => {
              x.modules = x.modules || {};
              if (on === defaultOf(m)) delete x.modules[m.id]; else x.modules[m.id] = on;
              if (!Object.keys(x.modules).length) delete x.modules;
            });
            markDirty();
          });
        }),
      ]);

      const statEntries = Object.entries(Stats.data).filter(([, v]) => v > 0);
      const stats = statEntries.length
        ? h('div', { class: 'stats' }, statEntries.map(([k, v]) => [h('span', null, STAT_LABEL[k] || k), h('span', { class: 'v' }, v)]))
        : h('div', { class: 'empty' }, '아직 이 페이지에서 처리한 항목이 없어요');

      const copyClean = async () => {
        const url = (Links.strip(location.href) || location.href).replace(/#jeang$/, '');
        if (await Clip.write(url)) Toast.show('깨끗한 주소를 복사했어요');
        else Toast.show(url, 4000);
      };

      const sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-label': 'Jeang 설정' },
        h('header', null,
          h('div', null, h('b', null, 'Jeang Toolkit'), h('span', { class: 'ver' }, 'v' + VERSION)),
          h('button', { class: 'x', 'aria-label': '닫기', onclick: close }, '✕')),
        h('div', { class: 'site' }, ENV.host + (ENV.isWhale ? ' · 웨일' : '') + ' — 이 사이트 전용 설정'),
        row('이 사이트에서 사용', '끄면 이 사이트에서 모든 기능이 멈춰요', !site.disabled, null, false, (on) => {
          updateSite((x) => { if (on) delete x.disabled; else x.disabled = true; });
          markDirty();
        }, 'master'),
        groups,
        h('h3', null, '이 페이지 통계'),
        stats,
        h('div', { class: 'acts' },
          h('button', { onclick: copyClean }, '🔗 깨끗한 주소 복사'),
          h('button', { onclick: async () => {
            const url = (Links.strip(location.href) || location.href).replace(/#jeang$/, '');
            const text = (document.title ? document.title.trim() + '\n' : '') + url;
            Toast.show((await Clip.write(text)) ? '제목과 주소를 복사했어요' : text, 2500);
          } }, '📝 제목+주소 복사'),
          h('button', { onclick: () => { Store.write({}); Object.keys(site).forEach((k) => delete site[k]); markDirty(); Toast.show('이 사이트 설정을 초기화했어요'); } }, '↺ 이 사이트 설정 초기화')),
        h('div', { class: 'foot' }, '은행·결제·로그인·정부 사이트에서는 스크립트가 아예 실행되지 않아요. 모든 사이트 공통 기본값은 스크립트 맨 위 USER에서 바꿀 수 있어요.'),
        dirty);
      s.root.append(h('div', { class: 'bg', onclick: close }), sheet);
      listen(s.host, 'keydown', (e) => { if (e.key === 'Escape') close(); });
      mount(s.host);
    }
    function close() { if (s) { s.host.remove(); s = null; } }
    const check = () => { if (location.hash === '#jeang') onReady(open); };
    return { open, close, init() { if (!ENV.top) return; check(); listen(window, 'hashchange', check); } };
  })();

  /* ═══════════════════════════ 6. 부팅 ═══════════════════════════ */
  // 저장값 스키마 검증: 알려진 모듈의 boolean, 범위 안의 배속만 채택
  (() => {
    const raw = Store.read();
    if (raw.disabled === true) site.disabled = true;
    if (raw.modules && typeof raw.modules === 'object') {
      for (const m of Modules) {
        if (typeof raw.modules[m.id] === 'boolean') (site.modules || (site.modules = {}))[m.id] = raw.modules[m.id];
      }
    }
    const r = Number(raw.videoRate);
    if (r >= 0.25 && r <= 4 && r !== 1) site.videoRate = r;
  })();
  for (const m of Modules) {
    if ((m.top && !ENV.top) || (m.when && !m.when())) { status.set(m.id, 'n/a'); continue; }
    if (site.disabled || !enabledOf(m)) { status.set(m.id, 'off'); continue; }
    try { Health.run(m.id, () => m.run()); status.set(m.id, 'on'); } catch (e) { status.set(m.id, 'error'); log('module failed:', m.id, e); }
  }
  Panel.init();
  log('ready', VERSION, Object.fromEntries(status));
})();
