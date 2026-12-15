import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const OPENREVIEW_API = 'https://api2.openreview.net/notes';
const USER_AGENT = 'QiyanResearchWorkspace/1.2 (educational rebuttal explorer)';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function fieldVal(field) {
  if (field && typeof field === 'object' && 'value' in field) return field.value;
  return field;
}

function cleanSnippet(value, maxLen = 420) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  return text.length > maxLen ? `${text.slice(0, maxLen - 1).trim()}…` : text;
}

export function extractScoreNumber(raw) {
  const m = String(raw ?? '').match(/^(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

export function parseOpenReviewForumNotes(submission, replies = []) {
  if (!submission?.id) return null;
  const content = submission.content || {};
  const title = cleanSnippet(fieldVal(content.title), 220);
  if (!title) return null;
  const venue = cleanSnippet(fieldVal(content.venue) || fieldVal(content.venueid) || 'ICLR', 80);
  const abstract = cleanSnippet(fieldVal(content.abstract), 500);
  const keywords = Array.isArray(fieldVal(content.keywords)) ? fieldVal(content.keywords).slice(0, 5) : [];

  const reviews = [];
  const rebuttals = [];
  let decision = venue;
  let scoreRaised = false;

  for (const note of replies || []) {
    if (!note || note.id === submission.id) continue;
    const invs = (note.invitations || (note.invitation ? [note.invitation] : [])).join(' ');
    const sigs = (note.signatures || []).join(' ');
    const c = note.content || {};
    if (/Decision/i.test(invs) && fieldVal(c.decision)) {
      decision = cleanSnippet(fieldVal(c.decision), 80);
      continue;
    }
    if (/Official_Review/i.test(invs)) {
      const ratingRaw = fieldVal(c.rating) ?? fieldVal(c.recommendation) ?? '';
      const weaknesses = cleanSnippet(fieldVal(c.weaknesses) || fieldVal(c.main_review) || fieldVal(c.summary), 480);
      const questions = cleanSnippet(fieldVal(c.questions), 320);
      reviews.push({
        id: note.id,
        reviewer: sigs.split('/').pop() || 'Reviewer',
        rating: extractScoreNumber(ratingRaw),
        ratingLabel: cleanSnippet(ratingRaw, 60),
        weaknesses,
        questions
      });
      continue;
    }
    const commentText = cleanSnippet(fieldVal(c.comment) || fieldVal(c.rebuttal) || fieldVal(c.response), 520);
    if (!commentText) continue;
    if (/Authors/i.test(sigs) || /Rebuttal/i.test(invs)) {
      rebuttals.push({
        id: note.id,
        replyto: note.replyto,
        text: commentText
      });
    } else if (/Reviewer/i.test(sigs) && /(?:rais(?:ed|ing)|increas(?:ed|ing)|bump(?:ed|ing)|updat(?:ed|ing))\s+(?:my\s+)?score/i.test(commentText)) {
      scoreRaised = true;
    }
  }

  const ratings = reviews.map(r => r.rating).filter(Number.isFinite);
  return {
    id: `or-${submission.id}`,
    forumId: submission.id,
    openreviewUrl: `https://openreview.net/forum?id=${encodeURIComponent(submission.id)}`,
    title,
    venue,
    decision,
    abstract,
    keywords,
    ratings,
    avgRating: ratings.length ? Number((ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1)) : null,
    scoreRaised,
    reviews: reviews.slice(0, 4),
    rebuttals: rebuttals.slice(0, 4)
  };
}

export function createOpenReviewClient({ curatedPath, cacheRoot, fetchFn = fetch, now = Date.now } = {}) {
  const memoryCache = new Map();
  let curatedCache = null;

  async function getCurated() {
    if (curatedCache) return curatedCache;
    if (!curatedPath) return { updatedAt: null, source: 'OpenReview', cases: [] };
    const raw = JSON.parse(await readFile(curatedPath, 'utf8'));
    curatedCache = raw;
    return raw;
  }

  async function fetchLive({ venue = 'ICLR.cc/2025/Conference', query = '', limit = 6 } = {}) {
    const cleanVenue = /^ICLR\.cc\/202[3-6]\/Conference$/.test(venue) ? venue : 'ICLR.cc/2025/Conference';
    const cleanQuery = cleanSnippet(query, 120);
    const cleanLimit = Math.max(1, Math.min(10, Number(limit) || 6));
    const cacheKey = createHash('sha256').update(JSON.stringify({ v: 'or1', cleanVenue, cleanQuery: cleanQuery.toLowerCase(), cleanLimit })).digest('hex');

    const mem = memoryCache.get(cacheKey);
    if (mem && now() - Date.parse(mem.fetchedAt) < CACHE_TTL_MS) return { ...mem, cached: true };
    if (cacheRoot) {
      try {
        const disk = JSON.parse(await readFile(resolve(cacheRoot, `or-${cacheKey}.json`), 'utf8'));
        if (now() - Date.parse(disk.fetchedAt) < CACHE_TTL_MS) {
          memoryCache.set(cacheKey, disk);
          return { ...disk, cached: true };
        }
      } catch { /* miss */ }
    }

    const searchUrl = cleanQuery
      ? `${OPENREVIEW_API}/search?query=${encodeURIComponent(cleanQuery)}&group=${encodeURIComponent(cleanVenue)}&source=forum&limit=${cleanLimit}`
      : `${OPENREVIEW_API}?content.venueid=${encodeURIComponent(cleanVenue)}&limit=${cleanLimit}`;

    const listResp = await fetchFn(searchUrl, {
      signal: AbortSignal.timeout(12000),
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }
    });
    if (!listResp.ok) {
      throw Object.assign(new Error(`OpenReview 公开接口当前不可达（HTTP ${listResp.status}），可先浏览内置的 ICLR 真实案例库。`), { status: 502 });
    }
    const listJson = await listResp.json();
    const submissions = (listJson.notes || []).slice(0, cleanLimit);

    const threads = await Promise.allSettled(submissions.map(async sub => {
      const r = await fetchFn(`${OPENREVIEW_API}?forum=${encodeURIComponent(sub.id)}&limit=60`, {
        signal: AbortSignal.timeout(12000),
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }
      });
      if (!r.ok) return parseOpenReviewForumNotes(sub, []);
      const j = await r.json();
      return parseOpenReviewForumNotes(sub, j.notes || []);
    }));

    const items = threads
      .filter(t => t.status === 'fulfilled' && t.value)
      .map(t => t.value);

    const data = {
      mode: 'live',
      venue: cleanVenue,
      query: cleanQuery,
      items,
      fetchedAt: new Date(now()).toISOString(),
      cached: false
    };
    memoryCache.set(cacheKey, data);
    if (cacheRoot && items.length) {
      try {
        await mkdir(cacheRoot, { recursive: true });
        await writeFile(resolve(cacheRoot, `or-${cacheKey}.json`), JSON.stringify(data));
      } catch { /* non-fatal */ }
    }
    return data;
  }

  return { getCurated, fetchLive };
}
