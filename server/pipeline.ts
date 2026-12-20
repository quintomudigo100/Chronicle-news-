import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import {
  INDUSTRIES,
  PIPELINE_AGENT_DEFINITIONS,
  TRANSLATION_LANGUAGES,
  calculateReadingTime,
  safeExternalUrl,
  type ArticleCitation,
  type ArticleRecord,
  type Industry,
  type LanguageCode,
  type PipelineJob,
  type PriorityLevel,
  type TranslatedArticle,
} from '../src/types.ts';
import { db, generateUniqueSlug, persistStore } from './store.ts';

function getGeminiClient(): GoogleGenAI {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function parseJsonSafe<T>(raw: string | undefined, fallbackLabel: string): T {
  const text = (raw ?? '').trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text;
  if (!candidate) {
    throw new Error(`Empty model response while running ${fallbackLabel}.`);
  }
  return JSON.parse(candidate) as T;
}

function normalizeIndustry(value: string | undefined, fallback?: string): Industry {
  const candidates = [value, fallback].filter(Boolean) as string[];
  for (const c of candidates) {
    const exact = INDUSTRIES.find((i) => i.toLowerCase() === c.trim().toLowerCase());
    if (exact) return exact;
    const partial = INDUSTRIES.find((i) => c.toLowerCase().includes(i.toLowerCase()));
    if (partial) return partial;
  }
  return 'Business';
}

function buildNewsroomMemoryContext(): string {
  if (db.aiMemory.length === 0) return '';
  const top = db.aiMemory.slice(0, 8);
  return top
    .map((m) => `[${m.type.replace(/_/g, ' ')}] ${m.title}: ${m.content}`)
    .join('\n');
}

function extractCitationsFromInteraction(interaction: {
  steps?: Array<{
    type?: string;
    content?: Array<{
      type?: string;
      annotations?: Array<{ type?: string; url?: string; title?: string }>;
    }>;
  }>;
}): ArticleCitation[] {
  const seen = new Set<string>();
  const citations: ArticleCitation[] = [];
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (ann.type === 'url_citation' && ann.url) {
              const safe = safeExternalUrl(ann.url);
              if (safe && !seen.has(safe)) {
                seen.add(safe);
                let host = '';
                try {
                  host = new URL(safe).hostname.replace(/^www\./, '');
                } catch {
                  host = 'Web source';
                }
                citations.push({
                  title: ann.title?.trim() || host,
                  url: safe,
                  publisher: host,
                  credibility: 'corroborated',
                });
              }
            }
          }
        }
      }
    }
  }
  return citations;
}

export interface PipelineInput {
  headline: string;
  backgroundInfo: string;
  keywords: string[];
  referenceSources: string[];
  industryPreference?: string;
  priority: PriorityLevel;
  authorId: string;
  authorName: string;
  authorTitle: string;
}

export type PipelineEmitter = (event: {
  type: 'job' | 'step' | 'article' | 'done' | 'error';
  payload: unknown;
}) => void;

export function createPipelineJobRecord(
  articleId: string,
  input: PipelineInput
): PipelineJob {
  const now = new Date().toISOString();
  const job: PipelineJob = {
    id: `job-${crypto.randomUUID().slice(0, 8)}`,
    articleId,
    headline: input.headline,
    industryPreference: input.industryPreference,
    priority: input.priority,
    requestedBy: input.authorId,
    requestedByName: input.authorName,
    status: 'running',
    steps: PIPELINE_AGENT_DEFINITIONS.map((def) => ({
      ...def,
      status: 'pending',
      summary: 'Waiting in queue',
    })),
    createdAt: now,
    updatedAt: now,
  };
  db.pipelineJobs.unshift(job);
  if (db.pipelineJobs.length > 100) db.pipelineJobs.length = 100;
  persistStore();
  return job;
}

export async function runNewsroomPipeline(
  input: PipelineInput,
  article: ArticleRecord,
  job: PipelineJob,
  emit: PipelineEmitter
): Promise<void> {
  const ai = getGeminiClient();
  const memoryContext = buildNewsroomMemoryContext();

  const updateStep = (
    agentNumber: number,
    status: 'running' | 'completed' | 'failed',
    summary: string
  ) => {
    const step = job.steps.find((s) => s.agentNumber === agentNumber);
    if (!step) return;
    const now = new Date().toISOString();
    step.status = status;
    step.summary = summary;
    if (status === 'running') step.startedAt = now;
    if (status === 'completed' || status === 'failed') step.completedAt = now;
    job.updatedAt = now;
    persistStore();
    emit({ type: 'step', payload: { jobId: job.id, step: { ...step } } });
  };

  try {
    emit({ type: 'job', payload: job });

    // STAGE 1: Agent 1 (Input Processing)
    updateStep(1, 'running', 'Analyzing headline intent, keywords, and research scope');
    const inputAnalysisRes = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are Agent 1 (Input Processing Agent) at ChronicleAI News Network. Analyze the journalist brief and produce structured JSON scoping the reporting.',
      input: JSON.stringify({
        headline: input.headline,
        backgroundInfo: input.backgroundInfo,
        keywords: input.keywords,
        referenceSources: input.referenceSources,
        industryPreference: input.industryPreference,
      }),
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            topicSummary: { type: 'string' },
            extractedKeywords: { type: 'array', items: { type: 'string' } },
            researchAreas: { type: 'array', items: { type: 'string' } },
            searchQuery: { type: 'string' },
          },
          required: ['topicSummary', 'extractedKeywords', 'researchAreas', 'searchQuery'],
        },
      },
      store: false,
    });

    const inputAnalysis = parseJsonSafe<{
      topicSummary: string;
      extractedKeywords: string[];
      researchAreas: string[];
      searchQuery: string;
    }>(inputAnalysisRes.output_text, 'Input Processing Agent');

    updateStep(
      1,
      'completed',
      `Extracted ${inputAnalysis.extractedKeywords.length} keywords and ${inputAnalysis.researchAreas.length} research angles`
    );

    // STAGE 2: Agent 2 (Research Agent with real Google Search grounding)
    updateStep(2, 'running', 'Searching live web sources, filings, and institutional reports');
    const researchRes = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are Agent 2 (Research Agent) for an authoritative international broadsheet. Gather verified facts, statistics, policy updates, stakeholder perspectives, and dates using live web search. Cite specific institutions and avoid speculation.',
      input: `Research dossier for headline: "${input.headline}".\nQuery focus: ${inputAnalysis.searchQuery}\nResearch areas: ${inputAnalysis.researchAreas.join('; ')}\nJournalist notes: ${input.backgroundInfo || 'None'}\nProvided reference URLs: ${input.referenceSources.join(', ') || 'None'}`,
      tools: [{ type: 'google_search' }],
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const researchNotes = researchRes.output_text?.trim() || inputAnalysis.topicSummary;
    const groundedCitations = extractCitationsFromInteraction(researchRes);

    // Combine with journalist-supplied safe URLs
    const allCitations: ArticleCitation[] = [...groundedCitations];
    for (const rawUrl of input.referenceSources) {
      const safe = safeExternalUrl(rawUrl);
      if (safe && !allCitations.some((c) => c.url === safe)) {
        let host = 'Reference source';
        try {
          host = new URL(safe).hostname.replace(/^www\./, '');
        } catch {
          host = 'Reference source';
        }
        allCitations.push({
          title: host,
          url: safe,
          publisher: host,
          credibility: 'primary',
        });
      }
    }

    updateStep(
      2,
      'completed',
      `Compiled grounded research brief with ${allCitations.length} cited source${allCitations.length === 1 ? '' : 's'}`
    );

    // STAGE 3: Agents 3, 4, 5 (Source Verification, Background Knowledge, Editorial Structure)
    updateStep(3, 'running', 'Cross-checking source credibility and misinformation signals');
    updateStep(4, 'running', 'Synthesizing historical, industry, and market context');
    updateStep(5, 'running', 'Structuring introduction, 3–5 subheadings, and conclusion');

    const planningRes = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: `You coordinate Agents 3 (Source Verification), 4 (Background Knowledge), and 5 (Editorial Structure) for ChronicleAI News Network.\n${memoryContext}\nReturn strict JSON. Subheadings MUST contain at least 3 and at most 5 informative sentence-case subheadings.`,
      input: `Headline: ${input.headline}\nResearch notes:\n${researchNotes.slice(0, 6000)}\nCitations:\n${allCitations.map((c) => `${c.title} (${c.url})`).join('\n') || 'General web context'}`,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            sourceVerificationSummary: { type: 'string' },
            backgroundContext: { type: 'string' },
            deck: { type: 'string' },
            introductionPlan: { type: 'string' },
            subheadings: {
              type: 'array',
              items: { type: 'string' },
              minItems: 3,
              maxItems: 5,
            },
            conclusionPlan: { type: 'string' },
          },
          required: [
            'sourceVerificationSummary',
            'backgroundContext',
            'deck',
            'introductionPlan',
            'subheadings',
            'conclusionPlan',
          ],
        },
      },
      store: false,
    });

    const planning = parseJsonSafe<{
      sourceVerificationSummary: string;
      backgroundContext: string;
      deck: string;
      introductionPlan: string;
      subheadings: string[];
      conclusionPlan: string;
    }>(planningRes.output_text, 'Editorial Planning Agents');

    const clampedSubheadings = planning.subheadings.slice(0, 5);
    while (clampedSubheadings.length < 3) {
      clampedSubheadings.push(
        `Market and policy implications (${clampedSubheadings.length + 1})`
      );
    }

    updateStep(3, 'completed', planning.sourceVerificationSummary.slice(0, 140));
    updateStep(4, 'completed', 'Prepared historical and market context dossier');
    updateStep(
      5,
      'completed',
      `Locked outline: Introduction + ${clampedSubheadings.length} subheadings + Conclusion`
    );

    // STAGE 4: Agent 6 (AI Journalist Writing Agent)
    updateStep(6, 'running', 'Drafting neutral broadsheet news article with structured headings');
    const writingRes = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: `You are Agent 6 (AI Journalist Writing Agent) for ChronicleAI News Network, writing in the authoritative, measured register of the Financial Times and Reuters.\nNewsroom Memory:\n${memoryContext}\n\nSTRICT RULES:\n1. Return clean Markdown body prose ONLY (do NOT include the H1 title — it is rendered separately).\n2. Start with a crisp introductory paragraph (nut graf) with no heading.\n3. Include EVERY subheading below verbatim as an H2 ("## Subheading").\n4. Include one concise pull quote using Markdown blockquote ("> ...").\n5. Finish with a "## Looking ahead" or concluding paragraph synthesizing next steps.\n6. Neutral journalistic tone, zero hype, clear attribution to facts found in the research brief. Do NOT invent fake statistics or fake named people. Approximate length: 550–750 words.`,
      input: `Headline: ${input.headline}\nDeck: ${planning.deck}\nBackground context: ${planning.backgroundContext}\nIntroduction focus: ${planning.introductionPlan}\nRequired H2 subheadings:\n${clampedSubheadings.map((s) => `- ${s}`).join('\n')}\nConclusion focus: ${planning.conclusionPlan}\nVerified research notes:\n${researchNotes.slice(0, 7000)}\nSources:\n${allCitations.map((c) => `- ${c.title}: ${c.url}`).join('\n') || 'None'}`,
      generation_config: { thinking_level: 'medium' },
      store: false,
    });

    const bodyMarkdown = writingRes.output_text?.trim();
    if (!bodyMarkdown) {
      throw new Error('AI Journalist Writing Agent returned empty content.');
    }
    updateStep(
      6,
      'completed',
      `Drafted ${bodyMarkdown.split(/\s+/).filter(Boolean).length}-word article across ${clampedSubheadings.length} sections`
    );

    // STAGE 5: Agents 7, 8, 9, 10, 11, 12 (Image Direction, Classification, SEO, Editing, Fact Check, Compliance)
    for (const num of [7, 8, 9, 10, 11, 12]) {
      updateStep(num, 'running', 'Running editorial review and metadata synthesis');
    }

    const qaRes = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: `You execute Agents 7 (Image Direction), 8 (Industry Classification), 9 (SEO), 10 (Editing), 11 (Fact Checking), and 12 (Compliance) for ChronicleAI News Network. Return strict JSON. Primary and secondary industries MUST come strictly from this list: ${INDUSTRIES.join(', ')}.`,
      input: JSON.stringify({
        headline: input.headline,
        deck: planning.deck,
        preferredIndustry: input.industryPreference,
        bodyExcerpt: bodyMarkdown.slice(0, 4500),
        researchExcerpt: researchNotes.slice(0, 2000),
        citationCount: allCitations.length,
      }),
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            imageDirection: {
              type: 'object',
              properties: {
                featuredPrompt: { type: 'string' },
                thumbnailPrompt: { type: 'string' },
                socialPrompt: { type: 'string' },
                altText: { type: 'string' },
                caption: { type: 'string' },
              },
              required: ['featuredPrompt', 'thumbnailPrompt', 'socialPrompt', 'altText', 'caption'],
            },
            primaryIndustry: { type: 'string' },
            secondaryIndustries: { type: 'array', items: { type: 'string' } },
            seo: {
              type: 'object',
              properties: {
                seoTitle: { type: 'string' },
                metaDescription: { type: 'string' },
                keywords: { type: 'array', items: { type: 'string' } },
                slug: { type: 'string' },
              },
              required: ['seoTitle', 'metaDescription', 'keywords', 'slug'],
            },
            editing: {
              type: 'object',
              properties: {
                readabilityNotes: { type: 'string' },
                toneAssessment: { type: 'string' },
                suggestions: { type: 'array', items: { type: 'string' } },
              },
              required: ['readabilityNotes', 'toneAssessment', 'suggestions'],
            },
            factCheck: {
              type: 'object',
              properties: {
                verdict: { type: 'string', enum: ['verified', 'needs_review', 'flagged'] },
                summary: { type: 'string' },
                checks: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      claim: { type: 'string' },
                      status: { type: 'string', enum: ['verified', 'caution', 'unverified'] },
                      note: { type: 'string' },
                    },
                    required: ['claim', 'status', 'note'],
                  },
                },
              },
              required: ['verdict', 'summary', 'checks'],
            },
            compliance: {
              type: 'object',
              properties: {
                verdict: { type: 'string', enum: ['cleared', 'review_required'] },
                copyrightNote: { type: 'string' },
                defamationNote: { type: 'string' },
                privacyNote: { type: 'string' },
                editorialStandardsNote: { type: 'string' },
              },
              required: [
                'verdict',
                'copyrightNote',
                'defamationNote',
                'privacyNote',
                'editorialStandardsNote',
              ],
            },
          },
          required: [
            'imageDirection',
            'primaryIndustry',
            'secondaryIndustries',
            'seo',
            'editing',
            'factCheck',
            'compliance',
          ],
        },
      },
      store: false,
    });

    const qa = parseJsonSafe<{
      imageDirection: {
        featuredPrompt: string;
        thumbnailPrompt: string;
        socialPrompt: string;
        altText: string;
        caption: string;
      };
      primaryIndustry: string;
      secondaryIndustries: string[];
      seo: {
        seoTitle: string;
        metaDescription: string;
        keywords: string[];
        slug: string;
      };
      editing: {
        readabilityNotes: string;
        toneAssessment: string;
        suggestions: string[];
      };
      factCheck: {
        verdict: 'verified' | 'needs_review' | 'flagged';
        summary: string;
        checks: Array<{
          claim: string;
          status: 'verified' | 'caution' | 'unverified';
          note: string;
        }>;
      };
      compliance: {
        verdict: 'cleared' | 'review_required';
        copyrightNote: string;
        defamationNote: string;
        privacyNote: string;
        editorialStandardsNote: string;
      };
    }>(qaRes.output_text, 'Editorial Review Agents');

    const primaryIndustry = normalizeIndustry(qa.primaryIndustry, input.industryPreference);
    const secondaryIndustries = Array.from(
      new Set(
        qa.secondaryIndustries
          .map((i) => normalizeIndustry(i))
          .filter((i) => i !== primaryIndustry)
      )
    ).slice(0, 3);

    const slug = generateUniqueSlug(qa.seo.slug || input.headline, article.id);

    article.slug = slug;
    article.deck = planning.deck;
    article.content = bodyMarkdown;
    article.industry = primaryIndustry;
    article.secondaryIndustries = secondaryIndustries;
    article.keywords = Array.from(
      new Set([...input.keywords, ...inputAnalysis.extractedKeywords, ...qa.seo.keywords])
    ).slice(0, 12);
    article.citations = allCitations;
    article.backgroundContext = planning.backgroundContext;
    article.structure = {
      introduction: planning.introductionPlan,
      subheadings: clampedSubheadings,
      conclusion: planning.conclusionPlan,
    };
    article.imageDirection = {
      ...qa.imageDirection,
      aspectRatios: {
        featured: '16:9',
        thumbnail: '4:3',
        social: '16:9',
      },
    };
    article.imageCaption = qa.imageDirection.caption;
    article.imageAlt = qa.imageDirection.altText;
    article.seo = {
      seoTitle: qa.seo.seoTitle,
      metaDescription: qa.seo.metaDescription,
      keywords: qa.seo.keywords,
      slug,
      schemaJsonLd: {
        '@context': 'https://schema.org',
        '@type': 'NewsArticle',
        headline: input.headline,
        description: qa.seo.metaDescription,
        articleSection: primaryIndustry,
        author: { '@type': 'Person', name: input.authorName },
        publisher: { '@type': 'Organization', name: 'ChronicleAI News Network' },
        keywords: qa.seo.keywords.join(', '),
      },
    };
    article.editingReview = {
      readabilityNotes: qa.editing.readabilityNotes,
      toneAssessment: qa.editing.toneAssessment,
      suggestions: qa.editing.suggestions.slice(0, 6),
      acceptedSuggestions: [],
      rejectedSuggestions: [],
    };
    article.factCheck = qa.factCheck;
    article.compliance = qa.compliance;
    article.readingTimeMinutes = calculateReadingTime(bodyMarkdown);
    article.status = 'in_review';
    article.updatedAt = new Date().toISOString();

    updateStep(7, 'completed', 'Generated featured (16:9), thumbnail (4:3), and social art-direction specs');
    updateStep(8, 'completed', `Classified as ${primaryIndustry}${secondaryIndustries.length ? ` · ${secondaryIndustries.join(', ')}` : ''}`);
    updateStep(9, 'completed', `SEO slug /${slug} and NewsArticle JSON-LD schema generated`);
    updateStep(10, 'completed', `${qa.editing.suggestions.length} editorial polish suggestions queued for review`);
    updateStep(11, 'completed', `Fact-check verdict: ${qa.factCheck.verdict.replace('_', ' ')}`);
    updateStep(12, 'completed', `Compliance status: ${qa.compliance.verdict.replace('_', ' ')}`);

    // Agent 13 & 14: Translation standby & Publishing staging
    updateStep(13, 'completed', 'Standby — multilingual translation available in editor (FR, ES, AR, SW, ZH, PT, DE)');
    updateStep(14, 'completed', 'Website, Mobile API, RSS, and Public API payloads staged — awaiting editor approval');

    job.status = 'completed';
    job.completedAt = new Date().toISOString();
    job.updatedAt = job.completedAt;
    persistStore();

    emit({ type: 'article', payload: article });
    emit({ type: 'done', payload: { job, article } });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const active = job.steps.find((s) => s.status === 'running');
    if (active) {
      active.status = 'failed';
      active.summary = message;
      active.completedAt = new Date().toISOString();
    }
    job.status = 'failed';
    job.error = message;
    job.updatedAt = new Date().toISOString();
    article.status = 'draft';
    article.updatedAt = new Date().toISOString();
    persistStore();
    emit({ type: 'error', payload: { jobId: job.id, message } });
  }
}

export async function translateArticleWithGemini(
  article: ArticleRecord,
  targetLanguage: LanguageCode
): Promise<TranslatedArticle> {
  const ai = getGeminiClient();
  const langMeta = TRANSLATION_LANGUAGES.find((l) => l.code === targetLanguage);
  const label = langMeta?.label || targetLanguage.toUpperCase();

  const res = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: `You are Agent 13 (Translation Agent) at ChronicleAI News Network. Translate the provided broadsheet news article accurately into ${label} while preserving Markdown formatting ("## " headings, "> " pull quotes, paragraph breaks) and neutral journalistic tone.`,
    input: JSON.stringify({
      targetLanguage: label,
      title: article.title,
      deck: article.deck,
      content: article.content,
    }),
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          deck: { type: 'string' },
          content: { type: 'string' },
        },
        required: ['title', 'deck', 'content'],
      },
    },
    store: false,
  });

  const translated = parseJsonSafe<{ title: string; deck: string; content: string }>(
    res.output_text,
    'Translation Agent'
  );

  return {
    language: targetLanguage,
    languageLabel: label,
    title: translated.title,
    deck: translated.deck,
    content: translated.content,
    translatedAt: new Date().toISOString(),
  };
}
