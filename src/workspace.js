import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const ASSET_TYPES = new Set(['image', 'video', 'audio', 'prompt', 'character', 'scene', 'prop']);

function now() { return new Date().toISOString(); }

function safeId(raw) {
  const id = String(raw || '').trim();
  return /^[a-zA-Z0-9_-]{1,80}$/.test(id) ? id : null;
}

function safeName(raw, fallback = '未命名') {
  const name = String(raw || '').trim().replace(/[\r\n\t]/g, ' ').slice(0, 80);
  return name || fallback;
}

function projectFile(root, id) {
  const safe = safeId(id);
  if (!safe) throw new Error('项目 ID 不合法');
  return path.join(root, `${safe}.json`);
}

function newProject(id, name) {
  const ts = now();
  return { version: 1, id, name: safeName(name, '默认项目'), createdAt: ts, updatedAt: ts, assets: [] };
}

export function ensureDefaultProject(root) {
  fs.mkdirSync(root, { recursive: true });
  const file = projectFile(root, 'default');
  if (!fs.existsSync(file)) fs.writeFileSync(file, JSON.stringify(newProject('default', '默认项目'), null, 2), 'utf8');
  return readProject(root, 'default');
}

export function readProject(root, id) {
  const file = projectFile(root, id);
  if (!fs.existsSync(file)) return null;
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { ...raw, assets: Array.isArray(raw.assets) ? raw.assets : [] };
}

function writeProject(root, project) {
  fs.mkdirSync(root, { recursive: true });
  project.updatedAt = now();
  fs.writeFileSync(projectFile(root, project.id), JSON.stringify(project, null, 2), 'utf8');
  return project;
}

export function listProjects(root) {
  ensureDefaultProject(root);
  return fs.readdirSync(root)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      try {
        const p = JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
        const assets = Array.isArray(p.assets) ? p.assets : [];
        return {
          id: p.id,
          name: p.name,
          createdAt: p.createdAt,
          updatedAt: p.updatedAt,
          assetCount: assets.filter((a) => !a.archived).length,
          favoriteCount: assets.filter((a) => !a.archived && a.favorite).length,
          spend: Math.round(assets.reduce((sum, a) => sum + (Number(a.cost) || 0), 0) * 100) / 100,
        };
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export function createProject(root, name) {
  const id = `p_${Date.now().toString(36)}_${randomUUID().slice(0, 6)}`;
  return writeProject(root, newProject(id, name));
}

function normalizeAsset(input, existing = {}) {
  const type = ASSET_TYPES.has(input.type) ? input.type : existing.type;
  if (!type) throw new Error('资产类型不合法');
  const ts = now();
  const tags = Array.isArray(input.tags) ? input.tags : typeof input.tags === 'string' ? input.tags.split(/[,，]/) : existing.tags || [];
  return {
    ...existing,
    id: existing.id || `a_${Date.now().toString(36)}_${randomUUID().slice(0, 6)}`,
    type,
    name: safeName(input.name ?? existing.name, type),
    url: input.url ?? existing.url ?? null,
    text: input.text ?? existing.text ?? '',
    role: input.role ?? existing.role ?? null,
    provider: input.provider ?? existing.provider ?? null,
    model: input.model ?? existing.model ?? null,
    prompt: input.prompt ?? existing.prompt ?? '',
    params: input.params && typeof input.params === 'object' ? input.params : existing.params || {},
    source: input.source && typeof input.source === 'object' ? input.source : existing.source || {},
    cost: input.cost === null || input.cost === undefined ? existing.cost ?? null : Number(input.cost),
    upstreamIds: Array.isArray(input.upstreamIds) ? input.upstreamIds : existing.upstreamIds || [],
    downstreamIds: Array.isArray(input.downstreamIds) ? input.downstreamIds : existing.downstreamIds || [],
    tags: [...new Set(tags.map((x) => String(x).trim()).filter(Boolean))].slice(0, 20),
    favorite: input.favorite === undefined ? Boolean(existing.favorite) : Boolean(input.favorite),
    archived: input.archived === undefined ? Boolean(existing.archived) : Boolean(input.archived),
    createdAt: existing.createdAt || ts,
    updatedAt: ts,
    lastUsedAt: input.lastUsedAt || existing.lastUsedAt || null,
  };
}

export function upsertAsset(root, projectId, input) {
  const project = readProject(root, projectId) || (projectId === 'default' ? ensureDefaultProject(root) : null);
  if (!project) throw new Error('项目不存在');
  const index = input.id ? project.assets.findIndex((a) => a.id === input.id) : -1;
  const asset = normalizeAsset(input, index >= 0 ? project.assets[index] : {});
  if (index >= 0) project.assets[index] = asset;
  else project.assets.unshift(asset);
  writeProject(root, project);
  return asset;
}

export function listAssets(root, projectId, filters = {}) {
  const project = readProject(root, projectId) || (projectId === 'default' ? ensureDefaultProject(root) : null);
  if (!project) throw new Error('项目不存在');
  const q = String(filters.q || '').trim().toLowerCase();
  return project.assets
    .filter((a) => !a.archived)
    .filter((a) => !filters.type || filters.type === 'all' || a.type === filters.type)
    .filter((a) => !filters.favorite || a.favorite)
    .filter((a) => !q || [a.name, a.text, a.prompt, ...(a.tags || [])].join(' ').toLowerCase().includes(q))
    .sort((a, b) => String(b.lastUsedAt || b.updatedAt).localeCompare(String(a.lastUsedAt || a.updatedAt)));
}

function workflowFile(root, id) {
  const safe = safeId(id);
  if (!safe) throw new Error('工作流模板 ID 不合法');
  return path.join(root, `${safe}.json`);
}

export function saveWorkflowTemplate(root, input) {
  fs.mkdirSync(root, { recursive: true });
  const existingId = safeId(input.id);
  const id = existingId || `w_${Date.now().toString(36)}_${randomUUID().slice(0, 6)}`;
  const old = fs.existsSync(workflowFile(root, id)) ? JSON.parse(fs.readFileSync(workflowFile(root, id), 'utf8')) : {};
  const item = {
    version: 1,
    id,
    name: safeName(input.name, '未命名工作流'),
    projectId: safeId(input.projectId) || 'default',
    description: String(input.description || '').slice(0, 300),
    doc: input.doc,
    createdAt: old.createdAt || now(),
    updatedAt: now(),
  };
  if (!item.doc || !Array.isArray(item.doc.nodes)) throw new Error('工作流模板必须包含 nodes');
  fs.writeFileSync(workflowFile(root, id), JSON.stringify(item, null, 2), 'utf8');
  return item;
}

export function listWorkflowTemplates(root, projectId) {
  fs.mkdirSync(root, { recursive: true });
  return fs.readdirSync(root).filter((f) => f.endsWith('.json')).map((f) => {
    try { return JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')); } catch { return null; }
  }).filter((x) => x && (!projectId || x.projectId === projectId))
    .map(({ doc, ...meta }) => ({ ...meta, nodeCount: doc.nodes.length, edgeCount: (doc.edges || []).length }))
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export function readWorkflowTemplate(root, id) {
  if (!safeId(id)) return null;
  const file = workflowFile(root, id);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
}

/* ---------------- 永久本地成片归档（防云端 24h 链接过期） ---------------- */

const VIDEO_INDEX_FILE = '.ark-videos.json';
const VIDEO_EXTS = new Set(['.mp4', '.mov']);
const TASK_ID_RE = /(cgt-\d{14}-[a-zA-Z0-9]+)/i;

export function normalizeRelPath(p) {
  return String(p || '').replace(/\\/g, '/').replace(/^\/+/, '');
}

export function toApiFileUrl(relPath) {
  const clean = normalizeRelPath(relPath);
  if (!clean) return null;
  return '/api/file/' + clean.split('/').map((seg) => encodeURIComponent(seg)).join('/');
}

export function fromApiFileUrl(url) {
  const m = /^\/api\/file\/(.+)$/.exec(String(url || '').trim());
  if (!m) return null;
  try {
    return normalizeRelPath(decodeURIComponent(m[1]));
  } catch {
    return normalizeRelPath(m[1]);
  }
}

export function isCloudUrlExpired(task, nowMs = Date.now()) {
  const rawUrl = task?.content?.video_url || '';
  if (!rawUrl) return true;
  try {
    const u = new URL(rawUrl);
    const tosDate = u.searchParams.get('X-Tos-Date');
    const tosExp = Number(u.searchParams.get('X-Tos-Expires') || 0);
    if (tosDate && tosExp > 0) {
      const m = tosDate.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
      if (m) {
        const signedMs = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
        return nowMs >= signedMs + tosExp * 1000;
      }
    }
  } catch {}
  if (task?.created_at) {
    return nowMs - Number(task.created_at) * 1000 > 24 * 3600 * 1000;
  }
  return false;
}

export function inferResolutionLabel(width, height) {
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  if (!w || !h) return null;
  const shortSide = Math.min(w, h);
  if (shortSide >= 2000) return '4k';
  if (shortSide >= 1000) return '1080p';
  if (shortSide >= 680) return '720p';
  if (shortSide >= 420) return '480p';
  return `${w}×${h}`;
}

export function inferRatioLabel(width, height) {
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  if (!w || !h) return null;
  const r = w / h;
  const presets = [
    ['16:9', 16 / 9],
    ['9:16', 9 / 16],
    ['4:3', 4 / 3],
    ['3:4', 3 / 4],
    ['1:1', 1],
    ['21:9', 21 / 9],
    ['3:2', 3 / 2],
    ['2:3', 2 / 3],
  ];
  for (const [label, target] of presets) {
    if (Math.abs(r - target) / target <= 0.045) return label;
  }
  return `${w}:${h}`;
}

function extractTaskIdFromName(name) {
  const m = TASK_ID_RE.exec(String(name || ''));
  return m ? m[1] : null;
}

function isRecoveryName(name) {
  return /^恢复任务-cgt-/i.test(String(name || ''));
}

function videoIndexPath(outputDir) {
  return path.join(outputDir, VIDEO_INDEX_FILE);
}

export function readVideoArchive(outputDir) {
  const file = videoIndexPath(outputDir);
  if (!fs.existsSync(file)) return { version: 1, updatedAt: null, items: [] };
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return {
      version: 1,
      updatedAt: raw.updatedAt || null,
      items: Array.isArray(raw.items) ? raw.items : [],
    };
  } catch {
    return { version: 1, updatedAt: null, items: [] };
  }
}

export function writeVideoArchive(outputDir, archive) {
  fs.mkdirSync(outputDir, { recursive: true });
  const file = videoIndexPath(outputDir);
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  const payload = {
    version: 1,
    updatedAt: now(),
    items: Array.isArray(archive?.items) ? archive.items : [],
  };
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmp, file);
  return payload;
}

function walkVideoFiles(outputDir) {
  if (!outputDir || !fs.existsSync(outputDir)) return [];
  const found = [];
  const visit = (dir, relBase) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const ent of entries) {
      if (ent.name.startsWith('.')) continue;
      const full = path.join(dir, ent.name);
      const rel = relBase ? `${relBase}/${ent.name}` : ent.name;
      if (ent.isDirectory()) {
        visit(full, rel);
      } else if (ent.isFile()) {
        if (ent.name.endsWith('.part')) continue;
        const ext = path.extname(ent.name).toLowerCase();
        if (!VIDEO_EXTS.has(ext)) continue;
        try {
          const st = fs.statSync(full);
          if (st.size <= 0) continue;
          found.push({
            relPath: normalizeRelPath(rel),
            absPath: full,
            name: ent.name,
            folder: relBase || '',
            bytes: st.size,
            mtimeMs: Math.round(st.mtimeMs),
          });
        } catch {}
      }
    }
  };
  visit(outputDir, '');
  return found;
}

function collectProjectVideoMeta(projectDir) {
  const byRel = new Map();
  const byBase = new Map();
  const byTaskId = new Map();
  if (!projectDir || !fs.existsSync(projectDir)) return { byRel, byBase, byTaskId };
  let files;
  try { files = fs.readdirSync(projectDir).filter((f) => f.endsWith('.json')); } catch { return { byRel, byBase, byTaskId }; }
  for (const f of files) {
    let p;
    try { p = JSON.parse(fs.readFileSync(path.join(projectDir, f), 'utf8')); } catch { continue; }
    for (const a of Array.isArray(p.assets) ? p.assets : []) {
      if (a.type !== 'video' || a.archived) continue;
      const rel = fromApiFileUrl(a.url);
      const meta = {
        projectId: p.id || 'default',
        assetId: a.id || null,
        taskId: a.source?.taskId || null,
        model: a.model || null,
        prompt: a.prompt || '',
        resolution: a.params?.resolution || null,
        ratio: a.params?.ratio || null,
        duration: a.params?.duration ?? null,
        draft: Boolean(a.params?.draft),
        cost: a.cost ?? null,
        createdAt: a.createdAt || null,
      };
      if (rel) byRel.set(rel, meta);
      const base = rel ? path.posix.basename(rel) : a.name;
      if (base && !byBase.has(base)) byBase.set(base, meta);
      if (meta.taskId && !byTaskId.has(meta.taskId)) byTaskId.set(meta.taskId, meta);
    }
  }
  return { byRel, byBase, byTaskId };
}

function mergeVideoEntry(diskFile, existing, projectMeta) {
  const taskId = existing?.taskId || projectMeta?.taskId || extractTaskIdFromName(diskFile.name) || null;
  const createdAt =
    existing?.createdAt ||
    projectMeta?.createdAt ||
    new Date(diskFile.mtimeMs).toISOString();
  return {
    id: existing?.id || taskId || `local_${diskFile.relPath}`,
    taskId,
    relPath: diskFile.relPath,
    name: diskFile.name,
    folder: diskFile.folder,
    url: toApiFileUrl(diskFile.relPath),
    bytes: diskFile.bytes,
    mtimeMs: diskFile.mtimeMs,
    createdAt,
    model: existing?.model || projectMeta?.model || null,
    resolution: existing?.resolution || projectMeta?.resolution || null,
    ratio: existing?.ratio || projectMeta?.ratio || null,
    duration: existing?.duration ?? projectMeta?.duration ?? null,
    width: existing?.width ?? null,
    height: existing?.height ?? null,
    fps: existing?.fps ?? null,
    draft: Boolean(existing?.draft ?? projectMeta?.draft ?? false),
    prompt: existing?.prompt || projectMeta?.prompt || '',
    tokens: existing?.tokens ?? null,
    cost: existing?.cost ?? projectMeta?.cost ?? null,
    projectId: existing?.projectId || projectMeta?.projectId || 'default',
    lastFrameRelPath: existing?.lastFrameRelPath || null,
    source: existing?.source || (projectMeta ? 'project' : 'local-scan'),
    probedMtimeMs: existing?.probedMtimeMs ?? null,
  };
}

/**
 * 写入或更新一条永久本地视频记录（落盘即写，绝不依赖前端页面保持打开）。
 */
export function recordLocalVideo(outputDir, input) {
  const relPath = normalizeRelPath(input.relPath || input.file);
  if (!relPath) throw new Error('recordLocalVideo 缺少 relPath');
  const absPath = path.join(outputDir, relPath);
  const st = fs.existsSync(absPath) ? fs.statSync(absPath) : null;
  const archive = readVideoArchive(outputDir);
  const taskId = input.taskId || extractTaskIdFromName(path.posix.basename(relPath)) || null;
  const idx = archive.items.findIndex((x) =>
    normalizeRelPath(x.relPath) === relPath ||
    (taskId && x.taskId === taskId && !isRecoveryName(x.name))
  );
  const prev = idx >= 0 ? archive.items[idx] : {};
  const folder = path.posix.dirname(relPath);
  const item = {
    ...prev,
    id: prev.id || taskId || `local_${relPath}`,
    taskId: taskId || prev.taskId || null,
    klingVideoId: input.klingVideoId || prev.klingVideoId || null,
    relPath,
    name: path.posix.basename(relPath),
    folder: folder === '.' ? '' : folder,
    url: toApiFileUrl(relPath),
    bytes: st ? st.size : (input.bytes ?? prev.bytes ?? 0),
    mtimeMs: st ? Math.round(st.mtimeMs) : (input.mtimeMs ?? prev.mtimeMs ?? Date.now()),
    createdAt: input.createdAt || prev.createdAt || (st ? new Date(st.mtimeMs).toISOString() : now()),
    model: input.model || prev.model || null,
    resolution: input.resolution || prev.resolution || null,
    ratio: input.ratio || prev.ratio || null,
    duration: input.duration ?? prev.duration ?? null,
    width: input.width ?? prev.width ?? null,
    height: input.height ?? prev.height ?? null,
    fps: input.fps ?? prev.fps ?? null,
    draft: input.draft === undefined ? Boolean(prev.draft) : Boolean(input.draft),
    prompt: input.prompt || prev.prompt || '',
    tokens: input.tokens ?? prev.tokens ?? null,
    cost: input.cost ?? prev.cost ?? null,
    projectId: input.projectId || prev.projectId || 'default',
    lastFrameRelPath: input.lastFrameRelPath ? normalizeRelPath(input.lastFrameRelPath) : (prev.lastFrameRelPath || null),
    source: input.source || prev.source || 'web',
    probedMtimeMs: input.probedMtimeMs ?? prev.probedMtimeMs ?? null,
  };
  if (idx >= 0) archive.items[idx] = item;
  else archive.items.unshift(item);
  writeVideoArchive(outputDir, archive);
  return { ...item, absPath };
}

/**
 * 扫描 outputDir 全部视频文件并融合索引与项目资产，返回「永不消失」的本地永久成片列表。
 * 自动自愈手动移入子文件夹的文件路径，并折叠同一 taskId 下的重复「恢复任务-」副本。
 */
export function scanLocalVideos(outputDir, projectDir) {
  const diskFiles = walkVideoFiles(outputDir);
  const archive = readVideoArchive(outputDir);
  const projectMeta = collectProjectVideoMeta(projectDir);

  const prevByRel = new Map();
  const prevByBase = new Map();
  const prevByTask = new Map();
  for (const it of archive.items) {
    const rel = normalizeRelPath(it.relPath);
    if (rel) prevByRel.set(rel, it);
    if (it.name && !prevByBase.has(it.name)) prevByBase.set(it.name, it);
    if (it.taskId && !prevByTask.has(it.taskId)) prevByTask.set(it.taskId, it);
  }

  const allMerged = diskFiles.map((df) => {
    const nameTid = extractTaskIdFromName(df.name);
    const existing =
      prevByRel.get(df.relPath) ||
      (prevByBase.get(df.name) && !fs.existsSync(path.join(outputDir, prevByBase.get(df.name).relPath)) ? prevByBase.get(df.name) : null) ||
      (nameTid && !isRecoveryName(df.name) ? prevByTask.get(nameTid) : null) ||
      null;
    const pMeta =
      projectMeta.byRel.get(df.relPath) ||
      projectMeta.byBase.get(df.name) ||
      (existing?.taskId ? projectMeta.byTaskId.get(existing.taskId) : null) ||
      (nameTid ? projectMeta.byTaskId.get(nameTid) : null) ||
      null;
    return mergeVideoEntry(df, existing, pMeta);
  });

  // 同一 taskId 若同时存在正式文件与「恢复任务-xxx」副本，视图层优先保留正式文件，避免重复卡片
  const primaryByTask = new Map();
  for (const item of allMerged) {
    if (!item.taskId) continue;
    const cur = primaryByTask.get(item.taskId);
    if (!cur) {
      primaryByTask.set(item.taskId, item);
      continue;
    }
    const curIsRec = isRecoveryName(cur.name);
    const itemIsRec = isRecoveryName(item.name);
    if (curIsRec && !itemIsRec) {
      primaryByTask.set(item.taskId, item);
    } else if (curIsRec === itemIsRec && item.name.length > cur.name.length) {
      primaryByTask.set(item.taskId, item);
    }
  }

  const visible = allMerged.filter((item) => {
    if (!item.taskId) return true;
    const winner = primaryByTask.get(item.taskId);
    if (!winner || winner.relPath === item.relPath) return true;
    // 仅折叠冗余的恢复副本或字节数完全相同的重复落盘副本
    return !(isRecoveryName(item.name) || item.bytes === winner.bytes);
  });

  visible.sort((a, b) => {
    const ta = Date.parse(a.createdAt || '') || a.mtimeMs || 0;
    const tb = Date.parse(b.createdAt || '') || b.mtimeMs || 0;
    if (tb !== ta) return tb - ta;
    return String(b.relPath).localeCompare(String(a.relPath));
  });

  // 若索引条目有增删或路径自愈，写回 .ark-videos.json
  const prevSig = JSON.stringify(archive.items.map((x) => [x.relPath, x.taskId, x.resolution, x.ratio, x.duration, x.probedMtimeMs]));
  const nextSig = JSON.stringify(allMerged.map((x) => [x.relPath, x.taskId, x.resolution, x.ratio, x.duration, x.probedMtimeMs]));
  if (prevSig !== nextSig && (allMerged.length > 0 || fs.existsSync(videoIndexPath(outputDir)))) {
    try { writeVideoArchive(outputDir, { items: allMerged }); } catch {}
  }

  return visible.map((item) => ({
    ...item,
    absPath: path.join(outputDir, item.relPath),
  }));
}

/** 按 taskId 查找已落盘且文件完好的本地永久视频。 */
export function findLocalVideoByTaskId(outputDir, projectDir, taskId) {
  const tid = String(taskId || '').trim();
  if (!tid) return null;
  const list = scanLocalVideos(outputDir, projectDir);
  return list.find((x) => x.taskId === tid) || null;
}

/** 幂等写入项目视频资产（按 taskId 或 url 去重，避免前后端双写重复）。 */
export function upsertVideoAssetByTaskId(projectDir, projectId, input) {
  const pid = safeId(projectId) || 'default';
  const project = readProject(projectDir, pid) || ensureDefaultProject(projectDir);
  const tid = input.source?.taskId || null;
  const rel = fromApiFileUrl(input.url);
  const existing = project.assets.find((a) =>
    a.type === 'video' && !a.archived && (
      (tid && a.source?.taskId === tid) ||
      (input.url && a.url === input.url) ||
      (rel && fromApiFileUrl(a.url) === rel)
    )
  );
  return upsertAsset(projectDir, pid, {
    ...input,
    id: existing?.id || input.id,
    type: 'video',
    prompt: input.prompt || existing?.prompt || '',
    params: { ...(existing?.params || {}), ...(input.params || {}) },
    source: { ...(existing?.source || {}), ...(input.source || {}) },
  });
}

