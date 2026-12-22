/**
 * @file components/byos-core.js
 * @description SH BYOS 데이터 표준(sh-byos/1.0) ES 모듈 클라이언트.
 *   표준 원본: https://iseohyun.com/sh-standard/byos/client/byos.js
 *   기능: 봉투 생성/검증, 불변 UUID 발급/검증, 공유 사본 생성, URL 압축 공유(#s/z/),
 *   Google Drive(#s/gd/) · OneDrive(#s/od/) · HTTPS(#s/url/) · QuizQuiz 서버(#s/q/{uuid}) 로드,
 *   업링크 업데이트 감지, 로컬 IndexedDB StorageAdapter, JSON 파일 내보내기/가져오기.
 */

export const SPEC = 'sh-byos/1.0';
export const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
export const SCHEMA_BASE = 'https://iseohyun.com/sh-standard/byos/schemas/';
export const SCHEMA_BY_KIND = {
  'plan': `${SCHEMA_BASE}plan.v1.schema.json`,
  'quiz-deck': `${SCHEMA_BASE}quiz-deck.v1.schema.json`,
  'quiz-progress': `${SCHEMA_BASE}quiz-progress.v1.schema.json`,
};

export function isValidUuid(str) {
  return typeof str === 'string' && UUID_RE.test(str.trim());
}

export function generateUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function hasEmbeddedBase64(val) {
  if (typeof val === 'string') {
    return /^data:[^;,]+;base64,/i.test(val) && val.length > 256;
  }
  if (Array.isArray(val)) return val.some(hasEmbeddedBase64);
  if (val && typeof val === 'object') {
    return Object.values(val).some(hasEmbeddedBase64);
  }
  return false;
}

export function createEnvelope(opts = {}) {
  const kind = String(opts.kind || '').trim();
  const now = new Date().toISOString();
  const resolvedUuid = opts.uuid === false
    ? undefined
    : (isValidUuid(opts.uuid) ? opts.uuid.trim().toLowerCase() : (kind === 'quiz-deck' || opts.autoUuid ? generateUuid() : undefined));

  const doc = {
    $schema: opts.$schema || SCHEMA_BY_KIND[kind] || `${SCHEMA_BASE}envelope.v1.schema.json`,
    spec: SPEC,
    kind,
    id: String(opts.id || `${kind}-${Date.now()}`),
    meta: {
      title: String(opts.title || '제목 없음'),
      ...(resolvedUuid ? { uuid: resolvedUuid } : {}),
      ...(isValidUuid(opts.originUuid) ? { originUuid: opts.originUuid.trim().toLowerCase() } : {}),
      rev: Number.isInteger(opts.rev) && opts.rev >= 1 ? opts.rev : 1,
      createdAt: opts.createdAt || now,
      updatedAt: opts.updatedAt || now,
      updatedBy: opts.updatedBy || 'namequiz-web',
      timezone: opts.timezone || 'Asia/Seoul',
      visibility: opts.visibility === 'public' ? 'public' : 'private',
      ...(opts.owner && (opts.owner.name || opts.owner.email)
        ? {
            owner: {
              ...(opts.owner.name ? { name: String(opts.owner.name).trim() } : {}),
              ...(opts.owner.email ? { email: String(opts.owner.email).trim() } : {}),
            },
          }
        : {}),
      ...(Array.isArray(opts.tags) && opts.tags.length ? { tags: [...new Set(opts.tags)] } : {}),
    },
    data: opts.data && typeof opts.data === 'object' ? opts.data : {},
  };
  if (opts.extensions && typeof opts.extensions === 'object') doc.extensions = opts.extensions;
  return doc;
}

export function validateEnvelope(doc, expectedKind) {
  const errors = [];
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    return { ok: false, errors: ['JSON 최상위는 객체여야 합니다.'] };
  }
  if (doc.spec !== SPEC) errors.push(`spec은 "${SPEC}"이어야 합니다.`);
  if (typeof doc.kind !== 'string' || !/^[a-z][a-z0-9-]{1,40}$/.test(doc.kind)) {
    errors.push('kind 형식이 올바르지 않습니다.');
  } else if (expectedKind && doc.kind !== expectedKind) {
    errors.push(`kind가 "${expectedKind}"여야 합니다.`);
  }
  if (typeof doc.id !== 'string' || !/^[A-Za-z0-9._-]{1,80}$/.test(doc.id)) {
    errors.push('id 형식이 올바르지 않습니다.');
  }
  if (!doc.meta || typeof doc.meta !== 'object') {
    errors.push('meta 객체가 필요합니다.');
  } else {
    if (typeof doc.meta.title !== 'string' || !doc.meta.title.trim()) errors.push('meta.title이 비어 있습니다.');
    if (!Number.isInteger(doc.meta.rev) || doc.meta.rev < 1) errors.push('meta.rev는 1 이상의 정수여야 합니다.');
    if (typeof doc.meta.updatedAt !== 'string' || !doc.meta.updatedAt) errors.push('meta.updatedAt이 필요합니다.');
    if (doc.meta.uuid !== undefined && !isValidUuid(doc.meta.uuid)) errors.push('meta.uuid가 올바른 UUID 형식이 아닙니다.');
    if (doc.meta.originUuid !== undefined && !isValidUuid(doc.meta.originUuid)) errors.push('meta.originUuid가 올바른 UUID 형식이 아닙니다.');
  }
  if (!doc.data || typeof doc.data !== 'object' || Array.isArray(doc.data)) {
    errors.push('data 객체가 필요합니다.');
  } else {
    if (doc.kind === 'quiz-deck' && (!Array.isArray(doc.data.items) || !doc.data.items.length)) {
      errors.push('quiz-deck 문서에는 1개 이상의 data.items 배열이 필요합니다.');
    }
    if (doc.kind === 'quiz-progress' && doc.meta && doc.meta.visibility === 'public') {
      errors.push('quiz-progress 문서는 항상 visibility: "private"여야 합니다.');
    }
  }
  if (hasEmbeddedBase64(doc.data)) {
    errors.push('JSON 내부에 Base64 바이너리를 직접 넣을 수 없습니다.');
  }
  return { ok: errors.length === 0, errors };
}

export function buildShareCopy(doc) {
  const check = validateEnvelope(doc);
  if (!check.ok) throw new Error(`유효하지 않은 BYOS 문서: ${check.errors.join(' ')}`);
  if (doc.kind === 'quiz-progress') throw new Error('개인 학습 기록(quiz-progress)은 공유할 수 없습니다.');
  const cleanMeta = { ...doc.meta };
  delete cleanMeta.shares;
  cleanMeta.visibility = 'public';
  return {
    $schema: doc.$schema || SCHEMA_BY_KIND[doc.kind] || `${SCHEMA_BASE}envelope.v1.schema.json`,
    spec: SPEC,
    kind: doc.kind,
    id: doc.id,
    meta: cleanMeta,
    data: JSON.parse(JSON.stringify(doc.data)),
    ...(doc.extensions ? { extensions: JSON.parse(JSON.stringify(doc.extensions)) } : {}),
  };
}

function toBase64Url(bytes) {
  let bin = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deflateBytes(raw) {
  if (typeof CompressionStream !== 'undefined') {
    const cs = new CompressionStream('deflate-raw');
    const w = cs.writable.getWriter();
    w.write(raw);
    w.close();
    const buf = await new Response(cs.readable).arrayBuffer();
    return new Uint8Array(buf);
  }
  return null;
}

async function inflateBytes(compressed) {
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate-raw');
    const w = ds.writable.getWriter();
    w.write(compressed);
    w.close();
    const buf = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(buf);
  }
  return null;
}

export async function encodeShareHash(doc) {
  const raw = new TextEncoder().encode(JSON.stringify(doc));
  const compressed = await deflateBytes(raw);
  if (compressed) return `d.${toBase64Url(compressed)}`;
  return `u.${toBase64Url(raw)}`;
}

export async function decodeShareHash(payload) {
  if (typeof payload !== 'string' || !payload) throw new Error('공유 데이터가 비어 있습니다.');
  let mode = 'd';
  let body = payload;
  if (payload.startsWith('d.') || payload.startsWith('u.')) {
    mode = payload[0];
    body = payload.slice(2);
  }
  const bytes = fromBase64Url(body);
  const raw = mode === 'd' ? await inflateBytes(bytes) : bytes;
  if (!raw) throw new Error('이 브라우저는 압축 해제를 지원하지 않습니다.');
  return JSON.parse(new TextDecoder().decode(raw));
}

export function isSafeShareUrl(urlStr) {
  if (typeof urlStr !== 'string' || !urlStr.trim()) return false;
  const trimmed = urlStr.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'https:') return true;
    if (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) return true;
    return false;
  } catch (_) {
    return false;
  }
}

export function parseShareRef(input) {
  if (!input || typeof input !== 'string') return null;
  const s = input.trim();
  const slash = s.match(/^(?:#?\/?s\/)(gd|od|url|z|q)\/(.+)$/);
  if (slash) return { type: slash[1], value: slash[1] === 'url' ? decodeURIComponent(slash[2]) : slash[2] };
  const colon = s.match(/^(gd|od|url|z|q):(.+)$/);
  if (colon) return { type: colon[1], value: colon[1] === 'url' ? decodeURIComponent(colon[2]) : colon[2] };
  return null;
}

export async function loadSharedJson(refOrString, opts = {}) {
  const ref = typeof refOrString === 'string' ? parseShareRef(refOrString) : refOrString;
  if (!ref || !ref.type || !ref.value) throw new Error('인식할 수 없는 BYOS 공유 링크입니다.');
  let doc = null;

  if (ref.type === 'z') {
    doc = await decodeShareHash(ref.value);
  } else if (ref.type === 'url') {
    if (!isSafeShareUrl(ref.value)) throw new Error('허용되지 않은 공유 URL입니다 (https만 허용).');
    const res = await fetch(ref.value, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`공유 JSON을 불러오지 못했습니다 (HTTP ${res.status}).`);
    doc = await res.json();
  } else if (ref.type === 'gd') {
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(ref.value)) throw new Error('올바르지 않은 Google Drive 파일 ID입니다.');
    const params = new URLSearchParams({ alt: 'media' });
    if (opts.gdriveApiKey) params.set('key', opts.gdriveApiKey);
    const headers = opts.accessToken ? { Authorization: `Bearer ${opts.accessToken}` } : {};
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(ref.value)}?${params}`, { headers });
    if (!res.ok) throw new Error(`Google Drive 공유 파일을 읽지 못했습니다 (HTTP ${res.status}).`);
    doc = await res.json();
  } else if (ref.type === 'od') {
    const headers = opts.accessToken ? { Authorization: `Bearer ${opts.accessToken}` } : {};
    const res = await fetch(`https://graph.microsoft.com/v1.0/shares/u!${encodeURIComponent(ref.value)}/driveItem/content`, { headers });
    if (!res.ok) throw new Error(`OneDrive 공유 파일을 읽지 못했습니다 (HTTP ${res.status}).`);
    doc = await res.json();
  } else if (ref.type === 'q') {
    if (!isValidUuid(ref.value)) throw new Error('올바르지 않은 문제집 UUID입니다.');
    if (typeof opts.resolveQuizDeckRef !== 'function') {
      throw new Error('서버 문제집 참조(q:)를 해석할 리졸버가 없습니다.');
    }
    const resolved = await opts.resolveQuizDeckRef(ref.value.trim().toLowerCase());
    if (!resolved) throw new Error('공유된 문제집을 찾을 수 없습니다 (HTTP 404).');
    if (resolved.doc && typeof resolved.doc === 'object') {
      doc = resolved.doc;
    } else if (resolved.shareRef) {
      return loadSharedJson(resolved.shareRef, opts);
    } else {
      throw new Error('문제집 참조에 유효한 본문이 없습니다.');
    }
  } else {
    throw new Error(`지원하지 않는 공유 형식입니다: ${ref.type}`);
  }

  const check = validateEnvelope(doc, opts.expectedKind);
  if (!check.ok) throw new Error(`BYOS 스키마 검증 실패: ${check.errors.join(' ')}`);
  return doc;
}

export async function checkLinkedUpdate(doc, opts = {}) {
  const imp = doc && doc.meta && doc.meta.importedFrom;
  if (!imp || !imp.ref) return { status: 'independent' };
  const localRev = Number(imp.rev || (doc.meta && doc.meta.rev) || 1);
  try {
    const remoteDoc = await loadSharedJson(imp.ref, { ...opts, expectedKind: doc.kind });
    const remoteRev = Number((remoteDoc.meta && remoteDoc.meta.rev) || 1);
    const status = remoteRev > localRev ? 'update-available' : 'linked';
    return { status, localRev, remoteRev, remoteDoc };
  } catch (err) {
    const msg = String(err && err.message ? err.message : err);
    if (/HTTP (403|404|410)/.test(msg)) return { status: 'broken', localRev, error: msg };
    return { status: 'offline', prevStatus: imp.status || 'linked', localRev, error: msg };
  }
}

export function exportJsonFile(doc, filename) {
  const text = JSON.stringify(doc, null, 2);
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || `${doc.id || 'deck'}.quiz.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function readJsonFile(file, expectedKind) {
  const text = await file.text();
  const doc = JSON.parse(text);
  const check = validateEnvelope(doc, expectedKind);
  if (!check.ok) throw new Error(check.errors.join(' '));
  return doc;
}

export function createLocalAdapter(dbName = 'sh-byos-v1') {
  const STORE = 'docs';
  let dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB를 사용할 수 없습니다.'));
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'path' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  return {
    provider: 'local',
    async list(kind) {
      const db = await openDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).getAll();
        req.onsuccess = () => {
          const rows = (req.result || [])
            .filter((r) => !kind || (r.doc && r.doc.kind === kind))
            .map((r) => ({
              kind: r.doc.kind,
              id: r.doc.id,
              uuid: r.doc.meta && r.doc.meta.uuid,
              title: r.doc.meta && r.doc.meta.title,
              path: r.path,
              rev: r.doc.meta && r.doc.meta.rev,
              updatedAt: r.doc.meta && r.doc.meta.updatedAt,
              visibility: (r.doc.meta && r.doc.meta.visibility) || 'private',
              doc: r.doc,
            }));
          resolve(rows);
        };
        req.onerror = () => reject(req.error);
      });
    },
    async load(path) {
      const db = await openDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).get(path);
        req.onsuccess = () => {
          if (!req.result) return reject(new Error(`문서를 찾을 수 없습니다: ${path}`));
          resolve({ doc: req.result.doc, etag: String(req.result.doc.meta.rev || 1) });
        };
        req.onerror = () => reject(req.error);
      });
    },
    async save(path, doc) {
      const check = validateEnvelope(doc);
      if (!check.ok) throw new Error(check.errors.join(' '));
      const db = await openDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        const req = tx.objectStore(STORE).put({ path, doc });
        req.onsuccess = () => resolve({ fileId: path, etag: String(doc.meta.rev) });
        req.onerror = () => reject(req.error);
      });
    },
    async remove(path) {
      const db = await openDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        const req = tx.objectStore(STORE).delete(path);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    },
  };
}
