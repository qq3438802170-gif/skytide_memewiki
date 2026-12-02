'use strict';

const API_BASE = 'https://cnmeme.wiki/api/v1/public/memes';
const USER_AGENT = 'CNMemeWikiPlugin/1.0';
const TIMEOUT_MS = 10000;

async function requestJson(url) {
  let response;
  try {
    response = await tide.request({
      url: url,
      headers: {
        'Accept': 'application/json',
        'User-Agent': USER_AGENT
      },
      timeoutMs: TIMEOUT_MS
    });
  } catch (error) {
    const detail = error && error.message ? String(error.message) : '未知网络错误';
    throw new Error('连接梗百科失败：' + detail);
  }

  const status = Number(response && response.status);
  if (status === 404) return null;
  if (status === 429) throw new Error('梗百科请求太频繁了，请过一会儿再试。');
  if (!(status >= 200 && status < 300)) {
    throw new Error('梗百科暂时不可用（HTTP ' + (status || '未知') + '）。');
  }

  try {
    return JSON.parse(String((response && response.body) || '{}'));
  } catch (error) {
    throw new Error('梗百科返回了无法解析的内容。');
  }
}

async function search(query, limit) {
  const data = await requestJson(API_BASE + '?q=' + encodeURIComponent(query) + '&limit=' + limit);
  return Array.isArray(data && data.items) ? data.items : [];
}

async function latest(limit) {
  const data = await requestJson(API_BASE + '?limit=' + limit + '&offset=0');
  return Array.isArray(data && data.items) ? data.items : [];
}

async function detail(slug) {
  const data = await requestJson(API_BASE + '/' + encodeURIComponent(slug));
  return data && data.item && typeof data.item === 'object' ? data.item : null;
}

module.exports = {search, latest, detail};
