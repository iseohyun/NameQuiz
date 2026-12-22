/**
 * @file components/deck-studio-ui.js
 * @description CharQuiz(QuizQuiz 계열) 문제 만들기 · 내 문제집(BYOS) 관리 · 공유 서랍(Common GUI 표준) UI 모듈.
 */

import { auth } from './firebase-config.js';
import { APP_BASE_URL } from './app-config.js';
import { showToast } from './update-checker.js';
import {
  APP_ID,
  applyDeckUplinkUpdate,
  buildShareCopy,
  checkDeckUplink,
  encodeShareHash,
  exportJsonFile,
  importDeckFromShareRef,
  listLocalDecks,
  listPublicServerDecks,
  loadLocalDeck,
  parseShareRef,
  publishDeckToServer,
  readJsonFile,
  removeLocalDeck,
  saveLocalDeck,
  toByosDomain,
  unlinkDeckUplink,
} from './byos-deck-store.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatOwnerLabel(owner) {
  const name = owner?.name || '';
  const email = owner?.email || '';
  if (!name && !email) return '사용자: 이름없음';
  if (!email) return `사용자:${name}`;
  const shortEmail = email.length > 16 ? `${email.slice(0, 14)}...` : email;
  return `사용자:${name || '사용자'}(${shortEmail})`;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (_) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

/**
 * Common GUI 표준 공유 서랍 (`share-sheet-owner-and-mode` 준수)
 * - 타이틀: 원본 사용자(`사용자:이름(메일)` / 미로그인 시 `사용자: 이름없음`) + 업링크 시 새로고침·링크끊기 아이콘
 * - 공유방식: `링크` (사후 편집이 서로에게 업데이트 됩니다.) / `파일복사` (독립적인 문제집으로 파일이 전달됩니다.)
 * - 하단 100% 폭: `공유` / `취소`
 */
export function openDeckShareDrawer(deckDoc, { onUpdated, onRequestLogin } = {}) {
  document.getElementById('byos-share-drawer')?.remove();

  let currentDoc = deckDoc;
  const isLoggedIn = Boolean(auth.currentUser);
  const ownerMeta = currentDoc.meta.owner || (auth.currentUser
    ? { name: auth.currentUser.displayName || '', email: auth.currentUser.email || '' }
    : null);
  const hasUplink = Boolean(currentDoc.meta?.importedFrom?.ref);

  const backdrop = document.createElement('div');
  backdrop.id = 'byos-share-drawer';
  backdrop.className = 'byos-sheet-backdrop';
  backdrop.innerHTML = `
    <div class="byos-sheet" role="dialog" aria-modal="true" aria-label="문제집 공유">
      <div class="byos-sheet-header">
        <button type="button" class="byos-owner-btn" id="byos-share-owner-btn" title="${ownerMeta ? '원본 작성자' : '로그인하여 작성자 정보 연결'}">
          ${esc(formatOwnerLabel(ownerMeta))}
        </button>
        <div class="byos-sheet-header-actions" id="byos-uplink-actions" ${hasUplink ? '' : 'hidden'}>
          <button type="button" class="byos-icon-btn" id="byos-uplink-refresh" title="원본 최신 판 확인 · 반영" aria-label="새로고침">
            <span class="material-symbols-outlined">refresh</span>
          </button>
          <button type="button" class="byos-icon-btn" id="byos-uplink-unlink" title="원본 링크 연결 끊기" aria-label="링크 연결 끊기">
            <span class="material-symbols-outlined">link</span>
          </button>
        </div>
      </div>

      <div class="byos-sheet-body">
        <div class="byos-share-deck-summary">
          <strong>${esc(currentDoc.meta.title)}</strong>
          <span>${currentDoc.data.items.length}문항 · v${currentDoc.meta.rev || 1}</span>
        </div>

        <div class="byos-share-row">
          <label class="byos-share-label">공유방식</label>
          <div class="byos-seg-group" role="radiogroup" aria-label="공유방식">
            <button type="button" class="byos-seg-btn active" data-share-mode="link">링크</button>
            <button type="button" class="byos-seg-btn" data-share-mode="file">파일복사</button>
          </div>
          <p class="byos-share-desc" id="byos-share-mode-desc">사후 편집이 서로에게 업데이트 됩니다.</p>
        </div>

        <div id="byos-share-link-options">
          <div class="byos-share-row">
            <label class="byos-share-label">공개 범위</label>
            <select id="byos-share-visibility" class="byos-input">
              <option value="public">공개 목록에 노출 (누구나 검색·가져오기)</option>
              <option value="unlisted">링크 아는 사람만 (목록 미노출)</option>
            </select>
          </div>
          <div class="byos-share-row">
            <label class="byos-share-label">외부 BYOS 저장소 링크 (선택 · Google Drive / OneDrive / HTTPS)</label>
            <input type="text" id="byos-share-ext-ref" class="byos-input"
              placeholder="비워두면 서버 기본 정보(#s/q/UUID)로 자동 공유"
              value="${esc(currentDoc.meta?.importedFrom?.ref && !currentDoc.meta.importedFrom.ref.startsWith('q:') ? currentDoc.meta.importedFrom.ref : '')}">
            <p class="byos-share-hint">
              ${isLoggedIn
                ? '로그인 상태: 서버 기본 정보에 등록되어 클라우드 미연동 사용자도 실시간 업데이트 링크(#s/q/)를 받을 수 있습니다.'
                : '비로그인 상태: URL 압축 링크(#s/z/)로 공유됩니다. 로그인하면 사후 수정이 반영되는 #s/q/ 링크를 만들 수 있어요.'}
            </p>
          </div>
        </div>

        <div id="byos-share-result-box" class="byos-share-result" hidden>
          <input type="text" id="byos-share-url-output" class="byos-input" readonly>
          <button type="button" class="byos-btn-secondary" id="byos-share-copy-btn">복사</button>
        </div>
      </div>

      <div class="byos-sheet-footer">
        <button type="button" class="byos-btn-primary" id="byos-share-submit">공유</button>
        <button type="button" class="byos-btn-cancel" id="byos-share-cancel">취소</button>
      </div>
    </div>
  `;

  let shareMode = 'link';

  const close = () => backdrop.remove();
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
  backdrop.querySelector('#byos-share-cancel').addEventListener('click', close);

  backdrop.querySelector('#byos-share-owner-btn').addEventListener('click', () => {
    if (!auth.currentUser && typeof onRequestLogin === 'function') {
      close();
      onRequestLogin();
    }
  });

  // 업링크 새로고침 / 연결 끊기
  backdrop.querySelector('#byos-uplink-refresh')?.addEventListener('click', async () => {
    showToast('원본 최신 버전을 확인 중...');
    const res = await checkDeckUplink(currentDoc);
    if (res.status === 'update-available') {
      currentDoc = await applyDeckUplinkUpdate(currentDoc);
      showToast(`최신 버전(v${currentDoc.meta.rev})을 반영했습니다.`);
      if (typeof onUpdated === 'function') onUpdated(currentDoc);
    } else if (res.status === 'linked') {
      showToast('이미 최신 버전입니다.');
    } else if (res.status === 'broken') {
      showToast('원본 링크가 삭제되었거나 접근할 수 없습니다.');
    } else {
      showToast('네트워크를 확인해 주세요.');
    }
  });

  backdrop.querySelector('#byos-uplink-unlink')?.addEventListener('click', async () => {
    if (!window.confirm('원본 링크 연결을 끊고 독립 문제집으로 전환할까요? (현재 받아 둔 문제집은 유지됩니다)')) return;
    currentDoc = await unlinkDeckUplink(currentDoc);
    backdrop.querySelector('#byos-uplink-actions').hidden = true;
    showToast('원본 링크 연결을 끊었습니다.');
    if (typeof onUpdated === 'function') onUpdated(currentDoc);
  });

  // 공유방식 전환
  backdrop.querySelectorAll('[data-share-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      shareMode = btn.dataset.shareMode;
      backdrop.querySelectorAll('[data-share-mode]').forEach((b) => b.classList.toggle('active', b === btn));
      const desc = backdrop.querySelector('#byos-share-mode-desc');
      const linkOpts = backdrop.querySelector('#byos-share-link-options');
      if (shareMode === 'link') {
        desc.textContent = '사후 편집이 서로에게 업데이트 됩니다.';
        linkOpts.hidden = false;
      } else {
        desc.textContent = '독립적인 문제집으로 파일이 전달됩니다.';
        linkOpts.hidden = true;
      }
    });
  });

  backdrop.querySelector('#byos-share-copy-btn').addEventListener('click', async () => {
    const val = backdrop.querySelector('#byos-share-url-output').value;
    if (val && await copyText(val)) showToast('공유 링크를 복사했습니다.');
  });

  backdrop.querySelector('#byos-share-submit').addEventListener('click', async () => {
    const submitBtn = backdrop.querySelector('#byos-share-submit');
    submitBtn.disabled = true;
    try {
      if (shareMode === 'file') {
        exportJsonFile(buildShareCopy(currentDoc), `${currentDoc.id || 'deck'}.quiz.json`);
        showToast('문제집 JSON 파일을 내보냈습니다.');
        close();
        return;
      }

      // 링크 공유
      const visibility = backdrop.querySelector('#byos-share-visibility').value;
      const extRef = backdrop.querySelector('#byos-share-ext-ref').value.trim();
      let shareUrl = '';

      if (auth.currentUser) {
        const published = await publishDeckToServer(currentDoc, { visibility, externalShareRef: extRef });
        shareUrl = `${APP_BASE_URL}${published.hashPath}`;
      } else if (extRef && parseShareRef(extRef)) {
        const parsed = parseShareRef(extRef);
        shareUrl = `${APP_BASE_URL}#s/${parsed.type}/${parsed.type === 'url' ? encodeURIComponent(parsed.value) : parsed.value}`;
      } else {
        const encoded = await encodeShareHash(buildShareCopy(currentDoc));
        shareUrl = `${APP_BASE_URL}#s/z/${encoded}`;
      }

      const outBox = backdrop.querySelector('#byos-share-result-box');
      const outInput = backdrop.querySelector('#byos-share-url-output');
      outInput.value = shareUrl;
      outBox.hidden = false;
      const copied = await copyText(shareUrl);
      showToast(copied ? '공유 링크를 만들고 복사했습니다!' : '공유 링크가 생성되었습니다.');
    } catch (err) {
      showToast(`공유 실패: ${err.message || err}`);
    } finally {
      submitBtn.disabled = false;
    }
  });

  document.body.appendChild(backdrop);
}

/**
 * 문제 만들기 · 내 문제집 · 공유 문제집 탐색 전체 화면 모달
 */
export async function openDeckStudioModal({ activeDomain, onSelectDeck, onRequestLogin } = {}) {
  document.getElementById('byos-studio-overlay')?.remove();

  const overlay = document.createElement('div');
  overlay.id = 'byos-studio-overlay';
  overlay.className = 'modal-overlay modal-fullscreen';
  overlay.innerHTML = `
    <div class="modal-content byos-studio-modal">
      <div class="modal-header">
        <h2>📚 내 문제집 · 만들기</h2>
        <button type="button" class="modal-close" id="byos-studio-close" aria-label="닫기">&times;</button>
      </div>
      <div class="byos-studio-tabs" role="tablist">
        <button type="button" class="byos-tab-btn active" data-tab="mine">내 문제집</button>
        <button type="button" class="byos-tab-btn" data-tab="editor">문제 만들기</button>
        <button type="button" class="byos-tab-btn" data-tab="discover">공유 문제집</button>
      </div>
      <div class="modal-body byos-studio-body">
        <div id="byos-panel-mine" class="byos-panel"></div>
        <div id="byos-panel-editor" class="byos-panel" hidden></div>
        <div id="byos-panel-discover" class="byos-panel" hidden></div>
      </div>
    </div>
  `;

  let editingDoc = null;
  let editorItems = [];

  const closeStudio = () => overlay.remove();
  overlay.querySelector('#byos-studio-close').addEventListener('click', closeStudio);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeStudio(); });

  const switchTab = (tabName) => {
    overlay.querySelectorAll('.byos-tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
    overlay.querySelector('#byos-panel-mine').hidden = tabName !== 'mine';
    overlay.querySelector('#byos-panel-editor').hidden = tabName !== 'editor';
    overlay.querySelector('#byos-panel-discover').hidden = tabName !== 'discover';
    if (tabName === 'mine') renderMinePanel();
    if (tabName === 'editor') renderEditorPanel();
    if (tabName === 'discover') renderDiscoverPanel();
  };

  overlay.querySelectorAll('.byos-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // 1) 내 문제집 목록 패널
  async function renderMinePanel() {
    const panel = overlay.querySelector('#byos-panel-mine');
    panel.innerHTML = '<p class="byos-muted">불러오는 중...</p>';
    const decks = await listLocalDecks();

    panel.innerHTML = `
      <div class="byos-toolbar">
        <button type="button" class="byos-btn-primary" id="byos-new-deck-btn">+ 새 문제집 만들기</button>
        <button type="button" class="byos-btn-secondary" id="byos-import-link-btn">🔗 링크로 받기</button>
        <label class="byos-btn-secondary byos-file-label">
          📂 JSON 가져오기
          <input type="file" id="byos-import-file-input" accept=".json,application/json" hidden>
        </label>
      </div>
      <div class="byos-deck-list" id="byos-deck-list">
        ${decks.length === 0
          ? `<div class="byos-empty">
              <p>아직 만든 문제집이 없습니다.</p>
              <p class="byos-muted">「+ 새 문제집 만들기」로 나만의 문자·단어 퀴즈를 만들거나, 공유 링크/JSON 파일을 받아 바로 학습해 보세요.</p>
            </div>`
          : decks.map((d) => {
              const uuid = d.meta.uuid;
              const isSelected = activeDomain === toByosDomain(uuid);
              const imp = d.meta.importedFrom;
              const linkBadge = imp?.ref
                ? `<span class="byos-badge-link" title="원본 링크 연동 중">${imp.status === 'update-available' ? '⬆️ 업데이트 있음' : imp.status === 'broken' ? '⚠️ 링크 끊김' : '🔗 연동 중'}</span>`
                : '<span class="byos-badge-local">BYOS</span>';
              return `
                <div class="byos-deck-card ${isSelected ? 'is-active' : ''}" data-uuid="${esc(uuid)}">
                  <div class="byos-deck-card-head">
                    <div>
                      <strong>${esc(d.meta.title)}</strong>
                      ${linkBadge}
                    </div>
                    <span class="byos-deck-meta">${d.data.items.length}문항 · v${d.meta.rev || 1} · ${esc(d.data.defaults?.ttsLang || 'ja-JP')}</span>
                  </div>
                  ${d.data.description ? `<p class="byos-deck-desc">${esc(d.data.description)}</p>` : ''}
                  <div class="byos-deck-uuid" title="불변 추적 UUID">UUID: ${esc(uuid.slice(0, 8))}…</div>
                  <div class="byos-deck-actions">
                    <button type="button" class="byos-btn-primary byos-act-play">${isSelected ? '학습 중 ✓' : '학습에 적용'}</button>
                    <button type="button" class="byos-btn-secondary byos-act-edit">편집</button>
                    <button type="button" class="byos-btn-secondary byos-act-share">공유</button>
                    ${imp?.ref ? '<button type="button" class="byos-btn-secondary byos-act-sync">업데이트 확인</button>' : ''}
                    <button type="button" class="byos-btn-danger byos-act-del">삭제</button>
                  </div>
                </div>`;
            }).join('')}
      </div>
    `;

    panel.querySelector('#byos-new-deck-btn').addEventListener('click', () => {
      editingDoc = null;
      editorItems = [
        { id: 'q-001', prompt: '', answer: '', tts: '', hint: '' },
        { id: 'q-002', prompt: '', answer: '', tts: '', hint: '' },
        { id: 'q-003', prompt: '', answer: '', tts: '', hint: '' },
        { id: 'q-004', prompt: '', answer: '', tts: '', hint: '' },
      ];
      switchTab('editor');
    });

    panel.querySelector('#byos-import-link-btn').addEventListener('click', async () => {
      const raw = window.prompt('공유 링크 또는 참조를 붙여넣어 주세요.\n예: #s/q/{uuid}, #s/z/..., #s/gd/{id}, #s/url/https://...');
      if (!raw || !raw.trim()) return;
      try {
        const hashIdx = raw.indexOf('#s/');
        const refInput = hashIdx >= 0 ? raw.slice(hashIdx) : raw.trim();
        const imported = await importDeckFromShareRef(refInput);
        showToast(`"${imported.meta.title}" 문제집을 가져왔습니다!`);
        renderMinePanel();
      } catch (err) {
        showToast(`가져오기 실패: ${err.message || err}`);
      }
    });

    panel.querySelector('#byos-import-file-input').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const parsed = await readJsonFile(file, 'quiz-deck');
        const saved = await saveLocalDeck(parsed);
        showToast(`"${saved.meta.title}" 문제집을 가져왔습니다!`);
        renderMinePanel();
      } catch (err) {
        showToast(`JSON 읽기 실패: ${err.message || err}`);
      }
    });

    panel.querySelectorAll('.byos-deck-card').forEach((card) => {
      const uuid = card.dataset.uuid;
      card.querySelector('.byos-act-play').addEventListener('click', async () => {
        const doc = await loadLocalDeck(uuid);
        if (!doc) return;
        if (typeof onSelectDeck === 'function') onSelectDeck(doc);
        showToast(`"${doc.meta.title}" 문제집으로 전환했습니다.`);
        closeStudio();
      });

      card.querySelector('.byos-act-edit').addEventListener('click', async () => {
        const doc = await loadLocalDeck(uuid);
        if (!doc) return;
        editingDoc = doc;
        editorItems = doc.data.items.map((it) => ({
          id: it.id,
          prompt: it.prompt || '',
          answer: it.answer || '',
          tts: it.speech?.tts || it.prompt || '',
          hint: it.hint || '',
        }));
        switchTab('editor');
      });

      card.querySelector('.byos-act-share').addEventListener('click', async () => {
        const doc = await loadLocalDeck(uuid);
        if (!doc) return;
        openDeckShareDrawer(doc, {
          onUpdated: () => renderMinePanel(),
          onRequestLogin,
        });
      });

      card.querySelector('.byos-act-sync')?.addEventListener('click', async () => {
        const doc = await loadLocalDeck(uuid);
        if (!doc) return;
        const res = await checkDeckUplink(doc);
        if (res.status === 'update-available') {
          const updated = await applyDeckUplinkUpdate(doc);
          showToast(`v${updated.meta.rev}로 업데이트했습니다!`);
          renderMinePanel();
        } else if (res.status === 'linked') {
          showToast('이미 최신 버전입니다.');
        } else {
          showToast('원본 링크를 확인할 수 없습니다.');
        }
      });

      card.querySelector('.byos-act-del').addEventListener('click', async () => {
        if (!window.confirm('이 문제집과 학습 진도를 삭제할까요?')) return;
        await removeLocalDeck(uuid);
        showToast('문제집을 삭제했습니다.');
        renderMinePanel();
      });
    });
  }

  // 2) 문제 만들기 / 편집 패널
  function renderEditorPanel() {
    const panel = overlay.querySelector('#byos-panel-editor');
    if (!editorItems.length) {
      editorItems = [
        { id: 'q-001', prompt: '', answer: '', tts: '', hint: '' },
        { id: 'q-002', prompt: '', answer: '', tts: '', hint: '' },
        { id: 'q-003', prompt: '', answer: '', tts: '', hint: '' },
        { id: 'q-004', prompt: '', answer: '', tts: '', hint: '' },
      ];
    }

    const titleVal = editingDoc?.meta?.title || '';
    const descVal = editingDoc?.data?.description || '';
    const ttsLangVal = editingDoc?.data?.defaults?.ttsLang || 'ja-JP';
    const tagsVal = (editingDoc?.meta?.tags || []).join(', ');
    const uuidVal = editingDoc?.meta?.uuid || '(저장 시 불변 UUID 자동 생성)';

    panel.innerHTML = `
      <form id="byos-editor-form" class="byos-editor-form">
        <div class="byos-form-grid">
          <label class="byos-field">
            <span>문제집 제목 *</span>
            <input type="text" id="byos-ed-title" class="byos-input" required maxlength="120" placeholder="예: 헷갈리는 일본어 탁음 모음" value="${esc(titleVal)}">
          </label>
          <label class="byos-field">
            <span>음성 언어 (TTS)</span>
            <select id="byos-ed-lang" class="byos-input">
              <option value="ja-JP" ${ttsLangVal === 'ja-JP' ? 'selected' : ''}>일본어 (ja-JP)</option>
              <option value="ko-KR" ${ttsLangVal === 'ko-KR' ? 'selected' : ''}>한국어 (ko-KR)</option>
              <option value="en-US" ${ttsLangVal === 'en-US' ? 'selected' : ''}>영어 (en-US)</option>
            </select>
          </label>
        </div>

        <label class="byos-field">
          <span>설명</span>
          <input type="text" id="byos-ed-desc" class="byos-input" maxlength="300" placeholder="문제집 소개 (선택)" value="${esc(descVal)}">
        </label>

        <div class="byos-form-grid">
          <label class="byos-field">
            <span>태그 (쉼표 구분)</span>
            <input type="text" id="byos-ed-tags" class="byos-input" placeholder="일본어, 탁음, 기초" value="${esc(tagsVal)}">
          </label>
          <div class="byos-field">
            <span>문제집 추적 UUID</span>
            <div class="byos-uuid-pill">${esc(uuidVal)}</div>
          </div>
        </div>

        <details class="byos-bulk-box">
          <summary>⚡ 빠른 일괄 입력 (한 줄에 하나: <code>글자</code> 또는 <code>글자, 발음TTS, 힌트</code>)</summary>
          <textarea id="byos-bulk-text" class="byos-textarea" rows="4" placeholder="が, が, か에 탁점&#10;ぎ, ぎ, き에 탁점&#10;ぐ, ぐ, く에 탁점&#10;げ, げ, け에 탁점"></textarea>
          <button type="button" class="byos-btn-secondary" id="byos-bulk-apply">일괄 추가</button>
        </details>

        <div class="byos-items-head">
          <strong>문항 목록 (<span id="byos-item-count">${editorItems.length}</span>개 · 최소 4개 권장)</strong>
          <button type="button" class="byos-btn-secondary" id="byos-add-item-btn">+ 문항 추가</button>
        </div>

        <div id="byos-items-rows" class="byos-items-rows"></div>

        <div class="byos-editor-footer">
          <button type="submit" class="byos-btn-primary">💾 BYOS 저장</button>
          <button type="button" class="byos-btn-secondary" id="byos-save-and-share">🚀 저장 후 바로 공유</button>
          <button type="button" class="byos-btn-cancel" id="byos-ed-cancel">목록으로</button>
        </div>
      </form>
    `;

    const rowsEl = panel.querySelector('#byos-items-rows');

    const syncDomToItems = () => {
      rowsEl.querySelectorAll('.byos-item-row').forEach((row, idx) => {
        if (!editorItems[idx]) return;
        editorItems[idx].prompt = row.querySelector('.ed-prompt').value;
        editorItems[idx].answer = row.querySelector('.ed-answer').value;
        editorItems[idx].tts = row.querySelector('.ed-tts').value;
        editorItems[idx].hint = row.querySelector('.ed-hint').value;
      });
    };

    const renderRows = () => {
      panel.querySelector('#byos-item-count').textContent = String(editorItems.length);
      rowsEl.innerHTML = editorItems.map((it, idx) => `
        <div class="byos-item-row" data-idx="${idx}">
          <span class="byos-item-num">${idx + 1}</span>
          <input type="text" class="byos-input ed-prompt" placeholder="표기/정답 *" value="${esc(it.prompt)}">
          <input type="text" class="byos-input ed-answer" placeholder="보기 표시(비우면 표기)" value="${esc(it.answer)}">
          <input type="text" class="byos-input ed-tts" placeholder="읽기/TTS(비우면 표기)" value="${esc(it.tts)}">
          <input type="text" class="byos-input ed-hint" placeholder="힌트(선택)" value="${esc(it.hint)}">
          <button type="button" class="byos-icon-btn ed-del" title="삭제" aria-label="문항 삭제">&times;</button>
        </div>
      `).join('');

      rowsEl.querySelectorAll('.ed-del').forEach((btn) => {
        btn.addEventListener('click', () => {
          syncDomToItems();
          const idx = Number(btn.closest('.byos-item-row').dataset.idx);
          editorItems.splice(idx, 1);
          renderRows();
        });
      });
    };

    renderRows();

    panel.querySelector('#byos-add-item-btn').addEventListener('click', () => {
      syncDomToItems();
      editorItems.push({
        id: `q-${String(editorItems.length + 1).padStart(3, '0')}`,
        prompt: '',
        answer: '',
        tts: '',
        hint: '',
      });
      renderRows();
    });

    panel.querySelector('#byos-bulk-apply').addEventListener('click', () => {
      syncDomToItems();
      const raw = panel.querySelector('#byos-bulk-text').value;
      const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (!lines.length) return;
      // 비어 있는 초기 줄 정리
      editorItems = editorItems.filter((it) => it.prompt.trim() || it.answer.trim());
      lines.forEach((line) => {
        const parts = line.split(',').map((s) => s.trim());
        const prompt = parts[0] || '';
        if (!prompt) return;
        editorItems.push({
          id: `q-${String(editorItems.length + 1).padStart(3, '0')}`,
          prompt,
          answer: prompt,
          tts: parts[1] || prompt,
          hint: parts[2] || '',
        });
      });
      panel.querySelector('#byos-bulk-text').value = '';
      renderRows();
      showToast(`${lines.length}개 문항을 추가했습니다.`);
    });

    const performSave = async (openShareAfter) => {
      syncDomToItems();
      const title = panel.querySelector('#byos-ed-title').value.trim();
      const description = panel.querySelector('#byos-ed-desc').value.trim();
      const ttsLang = panel.querySelector('#byos-ed-lang').value;
      const tags = panel.querySelector('#byos-ed-tags').value
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const validItems = editorItems
        .map((it, idx) => ({
          id: it.id || `q-${String(idx + 1).padStart(3, '0')}`,
          prompt: it.prompt.trim() || it.answer.trim(),
          answer: it.answer.trim() || it.prompt.trim(),
          speech: { tts: it.tts.trim() || it.prompt.trim() || it.answer.trim(), lang: ttsLang },
          hint: it.hint.trim(),
        }))
        .filter((it) => it.prompt && it.answer);

      if (!title) {
        showToast('문제집 제목을 입력해 주세요.');
        return;
      }
      if (validItems.length < 1) {
        showToast('문항을 1개 이상 입력해 주세요.');
        return;
      }

      const payload = {
        ...(editingDoc ? editingDoc : {}),
        meta: {
          ...(editingDoc?.meta || {}),
          title,
          tags,
        },
        data: {
          ...(editingDoc?.data || {}),
          app: APP_ID,
          description,
          defaults: {
            ...(editingDoc?.data?.defaults || {}),
            ttsLang,
          },
          items: validItems,
        },
      };

      const saved = await saveLocalDeck(payload);
      editingDoc = saved;
      showToast(`"${saved.meta.title}" 저장 완료 (v${saved.meta.rev})`);

      if (openShareAfter) {
        openDeckShareDrawer(saved, { onUpdated: () => renderMinePanel(), onRequestLogin });
      } else {
        switchTab('mine');
      }
    };

    panel.querySelector('#byos-editor-form').addEventListener('submit', (e) => {
      e.preventDefault();
      performSave(false).catch((err) => showToast(`저장 실패: ${err.message || err}`));
    });

    panel.querySelector('#byos-save-and-share').addEventListener('click', () => {
      performSave(true).catch((err) => showToast(`저장 실패: ${err.message || err}`));
    });

    panel.querySelector('#byos-ed-cancel').addEventListener('click', () => switchTab('mine'));
  }

  // 3) 공유 문제집 탐색 패널 (서버 quiz_decks 공개 목록)
  async function renderDiscoverPanel() {
    const panel = overlay.querySelector('#byos-panel-discover');
    panel.innerHTML = '<p class="byos-muted">공유 문제집 목록을 불러오는 중...</p>';
    const publicDecks = await listPublicServerDecks(APP_ID);

    if (!publicDecks.length) {
      panel.innerHTML = `
        <div class="byos-empty">
          <p>아직 공개된 공유 문제집이 없습니다.</p>
          <p class="byos-muted">내가 만든 문제집을 공유하면 이곳에 올라갑니다.</p>
        </div>`;
      return;
    }

    panel.innerHTML = `
      <div class="byos-deck-list">
        ${publicDecks.map((m) => `
          <div class="byos-deck-card" data-uuid="${esc(m.uuid)}">
            <div class="byos-deck-card-head">
              <strong>${esc(m.title)}</strong>
              <span class="byos-deck-meta">${m.itemCount || 0}문항 · v${m.rev || 1} · by ${esc(m.ownerName || '사용자')}</span>
            </div>
            ${m.description ? `<p class="byos-deck-desc">${esc(m.description)}</p>` : ''}
            <div class="byos-deck-actions">
              <button type="button" class="byos-btn-primary byos-act-import-public">내 저장소에 받기</button>
            </div>
          </div>
        `).join('')}
      </div>
    `;

    panel.querySelectorAll('.byos-act-import-public').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const uuid = btn.closest('.byos-deck-card').dataset.uuid;
        btn.disabled = true;
        try {
          const imported = await importDeckFromShareRef(`q:${uuid}`);
          showToast(`"${imported.meta.title}" 문제집을 내 저장소에 받았습니다!`);
          switchTab('mine');
        } catch (err) {
          showToast(`받기 실패: ${err.message || err}`);
          btn.disabled = false;
        }
      });
    });
  }

  document.body.appendChild(overlay);
  renderMinePanel();
}
