'use strict';

const api = require('./lib/api');
const wiki = require('./lib/format');

const QUERY_CACHE_MS = 30 * 60 * 1000;
const SHORT_CACHE_MS = 5 * 60 * 1000;
const LATEST_CACHE_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 80;

const queryCache = new Map();
const detailCache = new Map();
const latestCache = new Map();

function readCache(cache, key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expires <= Date.now()) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function writeCache(cache, key, value, ttlMs) {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, {expires: Date.now() + ttlMs, value: value});
}

async function lookup(rawQuery) {
  const query = wiki.cleanQuery(rawQuery);
  if (!query) throw new Error('请提供要查询的梗名。');

  const cached = readCache(queryCache, query);
  if (cached) return cached;

  const items = await api.search(query, 5);
  const ranked = wiki.rank(items, query);

  if (!ranked.best) {
    const missing = wiki.notFound(query, ranked.candidates);
    writeCache(queryCache, query, missing, SHORT_CACHE_MS);
    return missing;
  }

  let detail = readCache(detailCache, ranked.best.slug);
  let detailError = '';
  if (!detail) {
    try {
      detail = await api.detail(ranked.best.slug);
      if (detail) writeCache(detailCache, ranked.best.slug, detail, QUERY_CACHE_MS);
    } catch (error) {
      detailError = error && error.message ? String(error.message) : '未知错误';
    }
  }

  const result = wiki.entryResult(ranked.best, detail, query, detailError);
  writeCache(queryCache, query, result, detailError ? SHORT_CACHE_MS : QUERY_CACHE_MS);
  return result;
}

async function latest(rawLimit) {
  const limit = rawLimit === undefined || rawLimit === null ? 8 : rawLimit;
  if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 10) {
    throw new Error('limit 必须是 1 到 10 的整数。');
  }

  const key = 'limit:' + limit;
  const cached = readCache(latestCache, key);
  if (cached) return cached;

  const items = await api.latest(limit);
  const result = wiki.latestResult(items, limit);
  writeCache(latestCache, key, result, LATEST_CACHE_MS);
  return result;
}

tide.registerTool('lookup_meme', async function (args) {
  return lookup(args && args.query);
});

tide.registerTool('latest_memes', async function (args) {
  return latest(args && args.limit);
});

tide.on('activate', async function () {
  try {
    await tide.log('梗百科已启用');
  } catch (error) {
    // 日志失败不影响查询功能。
  }
});

tide.on('deactivate', async function () {
  queryCache.clear();
  detailCache.clear();
  latestCache.clear();
  try {
    await tide.log('梗百科已停用');
  } catch (error) {
    // 停用阶段忽略日志错误。
  }
});
