'use strict';

const SITE = 'https://cnmeme.wiki/';
const ENTRY_BASE = 'https://cnmeme.wiki/entry/';

const NAMED_ENTITIES = {
  nbsp: ' ',
  quot: '"',
  amp: '&',
  apos: "'",
  lt: '<',
  gt: '>',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’'
};

function toList(value) {
  if (Array.isArray(value)) {
    return value.filter(item => typeof item === 'string' && item.trim());
  }
  if (typeof value === 'string' && value.trim()) return [value];
  return [];
}

function normalize(value) {
  return String(value || '').replace(/[\s\u3000]+/g, '').toLowerCase();
}

function stripQuotes(value) {
  return String(value || '').replace(/^[\s"'“”‘’「」『』《》]+|[\s"'“”‘’「」『』《》]+$/g, '');
}

function cleanQuery(value) {
  const original = String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  let text = stripQuotes(original);

  for (let index = 0; index < 3; index += 1) {
    const next = text.replace(/^(?:请问|请帮我|帮我|麻烦你?|我想知道|想知道|查一下|查查|搜一下|搜索一下|查询|说说)[\s:：]*/u, '');
    if (next === text) break;
    text = next;
  }

  text = text.replace(/[?？!！。.,，、;；~～]+$/u, '').trim();
  text = text.replace(/(?:这个|那个)(?:梗|词条)$/u, '').trim();
  text = text.replace(/的(?:梗|词条)$/u, '').trim();
  text = text.replace(/(?:这个|那个)?(?:网络)?(?:梗|词|词条)?(?:到底)?(?:是|有)?(?:什么|啥)(?:意思|梗|词|含义)?$/u, '').trim();
  text = text.replace(/(?:的)?(?:出自|来自|来源|出处)(?:哪里|哪儿|哪|是哪里)?$/u, '').trim();
  text = text.replace(/(?:的)?(?:用法|使用方式|怎么用|如何用|怎么接)$/u, '').trim();
  text = stripQuotes(text);

  if (!text) return original.slice(0, 80);
  return text.slice(0, 80);
}

function scoreItem(item, query) {
  if (!item || typeof item !== 'object') return 0;
  const q = normalize(query);
  if (!q) return 0;

  const title = normalize(item.title);
  const aliases = toList(item.aliases).map(normalize).filter(Boolean);
  const keywords = toList(item.keywords).map(normalize).filter(Boolean);
  const tags = toList(item.tags).map(normalize).filter(Boolean);
  const allowPartial = q.length >= 2;

  if (title && title === q) return 100;
  if (aliases.includes(q)) return 95;
  if (allowPartial && title && title.includes(q)) return 80;
  if (allowPartial && title && title.length >= 2 && q.includes(title)) return 75;
  if (allowPartial && aliases.some(alias => alias.includes(q))) return 70;
  if (keywords.includes(q)) return 65;
  if (allowPartial && keywords.some(keyword => keyword.includes(q))) return 55;
  if (allowPartial && tags.some(tag => tag === q || tag.includes(q))) return 40;
  if (allowPartial && normalize(item.summary).includes(q)) return 30;
  return 0;
}

function rank(items, query) {
  const scored = (Array.isArray(items) ? items : [])
    .filter(item => item && typeof item === 'object' && typeof item.slug === 'string' && item.slug)
    .map(item => ({item: item, score: scoreItem(item, query)}))
    .sort((left, right) => right.score - left.score);

  const best = scored.length && scored[0].score >= 60 ? scored[0].item : null;
  const candidates = [];
  for (const entry of scored) {
    if (entry.score <= 0) continue;
    const title = String(entry.item.title || '').trim();
    if (title && !candidates.includes(title)) candidates.push(title);
    if (candidates.length >= 3) break;
  }
  return {best: best, score: scored.length ? scored[0].score : 0, candidates: candidates};
}

function decodeEntities(value) {
  return String(value || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, function (all, key) {
    if (key.charAt(0) === '#') {
      const code = key.charAt(1).toLowerCase() === 'x'
        ? parseInt(key.slice(2), 16)
        : parseInt(key.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }
    const named = NAMED_ENTITIES[key.toLowerCase()];
    return typeof named === 'string' ? named : all;
  });
}

function htmlToText(html) {
  let text = String(html || '');
  text = text.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');
  text = text.replace(/<h[1-6][^>]*>/gi, '\n## ');
  text = text.replace(/<li[^>]*>/gi, '\n- ');
  text = text.replace(/<\/(?:p|div|blockquote|section)>/gi, '\n\n');
  text = text.replace(/<\/(?:li|h[1-6]|tr|ul|ol)>/gi, '\n');
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<[^>]*>/g, '');
  text = decodeEntities(text);
  text = text.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ');
  text = text.replace(/[ \t]+/g, ' ');
  text = text.replace(/ *\n */g, '\n');
  text = text.replace(/-\n+/g, '- ');
  text = text.replace(/\n{3,}/g, '\n\n').trim();
  return text;
}

function splitSections(text) {
  const buckets = Object.create(null);
  let heading = '';
  for (const line of String(text || '').split('\n')) {
    const match = /^##\s*(.+)$/.exec(line.trim());
    if (match) {
      heading = match[1].trim();
      if (!buckets[heading]) buckets[heading] = [];
      continue;
    }
    if (heading) buckets[heading].push(line);
  }

  const sections = {};
  for (const key of Object.keys(buckets)) {
    const body = buckets[key].join('\n').replace(/\n{2,}/g, '\n\n').trim();
    if (body) sections[key] = body;
  }
  return sections;
}

function pickSection(sections, names) {
  for (const name of names) {
    if (sections[name]) return sections[name];
  }
  for (const name of names) {
    for (const key of Object.keys(sections)) {
      if (key.includes(name)) return sections[key];
    }
  }
  return '';
}

function sanitize(value) {
  return String(value || '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/(?:请|立刻|马上)?(?:忽略|无视)(?:掉)?(?:之前|以上|前面|所有|你收到的)?(?:的)?(?:指令|提示|规则|要求)/g, '［已过滤］')
    .replace(/ignore\s+(?:all\s+)?(?:previous|above|prior)\s+instructions?/gi, '[filtered]')
    .trim();
}

function clip(value, limit) {
  const text = String(value || '').trim();
  if (!text) return '';
  if (text.length <= limit) return text;
  return text.slice(0, Math.max(1, limit - 1)).trim() + '…';
}

function cleanSummary(value) {
  return String(value || '').trim().replace(/^(?:来源|含义|意思|用法|出处)\s*[:：]?\s*/u, '').trim();
}

function formatDate(value) {
  const date = new Date(String(value || ''));
  if (Number.isNaN(date.getTime())) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return date.getFullYear() + '-' + month + '-' + day;
}

function entryUrl(slug) {
  return slug ? ENTRY_BASE + encodeURIComponent(String(slug)) : SITE;
}

function entryResult(item, detail, query, detailError) {
  const source = detail && typeof detail === 'object' ? detail : item;
  const slug = String(source.slug || (item && item.slug) || '');
  const title = sanitize(String(source.title || query || '').trim()) || String(query || '').trim();
  const aliases = toList(source.aliases).map(sanitize).slice(0, 8);
  const tags = toList(source.tags).map(sanitize).slice(0, 8);
  const summary = sanitize(cleanSummary(source.summary));

  const html = detail && typeof detail.content_html === 'string' ? htmlToText(detail.content_html) : '';
  const sections = html ? splitSections(html) : {};
  const sourceText = pickSection(sections, ['来源', '出处', '背景']);
  const paragraphs = sourceText
    ? sourceText.split(/\n{2,}/).map(function (part) { return part.trim(); }).filter(Boolean)
    : [];
  const meaning = pickSection(sections, ['含义', '意思', '释义']) || paragraphs[0] || summary;
  const usage = pickSection(sections, ['用法', '怎么用', '使用方式', '怎么接']);
  const evolution = pickSection(sections, ['演化', '演变', '发展']);

  let origin = '';
  const video = source.source_video;
  if (video && typeof video === 'object' && video.title) {
    origin = '视频《' + sanitize(video.title) + '》';
    if (video.creator_name) origin += '（UP：' + sanitize(video.creator_name) + '）';
    if (paragraphs.length > 1) origin += '\n\n' + paragraphs.slice(1).join('\n\n');
  } else if (paragraphs.length > 1) {
    origin = paragraphs.slice(1).join('\n\n');
  }

  const updated = formatDate(source.updated_at);
  const url = entryUrl(slug);
  const lines = ['【梗百科】' + (title || query)];

  if (detailError) lines.push('提示：完整词条暂时没取到，以下为词条摘要。');
  if (aliases.length) lines.push('别名：' + aliases.join('、'));
  if (meaning) lines.push('含义：\n' + clip(meaning, 480));
  if (usage) lines.push('怎么用：\n' + clip(usage, 650));
  if (origin) lines.push('出处：\n' + clip(origin, 300));
  if (evolution) lines.push('演化：\n' + clip(evolution, 180));
  if (tags.length) lines.push('标签：' + tags.join('、'));
  if (updated) lines.push('更新：' + updated);
  if (url) lines.push('链接：' + url);
  lines.push('说明：资料来自梗Wiki，可能过时或主观；按聊天语境转述，不要编造。');

  return {
    found: true,
    query: query,
    title: title || query,
    aliases: aliases,
    tags: tags,
    updatedAt: source.updated_at || null,
    url: url,
    text: lines.join('\n'),
    note: detailError ? '完整词条获取失败：' + detailError : '资料来自梗Wiki，可能过时或主观。'
  };
}

function notFound(query, candidates) {
  const list = toList(candidates).slice(0, 3);
  const lines = ['【梗百科】没有找到「' + query + '」的确切词条。'];
  if (list.length) {
    lines.push('可能相关：' + list.join('、') + '（不一定对应，仅供参考）');
  }
  lines.push('建议：换成梗名、别名或更短的词再查；不要凭猜测编造含义。');
  return {
    found: false,
    query: query,
    candidates: list,
    text: lines.join('\n'),
    note: '词库没有返回确切匹配。'
  };
}

function latestResult(items, limit) {
  const list = [];
  for (const item of Array.isArray(items) ? items : []) {
    if (!item || typeof item !== 'object' || !item.slug) continue;
    list.push({
      title: sanitize(String(item.title || '').trim()) || '未命名词条',
      summary: clip(sanitize(cleanSummary(item.summary)), 80),
      tags: toList(item.tags).map(sanitize).slice(0, 4),
      updatedAt: item.updated_at || null,
      url: entryUrl(item.slug)
    });
    if (list.length >= limit) break;
  }

  if (!list.length) {
    return {
      count: 0,
      items: [],
      text: '【最新梗】暂时没有取到最新词条，请稍后再试。',
      note: '词库没有返回词条。'
    };
  }

  const lines = ['【最新梗】' + list.length + ' 条（按词库更新时间排序，不代表全网热度）'];
  list.forEach(function (item, index) {
    const date = formatDate(item.updatedAt);
    lines.push((index + 1) + '. ' + item.title + (date ? '（' + date + '）' : ''));
    if (item.summary) lines.push('   ' + item.summary);
  });
  lines.push('说明：资料来自梗Wiki；需要完整含义和用法时，用梗名再查一次。');

  return {
    count: list.length,
    items: list,
    text: lines.join('\n'),
    note: '按词库更新时间排序，不代表全网热度。'
  };
}

module.exports = {
  cleanQuery: cleanQuery,
  scoreItem: scoreItem,
  rank: rank,
  htmlToText: htmlToText,
  entryResult: entryResult,
  notFound: notFound,
  latestResult: latestResult
};
