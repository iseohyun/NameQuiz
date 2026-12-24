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
  const slash = s.match(/^(?:#?\/?s\/)(gd|od|gh|url|z|q)\/(.+)$/);
  if (slash) return { type: slash[1], value: slash[1] === 'url' ? decodeURIComponent(slash[2]) : slash[2] };
  const colon = s.match(/^(gd|od|gh|url|z|q):(.+)$/);
  if (colon) return { type: colon[1], value: colon[1] === 'url' ? decodeURIComponent(colon[2]) : colon[2] };
  return null;
}

function pickGistJsonFile(filesObj) {
  if (!filesObj || typeof filesObj !== 'object') return null;
  const entries = Object.values(filesObj).filter(Boolean);
  return entries.find((f) => typeof f.filename === 'string' && /\.json$/i.test(f.filename)) || entries[0] || null;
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
    const baseUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(ref.value)}`;
    const cacheKey = `sh_byos_gd_cache_v1:${ref.value}`;
    let res = null;
    let lastErr = null;
    // 1) 로그인 본인/지정 계정: Bearer 토큰만으로 직접 조회 (?key= 동시 전송 금지)
    if (opts.accessToken) {
      try {
        res = await fetch(`${baseUrl}?alt=media`, {
          headers: { Authorization: `Bearer ${opts.accessToken}` },
        });
      } catch (err) {
        lastErr = err;
      }
    }
    // 2) 비로그인 공개 조회(또는 Bearer 401/403/404): 무상태 CDN 중계 프록시 우선
    const proxyUrl = opts.gdriveProxyUrl === undefined ? 'https://sh-byos-proxy.iseohyun.workers.dev' : opts.gdriveProxyUrl;
    if ((!res || (!res.ok && (res.status === 401 || res.status === 403 || res.status === 404))) && proxyUrl) {
      try {
        const proxyBase = String(proxyUrl).replace(/\/+$/, '');
        const proxyRes = await fetch(`${proxyBase}/gd/${encodeURIComponent(ref.value)}`, { cache: 'no-cache' });
        if (proxyRes.ok || !res) res = proxyRes;
      } catch (err) {
        lastErr = err;
      }
    }
    // 3) 프록시 미설정 또는 실패 시 공개 API Key 직접 조회 폴백
    if ((!res || (!res.ok && (res.status === 401 || res.status === 403 || res.status === 404 || res.status >= 500))) && opts.gdriveApiKey) {
      try {
        const params = new URLSearchParams({ alt: 'media', key: opts.gdriveApiKey });
        const pubRes = await fetch(`${baseUrl}?${params}`);
        if (pubRes.ok || !res) res = pubRes;
      } catch (err) {
        lastErr = err;
      }
    }
    if (res && res.ok) {
      doc = await res.json();
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(cacheKey, JSON.stringify(doc));
      } catch (_) {}
    } else {
      let cached = null;
      try {
        if (typeof localStorage !== 'undefined') {
          const raw = localStorage.getItem(cacheKey);
          if (raw) cached = JSON.parse(raw);
        }
      } catch (_) {}
      if (cached && (!res || res.status !== 404)) {
        doc = cached;
      } else if (res) {
        throw new Error(`Google Drive 공유 파일을 읽지 못했습니다 (HTTP ${res.status}).`);
      } else {
        throw lastErr || new Error('Google Drive 공유 파일을 읽지 못했습니다.');
      }
    }
  } else if (ref.type === 'od') {
    const headers = opts.accessToken ? { Authorization: `Bearer ${opts.accessToken}` } : {};
    const res = await fetch(`https://graph.microsoft.com/v1.0/shares/u!${encodeURIComponent(ref.value)}/driveItem/content`, { headers });
    if (!res.ok) throw new Error(`OneDrive 공유 파일을 읽지 못했습니다 (HTTP ${res.status}).`);
    doc = await res.json();
  } else if (ref.type === 'gh') {
    if (!/^[0-9a-fA-F]{20,40}$/.test(ref.value)) throw new Error('올바르지 않은 GitHub Gist ID입니다.');
    const headers = { Accept: 'application/vnd.github+json' };
    if (opts.accessToken) headers.Authorization = `Bearer ${opts.accessToken}`;
    const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(ref.value)}`, { headers, cache: 'no-cache' });
    if (!res.ok) throw new Error(`GitHub Gist 공유 파일을 읽지 못했습니다 (HTTP ${res.status}).`);
    const gist = await res.json();
    const file = pickGistJsonFile(gist && gist.files);
    if (!file) throw new Error('GitHub Gist에 JSON 파일이 없습니다.');
    if (file.truncated && file.raw_url) {
      const rawRes = await fetch(file.raw_url, { cache: 'no-cache' });
      if (!rawRes.ok) throw new Error(`GitHub Gist 원본을 읽지 못했습니다 (HTTP ${rawRes.status}).`);
      doc = await rawRes.json();
    } else {
      doc = JSON.parse(file.content || '{}');
    }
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
    async save(path, doc, opts) {
      const check = validateEnvelope(doc);
      if (!check.ok) throw new Error(check.errors.join(' '));
      const db = await openDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        const store = tx.objectStore(STORE);
        const putNow = () => {
          const req = store.put({ path, doc });
          req.onsuccess = () => resolve({ fileId: path, etag: String(doc.meta.rev) });
          req.onerror = () => reject(req.error);
        };
        if (opts && opts.expectedEtag) {
          const getReq = store.get(path);
          getReq.onsuccess = () => {
            const cur = getReq.result;
            const curTag = cur && cur.doc && cur.doc.meta ? String(cur.doc.meta.rev) : null;
            if (curTag && curTag !== String(opts.expectedEtag)) {
              return reject(new Error('충돌 감지: 다른 곳에서 파일이 수정되었습니다.'));
            }
            putNow();
          };
          getReq.onerror = () => reject(getReq.error);
        } else {
          putNow();
        }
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

export function createGoogleDriveAdapter(opts = {}) {
  if (typeof window !== 'undefined' && window.ShByos && typeof window.ShByos.createGoogleDriveAdapter === 'function') {
    return window.ShByos.createGoogleDriveAdapter(opts);
  }
  const getToken = typeof opts.getAccessToken === 'function' ? opts.getAccessToken : () => opts.accessToken || '';
  const rootFolder = opts.rootFolder || 'iseohyun-data';
  const auth = (extra) => {
    const t = getToken();
    if (!t) { const e = new Error('Google Drive 액세스 토큰이 필요합니다.'); e.status = 401; throw e; }
    return { Authorization: `Bearer ${t}`, ...(extra || {}) };
  };
  const escQ = s => String(s || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const folderCache = new Map();
  async function ensureFolder(name, parentId) {
    const key = `${parentId || 'root'}/${name}`;
    if (folderCache.has(key)) return folderCache.get(key);
    const q = encodeURIComponent(`name='${escQ(name)}' and mimeType='application/vnd.google-apps.folder'${parentId ? ` and '${escQ(parentId)}' in parents` : ''} and trashed=false`);
    const r = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&pageSize=1`, { headers: auth(), cache: 'no-cache' });
    if (!r.ok) { const e = new Error(`Drive 폴더 조회 실패 (${r.status})`); e.status = r.status; throw e; }
    const d = await r.json();
    if (d.files && d.files[0]) { folderCache.set(key, d.files[0].id); return d.files[0].id; }
    const cr = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
      method: 'POST', headers: auth({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', ...(parentId ? { parents: [parentId] } : {}) }),
    });
    if (!cr.ok) { const e = new Error(`Drive 폴더 생성 실패 (${cr.status})`); e.status = cr.status; throw e; }
    const cd = await cr.json();
    folderCache.set(key, cd.id);
    return cd.id;
  }
  async function findFile(relPath, createDirs) {
    const segs = String(relPath || '').replace(/^\/+/, '').replace(/^iseohyun-data\//, '').split('/').filter(Boolean);
    const name = segs.pop();
    let pid = await ensureFolder(rootFolder, null);
    for (const dir of segs) pid = await ensureFolder(dir, pid);
    const q = encodeURIComponent(`name='${escQ(name)}' and '${escQ(pid)}' in parents and trashed=false`);
    const r = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime,version)&pageSize=1`, { headers: auth(), cache: 'no-cache' });
    if (!r.ok) { const e = new Error(`Drive 파일 조회 실패 (${r.status})`); e.status = r.status; throw e; }
    const d = await r.json();
    return { parentId: pid, name, file: (d.files && d.files[0]) || null };
  }
  return {
    provider: 'google-drive',
    async load(relPath) {
      const { file } = await findFile(relPath, false);
      if (!file) { const e = new Error(`문서를 찾을 수 없습니다: ${relPath}`); e.status = 404; throw e; }
      const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`, { headers: auth(), cache: 'no-cache' });
      if (!r.ok) { const e = new Error(`Drive 파일 읽기 실패 (${r.status})`); e.status = r.status; throw e; }
      const doc = await r.json();
      return { doc, fileId: file.id, etag: file.modifiedTime || String(file.version || 1) };
    },
    async save(relPath, doc, saveOpts) {
      const check = validateEnvelope(doc);
      if (!check.ok) throw new Error(check.errors.join(' '));
      const { parentId, name, file } = await findFile(relPath, true);
      if (file && saveOpts && saveOpts.expectedEtag && file.modifiedTime && file.modifiedTime !== String(saveOpts.expectedEtag)) {
        const e = new Error('충돌 감지: 다른 기기에서 Drive 파일이 수정되었습니다.'); e.status = 409; throw e;
      }
      const body = JSON.stringify(doc, null, 2);
      let res;
      if (file) {
        res = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(file.id)}?uploadType=media&fields=id,modifiedTime,version`, {
          method: 'PATCH', headers: auth({ 'Content-Type': 'application/json; charset=UTF-8' }), body,
        });
      } else {
        const b = 'sh_byos_' + Math.random().toString(36).slice(2);
        const mp = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [parentId], mimeType: 'application/json' })}\r\n--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${body}\r\n--${b}--`;
        res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime,version', {
          method: 'POST', headers: auth({ 'Content-Type': `multipart/related; boundary=${b}` }), body: mp,
        });
      }
      if (!res.ok) { const e = new Error(`Drive 파일 저장 실패 (${res.status})`); e.status = res.status; throw e; }
      const saved = await res.json();
      return { fileId: saved.id, etag: saved.modifiedTime || String(saved.version || 1), shareRef: `gd:${saved.id}`, shareHash: `#s/gd/${saved.id}` };
    },
    async remove(relPath) {
      const { file } = await findFile(relPath, false);
      if (!file) return;
      await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}`, { method: 'DELETE', headers: auth() });
    },
  };
}

export function createOneDriveAdapter(opts = {}) {
  if (typeof window !== 'undefined' && window.ShByos && typeof window.ShByos.createOneDriveAdapter === 'function') {
    return window.ShByos.createOneDriveAdapter(opts);
  }
  const getToken = typeof opts.getAccessToken === 'function' ? opts.getAccessToken : () => opts.accessToken || '';
  const rootFolder = opts.rootFolder || 'iseohyun-data';
  const GRAPH = 'https://graph.microsoft.com/v1.0/me/drive/special/approot';
  const auth = (extra) => {
    const t = getToken();
    if (!t) { const e = new Error('OneDrive 액세스 토큰이 필요합니다.'); e.status = 401; throw e; }
    return { Authorization: `Bearer ${t}`, ...(extra || {}) };
  };
  const norm = rel => `${rootFolder}/${String(rel || '').replace(/^\/+/, '').replace(/^iseohyun-data\//, '')}`.split('/').filter(Boolean).map(encodeURIComponent).join('/');
  return {
    provider: 'onedrive',
    async load(relPath) {
      const p = norm(relPath);
      const mr = await fetch(`${GRAPH}:/${p}`, { headers: auth(), cache: 'no-cache' });
      if (!mr.ok) { const e = new Error(`OneDrive 문서를 찾을 수 없습니다 (${mr.status})`); e.status = mr.status; throw e; }
      const meta = await mr.json();
      const r = await fetch(`${GRAPH}:/${p}:/content`, { headers: auth(), cache: 'no-cache' });
      if (!r.ok) { const e = new Error(`OneDrive 파일 읽기 실패 (${r.status})`); e.status = r.status; throw e; }
      const doc = await r.json();
      return { doc, fileId: meta.id, etag: meta.eTag || meta.lastModifiedDateTime || '1' };
    },
    async save(relPath, doc, saveOpts) {
      const check = validateEnvelope(doc);
      if (!check.ok) throw new Error(check.errors.join(' '));
      const headers = auth({ 'Content-Type': 'application/json; charset=UTF-8' });
      if (saveOpts && saveOpts.expectedEtag) headers['If-Match'] = String(saveOpts.expectedEtag);
      const r = await fetch(`${GRAPH}:/${norm(relPath)}:/content`, { method: 'PUT', headers, body: JSON.stringify(doc, null, 2) });
      if (r.status === 412) { const e = new Error('충돌 감지: 다른 기기에서 OneDrive 파일이 수정되었습니다.'); e.status = 409; throw e; }
      if (!r.ok) { const e = new Error(`OneDrive 저장 실패 (${r.status})`); e.status = r.status; throw e; }
      const saved = await r.json();
      return { fileId: saved.id, etag: saved.eTag || saved.lastModifiedDateTime || '1', shareRef: `od:${saved.id}`, shareHash: `#s/od/${saved.id}` };
    },
    async remove(relPath) {
      await fetch(`${GRAPH}:/${norm(relPath)}`, { method: 'DELETE', headers: auth() });
    },
  };
}

export function createGitHubGistAdapter(opts = {}) {
  if (typeof window !== 'undefined' && window.ShByos && typeof window.ShByos.createGitHubGistAdapter === 'function') {
    return window.ShByos.createGitHubGistAdapter(opts);
  }
  const getToken = typeof opts.getAccessToken === 'function' ? opts.getAccessToken : () => opts.accessToken || '';
  const headers = () => {
    const t = getToken();
    if (!t) { const e = new Error('GitHub 액세스 토큰이 필요합니다.'); e.status = 401; throw e; }
    return { Accept: 'application/vnd.github+json', Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' };
  };
  return {
    provider: 'github',
    async load(gistId) {
      const r = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, { headers: headers(), cache: 'no-cache' });
      if (!r.ok) { const e = new Error(`GitHub Gist 읽기 실패 (${r.status})`); e.status = r.status; throw e; }
      const g = await r.json();
      const file = pickGistJsonFile(g && g.files);
      if (!file) throw new Error('Gist에 JSON 파일이 없습니다.');
      const doc = file.truncated && file.raw_url ? await (await fetch(file.raw_url, { cache: 'no-cache' })).json() : JSON.parse(file.content || '{}');
      return { doc, fileId: g.id, etag: g.updated_at || '1' };
    },
    async save(gistIdOrName, doc, saveOpts) {
      const check = validateEnvelope(doc);
      if (!check.ok) throw new Error(check.errors.join(' '));
      const isId = /^[0-9a-fA-F]{20,40}$/.test(String(gistIdOrName || ''));
      const filename = (saveOpts && saveOpts.filename) || `${doc.id || 'deck'}.${doc.kind || 'quiz-deck'}.json`;
      const r = await fetch(isId ? `https://api.github.com/gists/${encodeURIComponent(gistIdOrName)}` : 'https://api.github.com/gists', {
        method: isId ? 'PATCH' : 'POST', headers: headers(),
        body: JSON.stringify({ description: `[SH-BYOS:${doc.kind}] ${(doc.meta && doc.meta.title) || doc.id}`, ...(isId ? {} : { public: Boolean(saveOpts && saveOpts.public) }), files: { [filename]: { content: JSON.stringify(doc, null, 2) } } }),
      });
      if (!r.ok) { const e = new Error(`GitHub Gist 저장 실패 (${r.status})`); e.status = r.status; throw e; }
      const saved = await r.json();
      return { fileId: saved.id, etag: saved.updated_at || '1', shareRef: `gh:${saved.id}`, shareHash: `#s/gh/${saved.id}` };
    },
    async remove(gistId) {
      await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, { method: 'DELETE', headers: headers() });
    },
  };
}
