/**
 * @file components/update-checker.js
 * @description 새 판 감지 및 자동/수동 버전 동기화 모듈.
 * - 자동 맞춤(항상 적용): 앱을 연 직후, 다른 앱에서 돌아올 때, 30분마다 서버의 index.html 을
 *   캐시 없이 받아 CACHE_BUST 를 비교한다. 유휴 상태(퀴즈·모달 미진행)이면 자동으로 최신 판으로
 *   새로고침하고, 퀴즈 진행 중이면 대기했다가 종료 후 유휴 상태가 될 때 반영한다.
 * - 무한 새로고침 방지: 같은 CACHE_BUST 에 대해 sessionStorage 1회 가드를 두며, 자동 적용 후에도
 *   구판이 유지되면 하단 배너로 폴백한다.
 * - 수동 맞춤: 도움말 하단 버전 영역 클릭 시 쿨다운을 무시하고 즉시 서버 판을 확인해
 *   새 판이면 캐시 정리 후 바로 새로고침, 이미 최신이면 안내 메시지를 표시한다.
 */

const FIRST_CHECK_DELAY_MS = 5 * 1000;
const CHECK_INTERVAL_MS = 30 * 60 * 1000;
const MIN_GAP_MS = 60 * 1000;
const AUTO_RELOAD_GUARD_KEY = 'NAMEQUIZ_AUTO_RELOAD_TARGET';
const CACHE_BUST_PATTERN = /window\.CACHE_BUST\s*=\s*["']([^"']+)["']/;
const APP_VERSION_PATTERN = /window\.APP_VERSION\s*=\s*["']([^"']+)["']/;

let lastCheckAt = 0;
let bannerShown = false;
let dismissedVersion = null;
let pendingUpdateVersion = null;
let isIdleFn = () => true;
let reloading = false;
let toastTimer = null;

/**
 * Common GUI 표준 토스트(1.6초 자동 소멸, 새 알림 시 덮어쓰기)
 */
export function showToast(message) {
  if (typeof document === 'undefined') return;
  let el = document.getElementById('cg-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'cg-toast';
    el.className = 'cg-toast';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = String(message || '');
  el.classList.add('is-visible');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('is-visible');
  }, 1600);
}

/**
 * 서버에 올라간 판의 CACHE_BUST · APP_VERSION 을 캐시 없이 읽는다.
 */
async function fetchDeployedInfo() {
  const url = new URL('./index.html', document.baseURI);
  url.searchParams.set('_', Date.now().toString());
  const response = await fetch(url.href, { cache: 'no-store' });
  if (!response.ok) return null;
  const html = await response.text();
  const bustMatch = html.match(CACHE_BUST_PATTERN);
  const verMatch = html.match(APP_VERSION_PATTERN);
  return {
    cacheBust: bustMatch ? bustMatch[1] : null,
    appVersion: verMatch ? verMatch[1] : null,
  };
}

/**
 * 서비스 워커 갱신 및 캐시 정리 후 최신 판으로 새로고침한다.
 */
export async function reloadToLatest(targetVersion) {
  if (reloading) return;
  reloading = true;
  try {
    if (targetVersion) {
      sessionStorage.setItem(AUTO_RELOAD_GUARD_KEY, targetVersion);
    }
  } catch (_) {
    // 프라이빗 모드 등 sessionStorage 불가 환경은 무시
  }

  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.update().catch(() => {})));
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k).catch(() => {})));
    }
  } catch (err) {
    console.warn('[Update] 캐시 정리 중 경고:', err);
  }

  window.location.reload();
}

function hasAlreadyTriedAutoReload(deployedVersion) {
  try {
    return sessionStorage.getItem(AUTO_RELOAD_GUARD_KEY) === deployedVersion;
  } catch (_) {
    return false;
  }
}

function showUpdateBanner(deployedVersion) {
  if (bannerShown) return;
  bannerShown = true;
  console.log(`[Update] 새 판 감지(배너 안내): ${window.CACHE_BUST} → ${deployedVersion}`);

  const banner = document.createElement('div');
  banner.className = 'update-banner';
  banner.setAttribute('role', 'status');
  banner.innerHTML = `
    <span class="update-banner-text">새 버전이 있습니다 (${deployedVersion})</span>
    <button type="button" class="update-banner-reload">새로 고침</button>
    <button type="button" class="update-banner-close" aria-label="나중에">&times;</button>
  `;

  banner.querySelector('.update-banner-reload').addEventListener('click', () => {
    reloadToLatest(deployedVersion);
  });
  banner.querySelector('.update-banner-close').addEventListener('click', () => {
    dismissedVersion = deployedVersion;
    bannerShown = false;
    banner.remove();
  });

  document.body.appendChild(banner);
}

/**
 * 대기 중인 새 버전이 있고 현재 유휴 상태라면 즉시 최신 버전으로 맞춘다.
 * 퀴즈 세션 종료 후 처음 화면 복귀 시 또는 모달 닫힘 시 호출한다.
 */
export function applyPendingUpdateIfAny() {
  if (!pendingUpdateVersion || reloading) return false;
  if (!isIdleFn()) return false;
  const target = pendingUpdateVersion;
  pendingUpdateVersion = null;
  if (hasAlreadyTriedAutoReload(target)) {
    showUpdateBanner(target);
    return false;
  }
  console.log(`[Update] 대기 중이던 새 판 자동 적용: ${window.CACHE_BUST} → ${target}`);
  showToast(`새 버전(${target})을 적용합니다...`);
  setTimeout(() => reloadToLatest(target), 450);
  return true;
}

/**
 * 서버의 최신 버전을 확인한다.
 * @param {{ manual?: boolean }} [opts] manual=true 이면 쿨다운을 무시하고 결과를 반환한다.
 */
export async function checkForUpdate(opts = {}) {
  const manual = Boolean(opts && opts.manual);
  if (reloading) return { status: 'reloading', current: window.CACHE_BUST };
  if (!window.CACHE_BUST) return { status: 'error', current: null };
  if (navigator.onLine === false) {
    if (manual) showToast('오프라인 상태라 버전을 확인할 수 없습니다.');
    return { status: 'offline', current: window.CACHE_BUST };
  }

  const now = Date.now();
  if (!manual && now - lastCheckAt < MIN_GAP_MS) {
    return { status: 'throttled', current: window.CACHE_BUST };
  }
  lastCheckAt = now;

  try {
    const info = await fetchDeployedInfo();
    const deployed = info && info.cacheBust;
    if (!deployed) {
      if (manual) showToast('서버 버전 정보를 읽지 못했습니다.');
      return { status: 'error', current: window.CACHE_BUST };
    }

    if (deployed === window.CACHE_BUST) {
      try {
        if (sessionStorage.getItem(AUTO_RELOAD_GUARD_KEY) === deployed) {
          sessionStorage.removeItem(AUTO_RELOAD_GUARD_KEY);
        }
      } catch (_) {}
      if (manual) {
        showToast(`이미 최신 버전입니다 (${window.APP_VERSION || ''} · ${deployed})`);
      }
      return { status: 'up-to-date', current: window.CACHE_BUST, deployed, appVersion: info.appVersion };
    }

    // 새 버전 발견!
    if (manual) {
      showToast(`새 버전(${deployed})을 적용합니다...`);
      setTimeout(() => reloadToLatest(deployed), 400);
      return { status: 'updated', current: window.CACHE_BUST, deployed, appVersion: info.appVersion };
    }

    if (deployed === dismissedVersion) {
      return { status: 'dismissed', current: window.CACHE_BUST, deployed };
    }

    // 자동 맞춤 (항상 적용): 유휴 화면이면 즉시 적용, 진행 중이면 대기
    if (isIdleFn()) {
      if (!hasAlreadyTriedAutoReload(deployed)) {
        console.log(`[Update] 새 판 자동 적용: ${window.CACHE_BUST} → ${deployed}`);
        showToast(`새 버전(${deployed})을 적용합니다...`);
        setTimeout(() => reloadToLatest(deployed), 500);
        return { status: 'updated', current: window.CACHE_BUST, deployed, appVersion: info.appVersion };
      }
      showUpdateBanner(deployed);
      return { status: 'banner', current: window.CACHE_BUST, deployed };
    }

    // 퀴즈 또는 모달 진행 중: 대기해 두었다가 유휴 상태가 되면 자동 적용
    pendingUpdateVersion = deployed;
    console.log(`[Update] 작업 중 새 판 감지(${deployed}) — 종료 후 자동 적용 대기`);
    return { status: 'pending', current: window.CACHE_BUST, deployed };
  } catch (error) {
    console.log('[Update] 새 판 확인 건너뜀:', error.message || error);
    if (manual) showToast('버전을 확인할 수 없습니다. 네트워크를 확인해 주세요.');
    return { status: 'error', current: window.CACHE_BUST, error: error.message || String(error) };
  }
}

/**
 * 앱 시작 시 한 번 호출한다.
 * @param {{ isIdle?: () => boolean }} [opts]
 */
export function startUpdateChecker(opts = {}) {
  if (opts && typeof opts.isIdle === 'function') {
    isIdleFn = opts.isIdle;
  }
  setTimeout(() => checkForUpdate(), FIRST_CHECK_DELAY_MS);
  setInterval(() => checkForUpdate(), CHECK_INTERVAL_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      if (!applyPendingUpdateIfAny()) checkForUpdate();
    }
  });
  window.addEventListener('online', () => checkForUpdate());
}
