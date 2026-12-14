import test from 'node:test';
import assert from 'node:assert/strict';
import {
  reconstructAbstract,
  parseOpenAlexWork,
  parseArxivFeed,
  mergeCandidateWorks,
  createLiteratureSearcher
} from '../lib/search-sources.mjs';
import {
  classifyPaper,
  translateQuery,
  recommend,
  applyLLMRerank
} from '../lib/recommend.mjs';
import { callAI } from '../lib/ai.mjs';

const liveConfig = {
  provider: 'compatible',
  baseURL: 'https://api.example.com/v1',
  model: 'test-model',
  apiKey: 'synthetic-api-key-123456'
};

test('reconstructAbstract restores ordered text from OpenAlex inverted index', () => {
  const inverted = { Graph: [0], neural: [1], networks: [2], excel: [3], '.': [4] };
  assert.equal(reconstructAbstract(inverted), 'Graph neural networks excel.');
  assert.equal(reconstructAbstract(null), '');
});

test('parseOpenAlexWork and parseArxivFeed merge cleanly into one rich record', () => {
  const oaWork = parseOpenAlexWork({
    id: 'https://openalex.org/W123456',
    doi: 'https://doi.org/10.48550/arXiv.2401.00001',
    title: 'Retrieval-Augmented Generation for Large Language Models: A Survey',
    publication_year: 2024,
    cited_by_count: 850,
    type: 'review',
    authorships: [{ author: { display_name: 'Yunfan Gao' } }],
    primary_location: { source: { display_name: 'arXiv' } },
    open_access: { is_oa: true, oa_url: 'https://arxiv.org/abs/2401.00001' },
    referenced_works: ['https://openalex.org/W999'],
    topics: [{ display_name: 'Large Language Models' }]
  }, 1);

  const arxivXml = `<?xml version="1.0" encoding="UTF-8"?>
  <feed xmlns="http://www.w3.org/2005/Atom" xmlns:arxiv="http://arxiv.org/schemas/atom">
    <entry>
      <id>http://arxiv.org/abs/2401.00001v2</id>
      <published>2024-01-01T00:00:00Z</published>
      <title>Retrieval-Augmented Generation for Large Language Models: A Survey</title>
      <summary>In this survey, we comprehensively review retrieval-augmented generation methods.</summary>
      <author><name>Yunfan Gao</name></author>
      <arxiv:doi>10.48550/arXiv.2401.00001</arxiv:doi>
      <arxiv:primary_category term="cs.CL"/>
      <link title="pdf" href="http://arxiv.org/pdf/2401.00001v2" rel="related" type="application/pdf"/>
    </entry>
  </feed>`;
  const arxivWorks = parseArxivFeed(arxivXml);
  assert.equal(arxivWorks.length, 1);
  assert.equal(arxivWorks[0].pdfUrl, 'https://arxiv.org/pdf/2401.00001v2');

  const merged = mergeCandidateWorks([[oaWork], arxivWorks]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].citedByCount, 850);
  assert.match(merged[0].abstract, /comprehensively review/);
  assert.equal(merged[0].pdfUrl, 'https://arxiv.org/pdf/2401.00001v2');
  assert.deepEqual(merged[0].sourcesList, ['OpenAlex', 'arXiv']);
});

test('classifyPaper avoids book-review false positives and uses metadata + abstract', () => {
  assert.equal(classifyPaper({ title: 'Book Review: Deep Learning Foundations' }), 'method');
  assert.equal(classifyPaper({ title: 'Graph Neural Networks', oaType: 'review' }), 'survey');
  assert.equal(classifyPaper({ title: 'Neural Scaling', abstract: 'In this survey we present a taxonomy of scaling laws.' }), 'survey');
  assert.equal(classifyPaper({ title: 'Clinical Application of GNNs' }), 'application');
});

test('translateQuery supports compound Chinese academic queries', () => {
  assert.equal(translateQuery('图神经网络综述'), 'graph neural networks survey review');
  assert.equal(translateQuery('检索增强生成优化'), 'retrieval augmented generation optimization efficiency');
});

test('multi-source searcher pushes year filters to OpenAlex and falls back to Crossref when needed', async () => {
  const seenUrls = [];
  const mockFetch = async url => {
    seenUrls.push(String(url));
    if (String(url).includes('api.openalex.org')) {
      return {
        ok: true,
        json: async () => ({
          results: [{
            id: 'https://openalex.org/W1',
            doi: 'https://doi.org/10.1000/oa1',
            title: 'Modern Diffusion Models',
            publication_year: 2025,
            cited_by_count: 120,
            type: 'article',
            authorships: [{ author: { display_name: 'Alice' } }],
            open_access: { is_oa: false }
          }]
        })
      };
    }
    return { ok: false, status: 503 };
  };

  const searcher = createLiteratureSearcher({ fetchFn: mockFetch });
  const res = await searcher.search({ primaryQuery: 'diffusion models', from: '2024', to: '2026', type: 'all' });
  assert.equal(res.items.length, 1);
  assert.ok(seenUrls.some(u => u.includes('api.openalex.org') && u.includes('publication_year%3A2024-2026')));

  // Fallback to Crossref if OpenAlex & arXiv fail
  const fallbackSearcher = createLiteratureSearcher({
    fetchFn: async url => {
      if (String(url).includes('api.crossref.org')) {
        return {
          ok: true,
          json: async () => ({
            message: {
              items: [{
                DOI: '10.1000/cr1',
                title: ['Fallback Paper'],
                published: { 'date-parts': [[2025]] },
                'is-referenced-by-count': 42
              }]
            }
          })
        };
      }
      return { ok: false, status: 500 };
    }
  });
  const fallback = await fallbackSearcher.search({ primaryQuery: 'diffusion models', from: '2024' });
  assert.deepEqual(fallback.providers, ['Crossref']);
  assert.equal(fallback.items[0].citedByCount, 42);
});

test('reading route incorporates real intra-list citation edges via OpenAlex IDs', () => {
  const items = [
    {
      id: '10.1/base', doi: '10.1/base', openalexId: 'openalex:W1', title: 'Foundational Method',
      year: 2021, citedByCount: 500, oaType: 'article', authors: ['A'], venue: 'ICML',
      url: 'https://doi.org/10.1/base', references: [], referenceCount: 0, sourcesList: ['OpenAlex']
    },
    {
      id: '10.1/followup', doi: '10.1/followup', openalexId: 'openalex:W2', title: 'Improved Method',
      year: 2020, // Even with an earlier/ambiguous year or same stage, citation edge enforces W1 -> W2
      citedByCount: 200, oaType: 'article', authors: ['B'], venue: 'NeurIPS',
      url: 'https://doi.org/10.1/followup', references: ['openalex:W1'], referenceCount: 1, sourcesList: ['OpenAlex']
    }
  ];
  const result = recommend(items, { count: 5, richMode: true });
  assert.equal(result.route.citationEdges.length, 1);
  assert.deepEqual(result.route.citationEdges[0], ['10.1/base', '10.1/followup']);
  assert.equal(result.route.steps[0].id, '10.1/base');
  assert.equal(result.route.steps[1].id, '10.1/followup');
});

test('search.plan and search.rerank validate LLM output and drop hallucinated paper IDs', async () => {
  const planRes = await callAI('search.plan', { query: '大模型怎么减少幻觉' }, liveConfig, async () => JSON.stringify({
    intent: '探索大语言模型幻觉检测与缓解方法',
    primaryQuery: 'large language model hallucination mitigation',
    expandedQueries: ['LLM hallucination detection survey'],
    arxivQuery: 'LLM hallucination mitigation',
    keyConcepts: ['hallucination', 'factuality', 'RAG']
  }));
  assert.equal(planRes.isDemo, false);
  assert.equal(planRes.result.primaryQuery, 'large language model hallucination mitigation');
  assert.equal(planRes.result.expandedQueries.length, 1);

  const candidates = [
    { id: '10.1/real-1', title: 'Real Paper 1', year: 2024, citedByCount: 100, type: 'survey', abstract: 'Survey on hallucination.' },
    { id: '10.1/real-2', title: 'Real Paper 2', year: 2023, citedByCount: 300, type: 'method', abstract: 'Factuality decoding method.' }
  ];
  const rerankRes = await callAI('search.rerank', { query: '大模型幻觉', count: 5, candidates }, liveConfig, async () => JSON.stringify({
    searchSummary: '两篇论文分别从综述和解码方法角度探讨大模型幻觉。',
    rankings: [
      { id: '10.1/hallucinated-id', relevance: 99, type: 'method', reason: '编造的论文' },
      { id: '10.1/real-2', relevance: 95, type: 'method', reason: '直接提出减少幻觉的解码方法。', highlight: '解码缓解' },
      { id: '10.1/real-1', relevance: 88, type: 'survey', reason: '系统梳理大模型幻觉类型与评测。', highlight: '领域综述' }
    ],
    followUpQueries: ['LLM factuality decoding', 'RAG hallucination benchmark']
  }));
  assert.equal(rerankRes.result.rankings.length, 2);
  assert.ok(rerankRes.result.rankings.every(r => r.id !== '10.1/hallucinated-id'));

  const baseRec = recommend(candidates.map(c => ({ ...c, sourcesList: ['OpenAlex'], authors: ['A'], venue: 'ACL', url: `https://doi.org/${c.id}`, references: [] })), { count: 5, richMode: true, includePool: true });
  const finalRec = applyLLMRerank(baseRec, rerankRes.result, { count: 5 });
  assert.equal(finalRec.papers[0].id, '10.1/real-2');
  assert.equal(finalRec.papers[0].aiReason, true);
  assert.equal(finalRec.papers[0].llmRelevance, 95);
  assert.equal(finalRec.papers[0].llmHighlight, '解码缓解');
});
