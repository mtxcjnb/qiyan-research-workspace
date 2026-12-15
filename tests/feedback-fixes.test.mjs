import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { cleanOcrText, dedupeLabels, mergeStackedLabels } from '../public/paper-figure.js';
import { detectFootnotes, joinPdfLine } from '../public/paper-layout.js';
import { shouldBreakParagraph } from '../public/paper-pdf.js';
import { extractPaperReferences, linkifyInlineCitations } from '../public/paper-references.js';
import { createLiteratureSearcher } from '../lib/search-sources.mjs';
import { createOpenReviewClient, parseOpenReviewForumNotes } from '../lib/openreview.mjs';

test('UI templates contain no leftover BETA, preview, or version strings', async () => {
  const indexHtml = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const appJs = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(indexHtml, />BETA</);
  assert.doesNotMatch(indexHtml, /本地预览|v1\.1\.1|关于这个初版|四模块初版/);
  assert.doesNotMatch(appJs, /启研 · v1\.1\.1/);
});

test('figure OCR text cleanup, overlap dedupe, and stacked label merging handle boxed diagram labels', () => {
  assert.equal(cleanOcrText('«Translation', 50), 'Translation');
  assert.equal(cleanOcrText('| SIGNAL PROCESSING |', 88), 'SIGNAL PROCESSING');
  assert.equal(cleanOcrText('ik', 40), '');
  assert.equal(cleanOcrText('BCI', 86), 'BCI');

  const base = [{ text: 'BCI SYSTEM', x: 0.42, y: 0.06, w: 0.19, h: 0.03, confidence: 92 }];
  const mergedDup = dedupeLabels(base, [
    { text: 'STEM', x: 0.52, y: 0.06, w: 0.09, h: 0.03, confidence: 95 },
    { text: 'Feature', x: 0.42, y: 0.16, w: 0.11, h: 0.025, confidence: 85 }
  ]);
  assert.equal(mergedDup.length, 2);

  const stacked = mergeStackedLabels([
    { text: 'Feature', x: 0.42, y: 0.16, w: 0.11, h: 0.025, confidence: 85 },
    { text: 'Extraction', x: 0.415, y: 0.188, w: 0.12, h: 0.025, confidence: 93 },
    { text: 'Translation', x: 0.62, y: 0.16, w: 0.12, h: 0.025, confidence: 78 },
    { text: 'Algorithm', x: 0.625, y: 0.188, w: 0.11, h: 0.025, confidence: 88 },
    { text: 'Fig. 1. Basic design of BCI system.', x: 0.02, y: 0.88, w: 0.94, h: 0.03, confidence: 90 }
  ]);
  assert.ok(stacked.some(l => l.text === 'Feature Extraction' && l.multiline));
  assert.ok(stacked.some(l => l.text === 'Translation Algorithm' && l.multiline));
  assert.ok(stacked.some(l => l.text.startsWith('Fig. 1.')));
});

test('PDF footnote detection separates column footnotes and merges interrupted cross-column paragraphs with de-hyphenation', () => {
  const vp = { width: 612, height: 792 };
  const bodyLine = (x, end, y, text, h = 10) => ({ x, end, y, h, text, items: [{ str: text, height: h, transform: [h, 0, 0, h, x, y] }] });
  const lines = [
    bodyLine(48, 290, 680, 'The second stage of signal processing, the translation algo-'),
    bodyLine(48, 290, 668, 'rithm, translates the signal features into control signals.'),
    bodyLine(48, 290, 656, 'The first signal operator is a classifier that performs a ma-'),
    bodyLine(48, 290, 644, 'trix multiplication of a classification matrix with the output.'),
    bodyLine(48, 290, 145, 'linear combination of all input channels. For example, when the'),
    // Footnote at bottom of left column with smaller font and glued superscript 5
    bodyLine(48, 285, 110, '5The low-pass slow wave filter calculates a moving average of the past 500', 8),
    bodyLine(48, 285, 100, 'ms. Subsequently, a baseline correction procedure subtracts the average signal', 8),
    bodyLine(48, 285, 90, 'amplitude prior to output. Finally, an artifact correction procedure removes oc-', 8),
    bodyLine(48, 130, 80, 'ular artifacts [27].', 8),
    // Right column continuing the interrupted sentence
    bodyLine(320, 560, 680, 'output of the temporal filter is a power spectrum, the classifier can add fre-'),
    bodyLine(320, 560, 668, 'quencies together. The second operator is a nor-'),
    bodyLine(320, 560, 656, 'malizer that creates low-'),
    bodyLine(320, 560, 644, 'pass signals with spe-'),
    bodyLine(320, 420, 632, 'cific value range.')
  ];
  // Footnote separator rule above the left-column footnote
  const rules = [[48, 126, 160, 126.6]];
  const { footnoteLines, footnotes } = detectFootnotes(lines, rules, vp, [], false);
  assert.equal(footnoteLines.size, 4);
  assert.equal(footnotes.length, 1);
  assert.equal(footnotes[0].marker, '5');
  assert.match(footnotes[0].text, /^The low-pass slow wave filter.*removes ocular artifacts \[27\]\.$/);

  // Without rules, heuristic fallback still catches bottom smaller-font superscript footnote
  const fallback = detectFootnotes(lines, [], vp, [], false);
  assert.equal(fallback.footnotes.length, 1);
  assert.equal(fallback.footnotes[0].marker, '5');

  // Cross-column continuation: left col ended mid-sentence ("when the"), right col starts at col margin
  const leftLast = lines[4];
  const rightFirst = lines[9];
  assert.equal(shouldBreakParagraph(leftLast, rightFirst, 320), false);

  // De-hyphenation tests
  assert.equal(joinPdfLine('the translation algo-', 'rithm, translates'), 'the translation algorithm, translates');
  assert.equal(joinPdfLine('removes oc-', 'ular artifacts [27].'), 'removes ocular artifacts [27].');
  assert.equal(joinPdfLine('creates low-', 'pass signals'), 'creates low-pass signals');
  assert.equal(joinPdfLine('with spe-', 'cific value range.'), 'with specific value range.');
});

test('paper reference parser extracts References + Related Work citations and linkifies inline text without offset drift', () => {
  const doc = {
    sections: [
      { id: 's0', title: '1 Introduction', level: 1, page: 1, isHeading: true, text: 'BCI systems enable communication [1].' },
      {
        id: 's1', title: '2 Related Work', level: 1, page: 2, isHeading: true,
        text: 'Early spatial filtering builds on common average [24] and independent components [25]. Recent sequence models follow (Vaswani et al., 2017) for attention.'
      },
      {
        id: 's2', title: 'References', level: 1, page: 9, isHeading: true,
        text: '[1] J. R. Wolpaw, "Brain-computer interfaces for communication and control," Clin. Neurophysiol., vol. 113, 2002. doi:10.1016/S1388-2457(02)00057-3\n\n[24] D. J. McFarland, "Spatial filter selection for EEG-based communication," Electroencephalogr. Clin. Neurophysiol., 1997.\n\n[25] S. Makeig et al., "Independent component analysis of electroencephalographic data," NIPS, 1996. arXiv:1706.03762'
      }
    ]
  };
  const idx = extractPaperReferences(doc);
  assert.equal(idx.byNumber.get(1)?.doi, '10.1016/S1388-2457(02)00057-3');
  assert.equal(idx.byNumber.get(24)?.inRelatedWork, true);
  assert.equal(idx.byNumber.get(25)?.arxivId, '1706.03762');
  assert.equal(idx.byNumber.get(1)?.inRelatedWork, false);
  // Virtual Related Work author-year mention captured even when absent from References
  assert.ok(idx.byAuthorYear.get('vaswani:2017')?.inRelatedWork);

  const sample = 'Early spatial filtering builds on [24] and (Vaswani et al., 2017) for attention.';
  const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const linked = linkifyInlineCitations(sample, idx, esc);
  assert.match(linked, /data-ps="cite-jump"/);
  // Stripping HTML tags must reproduce the exact original string (preserving highlight offsets)
  assert.equal(linked.replace(/<[^>]+>/g, ''), sample);
});

test('resolveReference resolves DOI via OpenAlex and returns fallback search links', async () => {
  const searcher = createLiteratureSearcher({
    fetchFn: async url => {
      if (String(url).includes('api.openalex.org/works/https://doi.org/10.1016')) {
        return {
          ok: true,
          json: async () => ({
            id: 'https://openalex.org/W2100000001',
            doi: 'https://doi.org/10.1016/s1388-2457(02)00057-3',
            title: 'Brain-computer interfaces for communication and control',
            publication_year: 2002,
            cited_by_count: 9500,
            authorships: [{ author: { display_name: 'Jonathan R. Wolpaw' } }],
            primary_location: { source: { display_name: 'Clinical Neurophysiology' } },
            best_oa_location: { pdf_url: 'https://example.org/wolpaw2002.pdf' },
            open_access: { is_oa: true }
          })
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    }
  });
  const res = await searcher.resolveReference({ doi: '10.1016/S1388-2457(02)00057-3', title: 'Brain-computer interfaces' });
  assert.equal(res.resolved, true);
  assert.equal(res.paper.year, 2002);
  assert.equal(res.paper.pdfUrl, 'https://example.org/wolpaw2002.pdf');
  assert.match(res.fallbackLinks.scholar, /scholar\.google\.com/);
});

test('OpenReview client loads curated ICLR cases and parses live forum discussions', async () => {
  const curatedPath = new URL('../data/iclr-rebuttals.json', import.meta.url);
  const client = createOpenReviewClient({
    curatedPath,
    fetchFn: async url => {
      if (String(url).includes('forum=abc123')) {
        return {
          ok: true,
          json: async () => ({
            notes: [
              {
                id: 'rev1',
                invitations: ['ICLR.cc/2025/Conference/Submission1/-/Official_Review'],
                signatures: ['ICLR.cc/2025/Conference/Submission1/Reviewer_X1'],
                content: { rating: { value: '8: accept, good paper' }, weaknesses: { value: 'Needs stronger ablation.' } }
              },
              {
                id: 'reb1',
                replyto: 'rev1',
                invitations: ['ICLR.cc/2025/Conference/Submission1/-/Official_Comment'],
                signatures: ['ICLR.cc/2025/Conference/Submission1/Authors'],
                content: { comment: { value: 'We added full ablations in Table R1.' } }
              },
              {
                id: 'ack1',
                replyto: 'reb1',
                invitations: ['ICLR.cc/2025/Conference/Submission1/-/Official_Comment'],
                signatures: ['ICLR.cc/2025/Conference/Submission1/Reviewer_X1'],
                content: { comment: { value: 'Thanks! I have raised my score from 5 to 8.' } }
              }
            ]
          })
        };
      }
      return {
        ok: true,
        json: async () => ({
          notes: [{ id: 'abc123', content: { title: { value: 'Sample ICLR Paper' }, venue: { value: 'ICLR 2025 Poster' } } }]
        })
      };
    }
  });

  const curated = await client.getCurated();
  assert.ok(curated.cases.length >= 5);
  for (const c of curated.cases) {
    assert.match(c.openreviewUrl, /^https:\/\/openreview\.net\/forum\?id=[A-Za-z0-9_-]+$/);
    assert.ok(c.reviewerConcerns.length > 0 && c.authorStrategy.length > 0);
  }

  const live = await client.fetchLive({ venue: 'ICLR.cc/2025/Conference', limit: 2 });
  assert.equal(live.items.length, 1);
  assert.equal(live.items[0].scoreRaised, true);
  assert.equal(live.items[0].reviews[0].rating, 8);
  assert.match(live.items[0].rebuttals[0].text, /Table R1/);

  const parsed = parseOpenReviewForumNotes({ id: 'xyz', content: { title: { value: 'Test' } } }, []);
  assert.equal(parsed.openreviewUrl, 'https://openreview.net/forum?id=xyz');
});
