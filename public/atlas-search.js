export function normalizeAtlasQuery(text) {
  return String(text || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/^我(?:想了解|想看看|想找|对)|(?:比较|很)?感兴趣$/gu, '')
    .replace(/[，、；;。！？!?/()（）\[\]【】]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshtein(a, b, maxDist = 2) {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > maxDist) return maxDist + 1;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const curr = [i];
    let rowMin = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr.push(val);
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    prev = curr;
  }
  return prev[n];
}

function charSubsequenceMatch(query, target) {
  if (query.length < 2 || query.length > 16) return false;
  let qi = 0;
  let spanStart = -1;
  let spanEnd = -1;
  for (let i = 0; i < target.length && qi < query.length; i++) {
    if (target[i] === query[qi]) {
      if (spanStart < 0) spanStart = i;
      spanEnd = i;
      qi++;
    }
  }
  return qi === query.length && (spanEnd - spanStart) <= query.length * 3 + 2;
}

function bigramOverlap(a, b) {
  if (a.length < 2 || b.length < 2) return 0;
  const grams = new Set();
  for (let i = 0; i < a.length - 1; i++) grams.add(a.slice(i, i + 2));
  let hits = 0;
  for (const g of grams) {
    if (b.includes(g)) hits++;
  }
  return hits / grams.size;
}

export function buildAtlasIndex(atlas, cards = null) {
  const entries = [];
  const catNames = Object.fromEntries((atlas.categories || []).map(c => [c.id, c.name]));

  for (const major of atlas.majors || []) {
    const catName = catNames[major.category] || '';
    const aliasText = (major.aliases || []).join(' ');
    const majorText = normalizeAtlasQuery([major.name, major.en, aliasText, catName].join(' '));
    const majorTokens = majorText.split(' ').filter(t => t.length >= 2);
    entries.push({
      level: 1,
      id: major.id,
      majorId: major.id,
      categoryId: major.category,
      title: major.name,
      en: major.en || '',
      breadcrumb: [catName].filter(Boolean),
      keywords: major.aliases?.join(' / ') || '',
      normTitle: normalizeAtlasQuery(major.name),
      normEn: normalizeAtlasQuery(major.en),
      normKeywords: normalizeAtlasQuery(aliasText),
      fullText: majorText,
      compactText: majorText.replace(/\s+/g, ''),
      enWords: majorTokens.filter(t => /^[a-z0-9-]+$/.test(t))
    });

    for (const domain of major.domains || []) {
      const domText = normalizeAtlasQuery([domain.name, domain.en, major.name, aliasText].join(' '));
      entries.push({
        level: 2,
        id: domain.id,
        majorId: major.id,
        domainId: domain.id,
        categoryId: major.category,
        title: domain.name,
        en: domain.en || '',
        breadcrumb: [major.name],
        keywords: '',
        normTitle: normalizeAtlasQuery(domain.name),
        normEn: normalizeAtlasQuery(domain.en),
        normKeywords: '',
        fullText: domText,
        compactText: domText.replace(/\s+/g, ''),
        enWords: domText.split(' ').filter(t => /^[a-z0-9-]{3,}$/.test(t))
      });

      for (const sub of domain.subfields || []) {
        const subText = normalizeAtlasQuery([sub.name, sub.en, domain.name, major.name].join(' '));
        entries.push({
          level: 3,
          id: sub.id,
          majorId: major.id,
          domainId: domain.id,
          subfieldId: sub.id,
          categoryId: major.category,
          title: sub.name,
          en: sub.en || '',
          breadcrumb: [major.name, domain.name],
          keywords: '',
          normTitle: normalizeAtlasQuery(sub.name),
          normEn: normalizeAtlasQuery(sub.en),
          normKeywords: '',
          fullText: subText,
          compactText: subText.replace(/\s+/g, ''),
          enWords: subText.split(' ').filter(t => /^[a-z0-9-]{3,}$/.test(t))
        });

        for (const topic of sub.topics || []) {
          const card = cards && Object.hasOwn(cards, topic.id) ? cards[topic.id] : null;
          const cardExtra = card
            ? [
                card.englishTitle,
                card.analogy,
                card.workflow?.input,
                card.workflow?.action,
                card.workflow?.output,
                ...(card.threshold?.topVenues || [])
              ].filter(Boolean).join(' ')
            : '';
          const full = normalizeAtlasQuery([topic.name, topic.en, topic.keywords, cardExtra, sub.name, domain.name, major.name, aliasText].join(' '));
          entries.push({
            level: 4,
            id: topic.id,
            majorId: major.id,
            domainId: domain.id,
            subfieldId: sub.id,
            topicId: topic.id,
            categoryId: major.category,
            title: topic.name,
            en: topic.en || card?.englishTitle || '',
            breadcrumb: [major.name, domain.name, sub.name],
            keywords: topic.keywords || '',
            normTitle: normalizeAtlasQuery(topic.name),
            normEn: normalizeAtlasQuery(topic.en || card?.englishTitle || ''),
            normKeywords: normalizeAtlasQuery([topic.keywords, cardExtra].filter(Boolean).join(' ')),
            fullText: full,
            compactText: full.replace(/\s+/g, ''),
            enWords: full.split(' ').filter(t => /^[a-z0-9-]{3,}$/.test(t))
          });
        }
      }
    }
  }
  return entries;
}

function scoreEntry(entry, query, tokens, compactQuery) {
  let score = 0;
  // Exact / direct title match
  if (entry.normTitle === query || (entry.normEn && entry.normEn === query)) {
    score = Math.max(score, 120);
  } else if (entry.normTitle.includes(query) || (entry.normEn && entry.normEn.includes(query))) {
    score = Math.max(score, 96);
  } else if (entry.normKeywords && entry.normKeywords.includes(query)) {
    score = Math.max(score, 84);
  } else if (entry.fullText.includes(query)) {
    score = Math.max(score, 62);
  }

  // Multi-token unordered matching
  if (tokens.length > 1) {
    let matched = 0;
    let titleHits = 0;
    for (const tok of tokens) {
      if (entry.normTitle.includes(tok) || entry.normKeywords.includes(tok)) {
        matched++;
        titleHits++;
      } else if (entry.fullText.includes(tok)) {
        matched++;
      } else if (/^[a-z0-9-]{4,}$/.test(tok) && entry.enWords.some(w => levenshtein(tok, w, tok.length >= 6 ? 2 : 1) <= (tok.length >= 6 ? 2 : 1))) {
        matched++;
      } else if (/^[\p{Script=Han}]{2,}$/u.test(tok) && charSubsequenceMatch(tok, entry.compactText)) {
        matched++;
      }
    }
    if (matched === tokens.length) {
      score = Math.max(score, 68 + titleHits * 8);
    } else if (matched >= Math.ceil(tokens.length * 0.6)) {
      score = Math.max(score, 34 + matched * 6);
    }
  }

  // Fuzzy Chinese subsequence & bigram matching
  if (score < 50 && /^[\p{Script=Han}]{2,14}$/u.test(compactQuery)) {
    const titleCompact = entry.normTitle.replace(/\s+/g, '');
    const kwCompact = entry.normKeywords.replace(/\s+/g, '');
    if (charSubsequenceMatch(compactQuery, titleCompact)) {
      score = Math.max(score, 58);
    } else if (kwCompact && charSubsequenceMatch(compactQuery, kwCompact)) {
      score = Math.max(score, 48);
    } else {
      const ov = Math.max(bigramOverlap(compactQuery, titleCompact), bigramOverlap(compactQuery, kwCompact) * 0.9);
      if (ov >= 0.45) score = Math.max(score, Math.round(30 + ov * 32));
    }
  }

  // English typo tolerance via Levenshtein
  if (score < 45 && /^[a-z0-9-]{4,}$/.test(compactQuery)) {
    const maxDist = compactQuery.length >= 7 ? 2 : 1;
    let bestDist = maxDist + 1;
    for (const w of entry.enWords) {
      if (w.startsWith(compactQuery)) { bestDist = 0; break; }
      const d = levenshtein(compactQuery, w, maxDist);
      if (d < bestDist) bestDist = d;
    }
    if (bestDist <= maxDist) {
      score = Math.max(score, 52 - bestDist * 10);
    }
  }

  if (score <= 0) return 0;
  // Slightly favor specific leaf topics when scores tie, and exact major matches
  if (entry.level === 4 && score >= 48) score += 4;
  if (entry.level === 1 && score >= 95) score += 6;
  return score;
}

export function searchAtlas(index, rawQuery, { limit = 16, categoryId = 'all', cardChecker = null } = {}) {
  const query = normalizeAtlasQuery(rawQuery);
  if (!query) return [];
  const tokens = query.split(' ').filter(Boolean);
  const compactQuery = query.replace(/\s+/g, '');

  const hits = [];
  for (const entry of index) {
    if (categoryId && categoryId !== 'all' && entry.categoryId !== categoryId) continue;
    const score = scoreEntry(entry, query, tokens, compactQuery);
    if (score > 0) {
      const hasCard = entry.level === 4 && cardChecker ? Boolean(cardChecker(entry.id)) : false;
      hits.push({ ...entry, score: score + (hasCard ? 2 : 0), hasCard });
    }
  }

  hits.sort((a, b) => b.score - a.score || b.level - a.level);
  return hits.slice(0, limit);
}
