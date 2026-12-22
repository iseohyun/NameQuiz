/**
 * @file components/byos-deck-store.js
 * @description CharQuiz(QuizQuiz 계열) BYOS 커스텀 문제집 · 진도 저장소 및 Firebase 서버 기본 정보 병렬 연동 모듈.
 * - 커스텀 문제집 본문과 개인 진도는 BYOS 로컬 IndexedDB(`sh-byos-v1`)에서 관리한다.
 * - 불변 `meta.uuid`를 기준으로 서버 Firestore `quiz_decks/{uuid}` 기본 정보와 연결해
 *   서버 등록 후에도 지속 업데이트(rev 증가) · 추적(trace) · 공유 링크(`#s/q/{uuid}`)를 지원한다.
 * - 클라우드 미연동 사용자도 링크 수신(`#s/q/`, `#s/gd/`, `#s/od/`, `#s/url/`, `#s/z/`) 및
 *   공유(로그인 시 `#s/q/{uuid}` 서버 스냅샷, 비로그인 시 `#s/z/` 압축 링크 · `.quiz.json`)가 가능하다.
 */

import { db, auth } from './firebase-config.js';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  where,
} from 'https://www.gstatic.com/firebasejs/10.0.0/firebase-firestore.js';
import {
  buildShareCopy,
  checkLinkedUpdate,
  createEnvelope,
  createLocalAdapter,
  decodeShareHash,
  encodeShareHash,
  exportJsonFile,
  generateUuid,
  isValidUuid,
  loadSharedJson,
  parseShareRef,
  readJsonFile,
  validateEnvelope,
} from './byos-core.js';

export const APP_ID = 'namequiz';
export const BYOS_DOMAIN_PREFIX = 'byos:';

const localAdapter = createLocalAdapter('sh-byos-v1');
const deckMemoryCache = new Map(); // uuid -> deckDoc

export function isByosDomain(domain) {
  return typeof domain === 'string' && domain.startsWith(BYOS_DOMAIN_PREFIX);
}

export function getUuidFromByosDomain(domain) {
  return isByosDomain(domain) ? domain.slice(BYOS_DOMAIN_PREFIX.length) : null;
}

export function toByosDomain(uuid) {
  return `${BYOS_DOMAIN_PREFIX}${uuid}`;
}

export function getDeckPath(uuid) {
  return `quiz/${uuid}.quiz.json`;
}

export function getProgressPath(uuid) {
  return `quiz/${uuid}.progress.json`;
}

export function getCachedByosDeck(uuid) {
  return deckMemoryCache.get(uuid) || null;
}

function slugifyId(title, uuid) {
  const ascii = String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  const shortUuid = String(uuid || '').slice(0, 8);
  return ascii ? `${ascii}-${shortUuid}` : `deck-${shortUuid || Date.now()}`;
}

function getCurrentOwnerMeta() {
  const u = auth.currentUser;
  if (!u) return undefined;
  const name = (u.displayName || '').trim();
  const email = (u.email || '').trim();
  if (!name && !email) return undefined;
  return { ...(name ? { name } : {}), ...(email ? { email } : {}) };
}

/**
 * BYOS 문제집 목록(로컬 IndexedDB) 로드 및 메모리 캐시 갱신
 */
export async function listLocalDecks() {
  const rows = await localAdapter.list('quiz-deck');
  const decks = rows
    .map((r) => r.doc)
    .filter((d) => d && d.meta && isValidUuid(d.meta.uuid))
    .sort((a, b) => String(b.meta.updatedAt || '').localeCompare(String(a.meta.updatedAt || '')));
  decks.forEach((d) => deckMemoryCache.set(d.meta.uuid, d));
  return decks;
}

/**
 * 단일 문제집 로드 (메모리 캐시 우선, 없으면 IndexedDB)
 */
export async function loadLocalDeck(uuid) {
  if (!isValidUuid(uuid)) return null;
  try {
    const { doc: loaded } = await localAdapter.load(getDeckPath(uuid));
    if (loaded) deckMemoryCache.set(uuid, loaded);
    return loaded;
  } catch (_) {
    return deckMemoryCache.get(uuid) || null;
  }
}

/**
 * 문제집 생성 또는 수정 저장 (수정 시 rev + 1, 불변 uuid 유지)
 */
export async function saveLocalDeck(deckInput) {
  const isExisting = Boolean(deckInput && deckInput.meta && isValidUuid(deckInput.meta.uuid));
  const uuid = isExisting ? deckInput.meta.uuid.toLowerCase() : generateUuid();
  const existing = isExisting ? await loadLocalDeck(uuid) : null;
  const now = new Date().toISOString();

  const items = Array.isArray(deckInput?.data?.items) ? deckInput.data.items : [];
  if (items.length < 1) throw new Error('문항을 1개 이상 입력해 주세요.');

  const title = String(deckInput?.meta?.title || deckInput?.title || '내 문제집').trim();
  const ttsLang = deckInput?.data?.defaults?.ttsLang || deckInput?.ttsLang || 'ja-JP';
  const normalizedItems = items.map((it, idx) => {
    const prompt = String(it.prompt || it.answer || '').trim();
    const answer = String(it.answer || it.prompt || '').trim();
    const tts = String(it.speech?.tts || it.tts || prompt).trim();
    const item = {
      id: String(it.id || `q-${String(idx + 1).padStart(3, '0')}`),
      domain: String(it.domain || 'default'),
      prompt,
      answer,
      ...(it.dedupeKey ? { dedupeKey: String(it.dedupeKey).trim() } : {}),
      ...(it.reading ? { reading: String(it.reading).trim() } : {}),
      speech: {
        tts,
        lang: String(it.speech?.lang || ttsLang),
        ...(it.speech?.audioAsset ? { audioAsset: it.speech.audioAsset } : {}),
      },
      ...(it.hint ? { hint: String(it.hint).trim() } : {}),
      ...(it.explanation ? { explanation: String(it.explanation).trim() } : {}),
      ...(Array.isArray(it.tags) && it.tags.length ? { tags: it.tags } : {}),
      ...(it.fields && typeof it.fields === 'object' ? { fields: it.fields } : {}),
    };
    return item;
  });

  const nextRev = existing ? Number(existing.meta.rev || 1) + 1 : Number(deckInput?.meta?.rev || 1);
  const envelope = createEnvelope({
    kind: 'quiz-deck',
    id: existing?.id || deckInput?.id || slugifyId(title, uuid),
    uuid,
    originUuid: deckInput?.meta?.originUuid || existing?.meta?.originUuid,
    title,
    rev: nextRev,
    createdAt: existing?.meta?.createdAt || deckInput?.meta?.createdAt || now,
    updatedAt: now,
    updatedBy: `${APP_ID}-web`,
    visibility: deckInput?.meta?.visibility || existing?.meta?.visibility || 'public',
    owner: deckInput?.meta?.owner || existing?.meta?.owner || getCurrentOwnerMeta(),
    tags: deckInput?.meta?.tags || deckInput?.tags || existing?.meta?.tags || [],
    data: {
      app: deckInput?.data?.app || APP_ID,
      schemaVersion: 2,
      mode: deckInput?.data?.mode || 'choice',
      description: String(deckInput?.data?.description || deckInput?.description || '').trim(),
      author: String(deckInput?.data?.author || getCurrentOwnerMeta()?.name || '사용자').trim(),
      language: deckInput?.data?.language || 'ko',
      defaults: {
        mode: 'choice',
        promptKind: 'audio',
        answerKind: 'text',
        ttsLang,
        optionCount: 4,
        distractorPolicy: 'same-domain',
        earlyRecallMs: 1200,
        ...(deckInput?.data?.defaults || {}),
      },
      domains: Array.isArray(deckInput?.data?.domains) && deckInput.data.domains.length
        ? deckInput.data.domains
        : [{ id: 'default', label: title.slice(0, 24), ttsLang }],
      items: normalizedItems,
    },
  });

  if (deckInput?.meta?.importedFrom) {
    envelope.meta.importedFrom = deckInput.meta.importedFrom;
  } else if (existing?.meta?.importedFrom && !deckInput?._unlink) {
    envelope.meta.importedFrom = existing.meta.importedFrom;
  }

  const check = validateEnvelope(envelope, 'quiz-deck');
  if (!check.ok) throw new Error(check.errors.join(' '));

  await localAdapter.save(getDeckPath(uuid), envelope);
  deckMemoryCache.set(uuid, envelope);
  return envelope;
}

/**
 * 로컬 BYOS 문제집 삭제 (진도 파일 포함, 선택적으로 서버 기본 정보도 삭제)
 */
export async function removeLocalDeck(uuid, { removeFromServer = false } = {}) {
  if (!isValidUuid(uuid)) return;
  await localAdapter.remove(getDeckPath(uuid)).catch(() => {});
  await localAdapter.remove(getProgressPath(uuid)).catch(() => {});
  deckMemoryCache.delete(uuid);

  if (auth.currentUser) {
    try {
      await deleteDoc(doc(db, 'users', auth.currentUser.uid, 'byos_decks', uuid));
      if (removeFromServer) {
        await deleteDoc(doc(db, 'quiz_decks', uuid));
      }
    } catch (err) {
      console.warn('[BYOS] 서버 서재/문제집 삭제 경고:', err.message || err);
    }
  }
}

/**
 * 서버 Firestore `quiz_decks/{uuid}`에 문제집 기본 정보 게시/업데이트.
 * - externalShareRef(gd:/od:/url:)가 없으면 클라우드 미연동 사용자도 실시간 업데이트가 가능하도록
 *   압축 스냅샷(payload, 200KB 이하)을 함께 올린다.
 */
export async function publishDeckToServer(deckDoc, { visibility = 'public', externalShareRef = '' } = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error('서버 공유 링크(#s/q/)를 만들려면 로그인이 필요합니다.');

  const shareCopy = buildShareCopy(deckDoc);
  const uuid = shareCopy.meta.uuid;
  if (!isValidUuid(uuid)) throw new Error('문제집 UUID가 없습니다.');

  const parsedExt = externalShareRef ? parseShareRef(externalShareRef) : null;
  let shareType = 'server';
  let shareRef = '';
  let payload = null;

  if (parsedExt && ['gd', 'od', 'url'].includes(parsedExt.type)) {
    shareType = parsedExt.type;
    shareRef = `${parsedExt.type}:${parsedExt.value}`;
  } else {
    shareType = 'server';
    payload = await encodeShareHash(shareCopy);
    if (payload.length > 195000) {
      throw new Error('문제집 크기가 200KB를 넘어 서버 직접 공유가 어렵습니다. Google Drive 또는 외부 HTTPS URL을 연결해 주세요.');
    }
  }

  const nowMs = Date.now();
  const deckRef = doc(db, 'quiz_decks', uuid);
  const existingSnap = await getDoc(deckRef).catch(() => null);
  const createdAt = existingSnap && existingSnap.exists() ? (existingSnap.data().createdAt || nowMs) : nowMs;

  const metaDoc = {
    uuid,
    deckId: shareCopy.id,
    app: shareCopy.data.app || APP_ID,
    title: shareCopy.meta.title,
    description: String(shareCopy.data.description || '').slice(0, 1000),
    ownerUid: user.uid,
    ownerName: (user.displayName || '사용자').slice(0, 30),
    visibility: visibility === 'unlisted' ? 'unlisted' : 'public',
    shareType,
    shareRef,
    payload,
    itemCount: shareCopy.data.items.length,
    domainCount: Array.isArray(shareCopy.data.domains) ? shareCopy.data.domains.length : 1,
    tags: Array.isArray(shareCopy.meta.tags) ? shareCopy.meta.tags.slice(0, 10) : [],
    rev: Number(shareCopy.meta.rev || 1),
    originUuid: shareCopy.meta.originUuid || null,
    createdAt,
    updatedAt: nowMs,
  };

  await setDoc(deckRef, metaDoc, { merge: true });
  await setDoc(doc(db, 'users', user.uid, 'byos_decks', uuid), {
    uuid,
    app: metaDoc.app,
    title: metaDoc.title,
    role: 'owner',
    ref: `q:${uuid}`,
    rev: metaDoc.rev,
    updatedAt: nowMs,
  }, { merge: true });

  return {
    uuid,
    shareType,
    ref: `q:${uuid}`,
    hashPath: `#s/q/${uuid}`,
    metaDoc,
  };
}

/**
 * 서버 기본 정보(`quiz_decks/{uuid}`)를 읽어 문제집 JSON으로 해석한다.
 * 비로그인 · 클라우드 미연동 사용자도 누구나 호출할 수 있다.
 */
export async function resolveServerQuizDeck(uuid) {
  if (!isValidUuid(uuid)) return null;
  const snap = await getDoc(doc(db, 'quiz_decks', uuid.toLowerCase()));
  if (!snap.exists()) return null;
  const data = snap.data();
  if (data.shareType === 'server' && data.payload) {
    const decoded = await decodeShareHash(data.payload);
    return { doc: decoded, metaDoc: data };
  }
  if (data.shareRef) {
    return { shareRef: data.shareRef, metaDoc: data };
  }
  return null;
}

/**
 * 공개 문제집 카탈로그 조회 (서버 `quiz_decks`에서 visibility == 'public')
 */
export async function listPublicServerDecks(app = APP_ID) {
  try {
    const q = query(
      collection(db, 'quiz_decks'),
      where('visibility', '==', 'public'),
      where('app', '==', app),
      orderBy('updatedAt', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data());
  } catch (err) {
    // 복합 인덱스 생성 전 폴백: visibility == 'public' 만 조회 후 클라이언트 필터
    try {
      const q2 = query(collection(db, 'quiz_decks'), where('visibility', '==', 'public'), limit(40));
      const snap2 = await getDocs(q2);
      return snap2.docs
        .map((d) => d.data())
        .filter((d) => !app || d.app === app)
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    } catch (e2) {
      console.warn('[BYOS] 공개 문제집 조회 실패:', e2.message || e2);
      return [];
    }
  }
}

/**
 * 공유 링크(#s/q/, #s/gd/, #s/od/, #s/url/, #s/z/)를 받아 로컬 BYOS에 자동 저장한다.
 * 실시간 링크(q/gd/od/url)는 importedFrom.ref 를 기억해 이후 업데이트를 추적한다.
 */
export async function importDeckFromShareRef(refString) {
  const parsed = parseShareRef(refString);
  if (!parsed) throw new Error('지원하지 않는 공유 링크 형식입니다. (#s/q/, #s/z/, #s/gd/, #s/url/)');

  const remoteDoc = await loadSharedJson(parsed, {
    expectedKind: 'quiz-deck',
    resolveQuizDeckRef: resolveServerQuizDeck,
  });

  const uuid = isValidUuid(remoteDoc.meta.uuid) ? remoteDoc.meta.uuid.toLowerCase() : generateUuid();
  const isLive = parsed.type !== 'z';
  const normalizedRef = `${parsed.type}:${parsed.value}`;
  const now = new Date().toISOString();

  const savedDoc = {
    ...remoteDoc,
    meta: {
      ...remoteDoc.meta,
      uuid,
      ...(isLive
        ? {
            importedFrom: {
              ref: normalizedRef,
              uuid,
              title: remoteDoc.meta.title,
              rev: Number(remoteDoc.meta.rev || 1),
              remoteRev: Number(remoteDoc.meta.rev || 1),
              importedAt: now,
              lastCheckedAt: now,
              status: 'linked',
            },
          }
        : {}),
    },
  };

  await localAdapter.save(getDeckPath(uuid), savedDoc);
  deckMemoryCache.set(uuid, savedDoc);

  if (auth.currentUser && isLive) {
    setDoc(doc(db, 'users', auth.currentUser.uid, 'byos_decks', uuid), {
      uuid,
      app: savedDoc.data.app || APP_ID,
      title: savedDoc.meta.title,
      role: 'subscriber',
      ref: normalizedRef,
      rev: Number(savedDoc.meta.rev || 1),
      updatedAt: Date.now(),
    }, { merge: true }).catch(() => {});
  }

  return savedDoc;
}

/**
 * 링크 연동 문제집의 최신 버전(rev)을 확인한다.
 */
export async function checkDeckUplink(deckDoc) {
  return checkLinkedUpdate(deckDoc, { resolveQuizDeckRef: resolveServerQuizDeck });
}

/**
 * 링크 연동 문제집에 최신 원격 본문을 반영한다 (기존 문항 id 기반 진도 유지).
 */
export async function applyDeckUplinkUpdate(deckDoc) {
  const result = await checkDeckUplink(deckDoc);
  if (!result.remoteDoc) throw new Error('원본 문제집을 불러오지 못했습니다.');
  const uuid = deckDoc.meta.uuid;
  const now = new Date().toISOString();
  const updated = {
    ...result.remoteDoc,
    meta: {
      ...result.remoteDoc.meta,
      uuid,
      importedFrom: {
        ...(deckDoc.meta.importedFrom || {}),
        rev: result.remoteRev,
        remoteRev: result.remoteRev,
        lastCheckedAt: now,
        status: 'linked',
      },
    },
  };
  await localAdapter.save(getDeckPath(uuid), updated);
  deckMemoryCache.set(uuid, updated);
  return updated;
}

/**
 * 업링크 연결을 끊고 독립 문서로 전환한다.
 */
export async function unlinkDeckUplink(deckDoc) {
  const uuid = deckDoc.meta.uuid;
  const next = JSON.parse(JSON.stringify(deckDoc));
  delete next.meta.importedFrom;
  next.meta.updatedAt = new Date().toISOString();
  await localAdapter.save(getDeckPath(uuid), next);
  deckMemoryCache.set(uuid, next);
  return next;
}

/**
 * 로그인 시 서버 `users/{uid}/byos_decks` 서재 색인을 읽어 로컬에 없는 문제집을 자동 복원한다.
 */
export async function syncUserByosLibraryFromServer() {
  const user = auth.currentUser;
  if (!user) return [];
  try {
    const snap = await getDocs(collection(db, 'users', user.uid, 'byos_decks'));
    const restored = [];
    for (const d of snap.docs) {
      const entry = d.data();
      if (!entry || !isValidUuid(entry.uuid) || !entry.ref) continue;
      if (entry.app && entry.app !== APP_ID) continue;
      const existing = await loadLocalDeck(entry.uuid);
      if (!existing || Number(entry.rev || 0) > Number(existing.meta?.rev || 0)) {
        try {
          const imported = await importDeckFromShareRef(entry.ref);
          restored.push(imported);
        } catch (err) {
          console.warn(`[BYOS] 서재 복원 건너뜀(${entry.uuid}):`, err.message || err);
        }
      }
    }
    return restored;
  } catch (err) {
    console.warn('[BYOS] 서버 서재 동기화 생략:', err.message || err);
    return [];
  }
}

/**
 * BYOS 문제집 개인 학습 진도 로드 (`quiz/{uuid}.progress.json`)
 * 반환 형태: CharQuiz engine.js 의 dbData (`{ [charId]: progressRecord }`)
 */
export async function loadByosDeckProgress(uuid) {
  if (!isValidUuid(uuid)) return {};
  try {
    const { doc: progDoc } = await localAdapter.load(getProgressPath(uuid));
    return (progDoc && progDoc.data && progDoc.data.records) ? progDoc.data.records : {};
  } catch (_) {
    return {};
  }
}

/**
 * BYOS 문제집 개인 학습 진도 저장 (`quiz/{uuid}.progress.json`, visibility: private)
 */
export async function saveByosDeckProgress(uuid, recordsMap) {
  if (!isValidUuid(uuid)) return;
  const deck = await loadLocalDeck(uuid);
  const title = deck ? `${deck.meta.title} — 학습 진도` : `커스텀 문제집 진도 (${uuid.slice(0, 8)})`;
  let prevRev = 0;
  try {
    const { doc: existing } = await localAdapter.load(getProgressPath(uuid));
    prevRev = Number(existing?.meta?.rev || 0);
  } catch (_) {}

  const progEnvelope = createEnvelope({
    kind: 'quiz-progress',
    id: `progress-${uuid}`,
    uuid: false,
    title,
    rev: prevRev + 1,
    visibility: 'private',
    data: {
      app: APP_ID,
      deckId: deck?.id || uuid,
      deckUuid: uuid,
      deckRef: deck?.meta?.importedFrom?.ref || `local:${uuid}`,
      engine: 'quizquiz-rt-sm2-v1',
      records: recordsMap || {},
    },
  });
  await localAdapter.save(getProgressPath(uuid), progEnvelope);
}

/**
 * BYOS 커스텀 문제집을 CharQuiz engine.js 의 getFlattenedDataset() 형식으로 변환
 */
export function getByosFlattenedDataset(uuid) {
  const deck = deckMemoryCache.get(uuid);
  if (!deck || !Array.isArray(deck.data?.items)) return [];
  const defaultLang = deck.data?.defaults?.ttsLang || 'ja-JP';
  return deck.data.items.map((item, idx) => ({
    charId: idx,
    itemId: item.id,
    char: item.answer || item.prompt,
    prompt: item.prompt,
    answer: item.answer,
    dedupeKey: item.dedupeKey || item.answer || item.prompt,
    ttsText: item.speech?.tts || item.prompt,
    ttsLang: item.speech?.lang || defaultLang,
    hint: item.hint || '',
    reading: item.reading || '',
  }));
}

export {
  buildShareCopy,
  encodeShareHash,
  exportJsonFile,
  readJsonFile,
  parseShareRef,
  isValidUuid,
};
