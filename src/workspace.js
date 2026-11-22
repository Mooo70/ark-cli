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

