import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  ArticleRecord,
  AuditLogEntry,
  MemoryEntry,
  PipelineJob,
  PublicArticle,
} from '../src/types.ts';
import type { StoredStaffUser } from './auth.ts';

interface ChronicleStoreData {
  users: StoredStaffUser[];
  articles: ArticleRecord[];
  pipelineJobs: PipelineJob[];
  auditLogs: AuditLogEntry[];
  aiMemory: MemoryEntry[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'chronicle-store.json');

function createSeedArticles(): ArticleRecord[] {
  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3600_000).toISOString();

  return [
    {
      id: 'art-bitcoin-africa',
      slug: 'bitcoin-adoption-increases-among-african-businesses',
      title: 'Bitcoin adoption increases among African businesses',
      deck: 'From Lagos importers to Nairobi software exporters, mid-sized enterprises are turning to digital settlement rails to bypass foreign-exchange bottlenecks and trim cross-border clearing costs.',
      featuredImage: '/src/assets/images/news_bitcoin_africa_1797676245879.jpg',
      imageCaption: 'Fintech operations staff review cross-border enterprise settlement volumes in Nairobi.',
      imageAlt: 'Two African fintech executives reviewing digital commerce charts on a tablet in a sunlit Nairobi office',
      industry: 'Cryptocurrency',
      secondaryIndustries: ['Business', 'Digital Economy', 'Finance'],
      authorId: 'desk-chronicle',
      authorName: 'Amara Okafor',
      authorTitle: 'Africa Markets Correspondent',
      status: 'published',
      priority: 'urgent',
      isBreaking: true,
      isTrending: true,
      readingTimeMinutes: 5,
      keywords: ['Bitcoin', 'African businesses', 'cross-border payments', 'FX liquidity', 'Lightning Network', 'fintech'],
      backgroundInfo: 'Rising trade friction and local currency volatility across West and East Africa have spurred commercial adoption of digital payment settlement networks.',
      referenceSources: [
        'https://www.worldbank.org/en/topic/financialsector',
        'https://www.imf.org/en/Publications/REO/SSA',
      ],
      citations: [
        {
          title: 'Sub-Saharan Africa Regional Economic Outlook',
          url: 'https://www.imf.org/en/Publications/REO/SSA',
          publisher: 'International Monetary Fund',
          credibility: 'primary',
        },
        {
          title: 'Financial Sector Development and Digital Payments',
          url: 'https://www.worldbank.org/en/topic/financialsector',
          publisher: 'World Bank',
          credibility: 'primary',
        },
      ],
      backgroundContext: 'Across major African trade hubs, correspondent banking fees and multi-day dollar settlement delays have historically constrained small and medium exporters. Over the past 18 months, regulated digital-asset gateways linked to mobile money rails have lowered settlement friction for commercial invoices.',
      structure: {
        introduction: 'Enterprise treasuries across Lagos, Nairobi, and Cape Town are increasingly piloting Bitcoin-denominated settlement rails to manage cross-border invoicing.',
        subheadings: [
          'Foreign-exchange friction drives commercial experimentation',
          'Integration with mobile money expands last-mile liquidity',
          'Regulatory sandboxes redefine institutional compliance',
          'Treasury risk controls and volatility hedging',
        ],
        conclusion: 'Long-term enterprise adoption hinges on clear licensing frameworks, reliable off-ramps, and disciplined treasury governance.',
      },
      content: `Enterprise treasuries across Lagos, Nairobi, and Cape Town are increasingly piloting Bitcoin-denominated settlement rails to clear cross-border invoices in minutes rather than days. While retail speculation historically dominated headlines, finance directors at manufacturing importers, logistics brokers, and software exporters now cite predictable settlement speed and reduced correspondent banking fees as their primary motivation.

## Foreign-exchange friction drives commercial experimentation

Across several rapidly growing African economies, commercial banks often face tight dollar allocations when clearing international supplier invoices. Importers sourcing electronics, agricultural machinery, or industrial inputs can wait days for wire confirmations while paying layered intermediary fees. By pairing regulated digital-asset OTC desks with instant settlement networks, participating firms report shrinking supplier reconciliation windows from multiple business days to under an hour.

In Nairobi, mid-market engineering contractors working with European clients have begun accepting hybrid invoices that settle via Bitcoin payment processors and convert immediately into local working capital. This approach minimizes foreign-currency exposure during periods of heightened exchange-rate volatility without requiring firms to hold speculative digital balances overnight.

## Integration with mobile money expands last-mile liquidity

A defining factor behind regional adoption is the mature mobile-money infrastructure already embedded across East and West Africa. Rather than forcing merchants to adopt standalone hardware terminals, emerging payment gateways plug directly into existing mobile wallet ecosystems. When a cross-border payment arrives, automated liquidity partners settle the equivalent local currency directly into the recipient merchant account.

> "For a regional freight operator, the innovation is not speculation — it is knowing a supplier invoice clears on a Saturday afternoon without waiting for three correspondent banks."

## Regulatory sandboxes redefine institutional compliance

Policy responses across the continent are shifting from blanket caution toward structured oversight. Several central banks and securities commissions have introduced fintech licensing tracks that mandate customer identity verification, transaction monitoring, and reserve segregation for virtual asset service providers. Clearer rules have encouraged local commercial banks and audit firms to engage with institutional payment startups rather than treat them as unbanked risks.

## Treasury risk controls and volatility hedging

Despite growing operational use, chief financial officers remain measured in how they deploy digital assets on corporate balance sheets. Most surveyed businesses enforce automatic conversion policies that move incoming Bitcoin settlements into fiat currency or dollar-pegged liquidity within minutes of confirmation. Those maintaining modest treasury allocations typically cap exposure under strict board-approved mandates paired with independent custody controls.

## Looking ahead

Whether enterprise digital settlement becomes standard practice across African trade corridors will depend on sustained regulatory clarity, transparent tax treatment, and deeper local currency liquidity. For now, pragmatic commercial utility — faster supplier payments and lower clearing costs — is steadily moving Bitcoin from the margins of regional finance into everyday corporate operations.`,
      views: 18420,
      publishedAt: hoursAgo(2),
      createdAt: hoursAgo(5),
      updatedAt: hoursAgo(2),
      translations: {},
      publishChannels: { website: true, mobileApi: true, rss: true, publicApi: true },
    },
    {
      id: 'art-ai-governance',
      slug: 'global-ai-safety-accords-enter-binding-enforcement-phase',
      title: 'Global AI safety accords enter binding enforcement phase',
      deck: 'Regulators across Europe, Asia, and North America begin formal pre-deployment audits for frontier foundation models as cross-border testing institutes share evaluation protocols.',
      featuredImage: '/src/assets/images/news_ai_governance_1797676246113.jpg',
      imageCaption: 'European policy summit chamber ahead of binding foundation-model compliance deliberations.',
      imageAlt: 'Sunlit architectural European summit hall with curved pale oak tables and delegate microphones',
      industry: 'AI',
      secondaryIndustries: ['Politics', 'Technology', 'Legal'],
      authorId: 'desk-chronicle',
      authorName: 'Henrik Lindholm',
      authorTitle: 'Global Technology Policy Editor',
      status: 'published',
      priority: 'high',
      isBreaking: true,
      isTrending: true,
      readingTimeMinutes: 4,
      keywords: ['AI governance', 'frontier models', 'safety audits', 'regulation', 'compute thresholds'],
      backgroundInfo: 'International AI safety institutes have transitioned from voluntary pledges to enforceable technical compliance standards.',
      referenceSources: ['https://www.oecd.org/en/topics/sub-issues/ai-principles.html'],
      citations: [
        {
          title: 'OECD AI Principles & Policy Observatory',
          url: 'https://www.oecd.org/en/topics/sub-issues/ai-principles.html',
          publisher: 'OECD',
          credibility: 'primary',
        },
      ],
      content: `Regulators in Brussels, Tokyo, London, and Washington have formally moved frontier artificial intelligence oversight from voluntary guidance into structured, auditable enforcement. Beginning this quarter, developers releasing general-purpose models above agreed training-compute thresholds must submit independent red-team evaluations, provenance documentation, and incident-reporting blueprints before commercial launch.

## Harmonized testing reduces fragmented compliance

Over the past year, multinational AI laboratories warned that conflicting national evaluation regimes could slow legitimate research while failing to catch systemic risks. In response, the international network of AI safety institutes adopted a shared baseline taxonomy covering cyber-offense capabilities, automated persuasion risks, and critical-infrastructure reliability. A single verified benchmark dossier now streamlines filings across participating jurisdictions.

## Third-party auditors gain formal standing

Rather than expanding government headcounts indefinitely, regulators are accrediting independent technical verification bodies modeled on aviation and financial auditing standards. Accredited teams receive controlled API access to pre-release model checkpoints and verify whether stated guardrails withstand adversarial testing prior to public deployment.

## Open-weight developers seek proportionate tiers

Academic consortia and open-source maintainers remain actively engaged in refining exemptions for transparent research releases. Policy drafters emphasized that obligations scale primarily with real-world deployment reach and capability risk rather than penalizing reproducible scientific publication.

## What enterprise buyers should expect

Corporate procurement officers in banking, healthcare, and public administration now require standardized model cards and audit attestations as contract prerequisites. For enterprises deploying autonomous software, transparent compliance documentation is rapidly becoming as decisive a purchasing factor as raw benchmark accuracy.`,
      views: 14210,
      publishedAt: hoursAgo(6),
      createdAt: hoursAgo(9),
      updatedAt: hoursAgo(6),
      translations: {},
      publishChannels: { website: true, mobileApi: true, rss: true, publicApi: true },
    },
    {
      id: 'art-solid-state-energy',
      slug: 'grid-scale-solid-state-storage-reshapes-european-wind-corridors',
      title: 'Grid-scale solid-state storage reshapes European wind corridors',
      deck: 'Transmission operators report sharp drops in overnight curtailment as high-density modular storage parks absorb surplus North Sea generation and stabilize peak industrial tariffs.',
      featuredImage: '/src/assets/images/news_solid_state_energy_1797676245888.jpg',
      imageCaption: 'Offshore wind arrays along the North Sea corridor during morning transmission balancing.',
      imageAlt: 'Aerial view of offshore wind turbines extending across a misty sea horizon at golden sunrise',
      industry: 'Energy',
      secondaryIndustries: ['Environment', 'Manufacturing', 'Business'],
      authorId: 'desk-chronicle',
      authorName: 'Claire Moreau',
      authorTitle: 'European Energy Reporter',
      status: 'published',
      priority: 'high',
      isBreaking: false,
      isTrending: true,
      readingTimeMinutes: 4,
      keywords: ['solid-state batteries', 'offshore wind', 'grid storage', 'curtailment', 'North Sea'],
      backgroundInfo: 'Surging offshore wind generation has strained European regional interconnects, making multi-hour storage a grid priority.',
      referenceSources: ['https://www.iea.org/topics/energy-storage'],
      citations: [
        {
          title: 'Grid-Scale Storage Outlook',
          url: 'https://www.iea.org/topics/energy-storage',
          publisher: 'International Energy Agency',
          credibility: 'primary',
        },
      ],
      content: `Grid operators connecting North Sea offshore wind farms to northern European industrial corridors are deploying modular solid-state battery stations at unprecedented scale, sharply lowering the volume of clean electricity wasted during overnight low-demand hours.

## Ending costly wind curtailment cycles

Previously, transmission congestion routinely forced offshore turbine operators to dial back output during windy nights while grid regulators paid compensation for unrealized generation. Co-located storage yards absorb excess megawatt-hours directly at coastal substations, releasing firm dispatchable power during morning manufacturing peaks.

## Thermal stability trims urban land requirements

Compared with conventional liquid-electrolyte container parks, next-generation solid-state modules deliver tighter energy density and markedly lower thermal runaway risk. Utilities can site balancing capacity closer to dense substations and port facilities where real estate is scarce and permitting reviews are stringent.

## Industrial contracts follow predictable pricing

Energy-intensive chemical plants, data centers, and steelworks are signing multi-year power purchase agreements tied to storage-backed renewable blocks. Lower intraday price volatility reduces hedging costs and strengthens Europe's competitiveness in low-carbon manufacturing.

## Scaling supply chains over the next five years

Despite rapid pilot performance, cell-manufacturing capacity remains concentrated among a handful of specialized factories. Transmission authorities expect deployment curves to accelerate once regional cathode supply lines reach full commercial yield next year.`,
      views: 11850,
      publishedAt: hoursAgo(11),
      createdAt: hoursAgo(14),
      updatedAt: hoursAgo(11),
      translations: {},
      publishChannels: { website: true, mobileApi: true, rss: true, publicApi: true },
    },
    {
      id: 'art-biotech-diagnostics',
      slug: 'point-of-care-genomic-sequencers-expand-rural-clinic-screening',
      title: 'Point-of-care genomic sequencers expand rural clinic screening',
      deck: 'Benchtop diagnostic units that analyze pathogens in under two hours are helping regional health networks detect drug-resistant infections without cold-chain specimen flights.',
      featuredImage: '/src/assets/images/news_biotech_diagnostics_1797676247030.jpg',
      imageCaption: 'A compact benchtop genomic sequencer prepared for rapid clinical assay processing.',
      imageAlt: 'Compact brushed-aluminum genomic sequencer on a sunlit laboratory workbench beside glass slides',
      industry: 'Healthcare',
      secondaryIndustries: ['Science', 'Technology', 'AI'],
      authorId: 'desk-chronicle',
      authorName: 'Dr. Priya Nair',
      authorTitle: 'Science & Medicine Correspondent',
      status: 'published',
      priority: 'normal',
      isBreaking: false,
      isTrending: true,
      readingTimeMinutes: 4,
      keywords: ['genomic sequencing', 'rural clinics', 'diagnostics', 'public health', 'antimicrobial resistance'],
      backgroundInfo: 'Falling reagent prices and on-device analysis software have pushed sequencing beyond major research hospitals.',
      referenceSources: ['https://www.who.int/health-topics/genomics'],
      citations: [
        {
          title: 'Global Genomic Surveillance Strategy',
          url: 'https://www.who.int/health-topics/genomics',
          publisher: 'World Health Organization',
          credibility: 'primary',
        },
      ],
      content: `Compact benchtop genomic sequencers are moving out of metropolitan teaching hospitals and into district health centers, giving clinicians near-real-time insight into viral strains and antimicrobial resistance markers during a single patient visit.

## Cutting turnaround times from weeks to hours

Traditional reference-lab diagnostics often require shipping chilled samples hundreds of kilometers to capital-city facilities. By automating library preparation inside sealed disposable cartridges, regional clinics now generate actionable strain reports in under two hours using minimal specialized training.

## Targeted prescribing lowers antibiotic misuse

Early identification of resistance genes allows physicians to select effective first-line therapies immediately rather than cycling through broad-spectrum antibiotics. Health ministries piloting the program across 140 rural facilities report measurable reductions in repeat admissions and unnecessary drug expenditure.

## Edge analytics protect patient privacy

Because modern diagnostic units execute base-calling and pathogen matching locally on embedded processors, raw patient genomic records remain inside the hospital network. Only anonymized epidemiological variant summaries sync to national public-health surveillance dashboards.

## Sustainable reagent logistics remain decisive

Public-health planners note that equipment grants alone cannot sustain widespread adoption. Long-term impact hinges on regional reagent manufacturing, resilient maintenance contracts, and continuous training for laboratory technicians.`,
      views: 9420,
      publishedAt: hoursAgo(18),
      createdAt: hoursAgo(22),
      updatedAt: hoursAgo(18),
      translations: {},
      publishChannels: { website: true, mobileApi: true, rss: true, publicApi: true },
    },
    {
      id: 'art-sovereign-rail',
      slug: 'cross-border-electric-freight-link-connects-east-african-ports',
      title: 'Cross-border electric freight link connects East African ports',
      deck: 'Unified customs corridors and electrified rail yards aim to trim inland transit times by 35 percent while expanding export capacity for agricultural and light manufacturing goods.',
      featuredImage: '/src/assets/images/news_sovereign_rail_1797676248436.jpg',
      imageCaption: 'Intermodal freight yard operations along the electrified port-to-inland rail link at dusk.',
      imageAlt: 'Modern electric freight locomotive departing an illuminated shipping container terminal at dusk',
      industry: 'Business',
      secondaryIndustries: ['Manufacturing', 'Agriculture', 'Energy'],
      authorId: 'desk-chronicle',
      authorName: 'David Kamau',
      authorTitle: 'Infrastructure & Trade Reporter',
      status: 'published',
      priority: 'normal',
      isBreaking: false,
      isTrending: false,
      readingTimeMinutes: 4,
      keywords: ['rail freight', 'East Africa', 'ports', 'logistics', 'customs', 'manufacturing'],
      backgroundInfo: 'Regional trade blocs are prioritizing synchronized customs clearance alongside electrified cargo corridors.',
      referenceSources: ['https://www.afdb.org/en/topics-and-sectors/sectors/transport'],
      citations: [
        {
          title: 'Africa Regional Transport Infrastructure Review',
          url: 'https://www.afdb.org/en/topics-and-sectors/sectors/transport',
          publisher: 'African Development Bank',
          credibility: 'primary',
        },
      ],
      content: `A newly commissioned electrified freight corridor linking coastal container berths to inland industrial parks has begun commercial service, promising to cut door-to-dock shipping durations by more than a third across East African trade routes.

## Single-window customs eliminate border queues

Previously, haulage trucks carrying perishable exports and factory inputs often idled at multi-agency checkpoints for days. Under the upgraded rail dispatch compact, digital manifests clear origin and destination customs simultaneously while freight wagons remain sealed in transit.

## Geothermal power anchors low-carbon hauling

By drawing traction energy from regional geothermal and hydroelectric grids, corridor operators shield cargo rates from imported diesel price swings. Exporters selling coffee, tea, textiles, and assembled electronics into European markets can also certify substantially lower transport emissions per container.

## Inland logistics hubs spur regional manufacturing

Industrial estates situated along newly electrified dry ports are attracting cold-chain aggregators and packaging plants that previously clustered exclusively near crowded coastal zones.

## Governance and maintenance discipline

Development lenders emphasize that sustained cargo reliability will require ring-fenced track maintenance budgets and transparent slot allocation so private logistics operators can schedule multi-year capacity confidently.`,
      views: 8190,
      publishedAt: hoursAgo(26),
      createdAt: hoursAgo(30),
      updatedAt: hoursAgo(26),
      translations: {},
      publishChannels: { website: true, mobileApi: true, rss: true, publicApi: true },
    },
    {
      id: 'art-central-bank-cbdc',
      slug: 'central-banks-finalize-protocol-for-wholesale-digital-settlement',
      title: 'Central banks finalize protocol for wholesale digital settlement',
      deck: 'Twelve monetary authorities endorse a shared messaging layer allowing commercial banks to clear tokenized sovereign bonds and foreign exchange around the clock.',
      featuredImage: '/src/assets/images/news_central_bank_cbdc_1797676247711.jpg',
      imageCaption: 'Financial district headquarters hosting technical committees on wholesale settlement standards.',
      imageAlt: 'Grand classical limestone financial institution building lit warmly during twilight blue hour',
      industry: 'Finance',
      secondaryIndustries: ['Banking', 'Blockchain', 'Web3'],
      authorId: 'desk-chronicle',
      authorName: 'Martin Gallagher',
      authorTitle: 'Senior Banking Correspondent',
      status: 'published',
      priority: 'high',
      isBreaking: false,
      isTrending: true,
      readingTimeMinutes: 5,
      keywords: ['central banks', 'wholesale settlement', 'CBDC', 'tokenization', 'SWIFT', 'liquidity'],
      backgroundInfo: 'Multi-year cross-border settlement pilots led by the BIS Innovation Hub have matured into shared production specifications.',
      referenceSources: ['https://www.bis.org/about/bisih/about.htm'],
      citations: [
        {
          title: 'BIS Innovation Hub Settlement Initiatives',
          url: 'https://www.bis.org/about/bisih/about.htm',
          publisher: 'Bank for International Settlements',
          credibility: 'primary',
        },
      ],
      content: `A coalition of twelve central banks has approved a unified technical specification for wholesale digital settlement, laying the foundation for commercial banks to clear tokenized government bonds and cross-currency liquidity instantaneously across time zones.

## Replacing fragmented correspondent chains

Modern international treasury operations still rely on sequential reconciliation across disparate domestic payment ledgers that close on weekends and national holidays. The endorsed protocol introduces atomic delivery-versus-payment finality, ensuring both legs of a currency or bond trade settle simultaneously or revert safely.

## Preserving domestic monetary sovereignty

Rather than collapsing national currencies onto a single monolithic ledger, the architecture connects independent domestic settlement platforms through standardized cryptographic bridges. Each participating central bank retains unilateral authority over participant permissions, reserve rules, and capital-flow controls.

## Commercial banks trim trapped intraday collateral

Treasury heads estimate that shrinking settlement lag from two business days to seconds frees billions in precautionary collateral previously parked inside Nostro and Vostro accounts. Smaller regional banks stand to gain direct access to deep liquidity tiers previously reserved for global custodians.

## Phased rollout ahead of full market adoption

Live production traffic begins next quarter with sovereign bill repurchase agreements between tier-one dealer desks before expanding to broader corporate foreign-exchange corridors over the next 24 months.`,
      views: 12940,
      publishedAt: hoursAgo(32),
      createdAt: hoursAgo(36),
      updatedAt: hoursAgo(32),
      translations: {},
      publishChannels: { website: true, mobileApi: true, rss: true, publicApi: true },
    },
    {
      id: 'art-semiconductor-packaging',
      slug: 'advanced-chiplet-packaging-leads-next-wave-of-datacenter-capex',
      title: 'Advanced chiplet packaging leads next wave of datacenter capex',
      deck: 'Foundries allocate record tooling budgets to optical interconnects and vertical stacking as transistor scaling alone yields diminishing performance gains.',
      industry: 'Technology',
      secondaryIndustries: ['AI', 'Manufacturing', 'Science'],
      authorId: 'desk-chronicle',
      authorName: 'Kenji Takahashi',
      authorTitle: 'Semiconductors Editor',
      status: 'published',
      priority: 'normal',
      isBreaking: false,
      isTrending: false,
      readingTimeMinutes: 3,
      keywords: ['chiplets', 'packaging', 'semiconductors', 'AI hardware', 'optical interconnects'],
      backgroundInfo: 'Hyperscale operators are prioritizing memory bandwidth and thermal efficiency alongside compute density.',
      referenceSources: [],
      citations: [],
      content: `Leading semiconductor foundries are shifting a record share of annual capital expenditure toward three-dimensional packaging and optical interconnects as conventional planar shrinking delivers smaller energy-efficiency improvements per dollar.

## Bandwidth bottlenecks overtake raw compute

Modern inference clusters routinely leave expensive accelerator cores idling while waiting for weights to stream across copper traces. Co-packaged high-bandwidth memory stacked directly beside compute dies sharply curtails data-movement energy and latency.

## Regional supply diversification gathers pace

Equipment makers are establishing advanced back-end assembly plants across Southeast Asia, Europe, and North America to reduce single-point exposure in critical server manufacturing chains.

## Thermal engineering emerges as key differentiator

Liquid-cooled interposers and silicon photonics are transitioning rapidly from specialized research lines into standard enterprise rack designs, reshaping datacenter construction footprints worldwide.`,
      views: 6840,
      publishedAt: hoursAgo(40),
      createdAt: hoursAgo(44),
      updatedAt: hoursAgo(40),
      translations: {},
      publishChannels: { website: true, mobileApi: true, rss: true, publicApi: true },
    },
    {
      id: 'art-precision-ag',
      slug: 'satellite-moisture-maps-cut-irrigation-demand-across-arid-belts',
      title: 'Satellite moisture maps cut irrigation demand across arid belts',
      deck: 'Cooperative growers pairing radar soil telemetry with automated drip manifolds report double-digit water savings without sacrificing grain yields.',
      industry: 'Agriculture',
      secondaryIndustries: ['Space', 'Environment', 'AI'],
      authorId: 'desk-chronicle',
      authorName: 'Sofia Mendez',
      authorTitle: 'Climate & Food Systems Reporter',
      status: 'published',
      priority: 'normal',
      isBreaking: false,
      isTrending: false,
      readingTimeMinutes: 3,
      keywords: ['precision agriculture', 'satellites', 'irrigation', 'water conservation', 'food security'],
      backgroundInfo: 'Commercial synthetic-aperture radar constellations provide cloud-penetrating soil moisture metrics daily.',
      referenceSources: [],
      citations: [],
      content: `Agricultural cooperatives operating across semi-arid basins are slashing groundwater pumping by nearly a quarter by linking daily satellite radar imagery directly to solar-powered drip valves.

## Cloud-independent sensing improves scheduling

Unlike optical crop cameras blinded by seasonal overcast skies, microwave radar penetrates cloud cover to measure root-zone moisture consistently. Growers trigger irrigation strictly when stress thresholds appear rather than running fixed calendar timers.

## Cooperative pricing lowers adoption hurdles

By pooling telemetry subscriptions across dozens of neighboring smallholdings, rural water boards deliver field-by-field recommendations directly via simple voice and SMS prompts.`,
      views: 4920,
      publishedAt: hoursAgo(50),
      createdAt: hoursAgo(54),
      updatedAt: hoursAgo(50),
      translations: {},
      publishChannels: { website: true, mobileApi: true, rss: true, publicApi: true },
    },
    {
      id: 'art-sustainable-aviation',
      slug: 'regional-carriers-lock-long-term-synthetic-jet-fuel-offtakes',
      title: 'Regional carriers lock long-term synthetic jet fuel offtakes',
      deck: 'Blending mandates prompt airlines to co-finance electro-fuel reactors near surplus hydroelectric and wind hubs.',
      industry: 'Aviation',
      secondaryIndustries: ['Energy', 'Environment', 'Business'],
      authorId: 'desk-chronicle',
      authorName: 'Claire Moreau',
      authorTitle: 'European Energy Reporter',
      status: 'published',
      priority: 'normal',
      isBreaking: false,
      isTrending: false,
      readingTimeMinutes: 3,
      keywords: ['SAF', 'aviation', 'synthetic fuel', 'decarbonization', 'airlines'],
      backgroundInfo: 'Binding blending ratios across Europe require airlines to secure scalable non-fossil jet fuel contracts.',
      referenceSources: [],
      citations: [],
      content: `Major short-haul and regional airlines are stepping directly into upstream energy finance, signing ten-year offtake contracts for synthetic aviation fuels synthesized from green hydrogen and captured industrial carbon.

## Bankable contracts unlock reactor financing

Early electro-fuel plants struggled to attract institutional project debt without guaranteed buyers. Multi-year airline commitments stabilize projected revenues and accelerate modular plant construction adjacent to low-cost renewable grids.

## Ticket-price impact stays modest at initial blends

Industry analysts project that mandatory low-percentage blending adds only a few dollars per typical regional fare while establishing industrial scale for steeper reductions next decade.`,
      views: 4180,
      publishedAt: hoursAgo(62),
      createdAt: hoursAgo(66),
      updatedAt: hoursAgo(62),
      translations: {},
      publishChannels: { website: true, mobileApi: true, rss: true, publicApi: true },
    },
    {
      id: 'art-orbital-logistics',
      slug: 'reusable-upper-stages-reshape-commercial-lunar-cargo-pricing',
      title: 'Reusable upper stages reshape commercial lunar cargo pricing',
      deck: 'New orbital refueling depots allow scientific agencies to schedule frequent small-lander missions at a fraction of legacy heavy-lift costs.',
      industry: 'Space',
      secondaryIndustries: ['Science', 'Technology', 'Defence'],
      authorId: 'desk-chronicle',
      authorName: 'Dr. Priya Nair',
      authorTitle: 'Science & Medicine Correspondent',
      status: 'published',
      priority: 'normal',
      isBreaking: false,
      isTrending: false,
      readingTimeMinutes: 3,
      keywords: ['space logistics', 'lunar cargo', 'reusable rockets', 'orbital refueling'],
      backgroundInfo: 'Private launch providers are competing aggressively on payload-to-orbit delivery contracts.',
      referenceSources: [],
      citations: [],
      content: `Lower launch cadence barriers and early cryogenic refueling demonstrations are redrawing budgets for cislunar science missions, enabling university consortia to manifest dedicated payloads alongside sovereign agencies.

## Standardized payload adapters trim lead times

Modular mechanical mounts allow scientific instruments to swap effortlessly between competing landers, reducing mission-integration delays from years to months.

## Communications relays open polar terrain

Dedicated orbital relay satellites now maintain continuous broadband links with shadowed south-pole craters rich in potential water ice deposits.`,
      views: 5340,
      publishedAt: hoursAgo(74),
      createdAt: hoursAgo(78),
      updatedAt: hoursAgo(74),
      translations: {},
      publishChannels: { website: true, mobileApi: true, rss: true, publicApi: true },
    },
    {
      id: 'art-defi-treasury',
      slug: 'institutional-liquidity-pools-embrace-audited-treasury-tokens',
      title: 'Institutional liquidity pools embrace audited treasury tokens',
      deck: 'Asset managers adopt permissioned compliance wrappers to move tokenized money-market shares between custodians without settlement downtime.',
      industry: 'DeFi',
      secondaryIndustries: ['Blockchain', 'Cryptocurrency', 'Finance'],
      authorId: 'desk-chronicle',
      authorName: 'Martin Gallagher',
      authorTitle: 'Senior Banking Correspondent',
      status: 'published',
      priority: 'normal',
      isBreaking: false,
      isTrending: false,
      readingTimeMinutes: 3,
      keywords: ['DeFi', 'tokenization', 'treasuries', 'custody', 'compliance'],
      backgroundInfo: 'On-chain sovereign bill funds have expanded steadily as institutional risk committees mandate verifiable proof of reserves.',
      referenceSources: [],
      citations: [],
      content: `Regulated asset managers are channeling fresh liquidity into permissioned on-chain money-market funds that pair real-time sovereign Treasury yields with programmable compliance gates.

## Whitelisted smart contracts meet fiduciary tests

Unlike open retail pools, institutional venues enforce identity attestations directly inside transfer logic so regulated funds only interact with verified counterparties and audited custodians.

## Continuous yield compounds operational appeal

Because tokenized Treasury shares accrue interest continuously and settle around the clock, corporate treasurers gain flexible weekend liquidity management without abandoning conservative credit profiles.`,
      views: 6150,
      publishedAt: hoursAgo(88),
      createdAt: hoursAgo(92),
      updatedAt: hoursAgo(88),
      translations: {},
      publishChannels: { website: true, mobileApi: true, rss: true, publicApi: true },
    },
    {
      id: 'art-zero-trust-cyber',
      slug: 'critical-infrastructure-operators-adopt-post-quantum-key-exchange',
      title: 'Critical infrastructure operators adopt post-quantum key exchange',
      deck: 'Power grids, telecom backbones, and hospital networks accelerate cryptographic upgrades to defend encrypted archives against future decryption threats.',
      industry: 'Security',
      secondaryIndustries: ['Technology', 'Defence', 'Healthcare'],
      authorId: 'desk-chronicle',
      authorName: 'Henrik Lindholm',
      authorTitle: 'Global Technology Policy Editor',
      status: 'published',
      priority: 'normal',
      isBreaking: false,
      isTrending: false,
      readingTimeMinutes: 3,
      keywords: ['post-quantum cryptography', 'cybersecurity', 'infrastructure', 'encryption'],
      backgroundInfo: 'Standardized lattice-based cryptographic primitives are rolling into enterprise TLS stacks worldwide.',
      referenceSources: [],
      citations: [],
      content: `Utilities, payment clearinghouses, and regional hospital consortia are migrating backbone encryption tunnels to hybrid post-quantum key exchange protocols to safeguard sensitive long-lived records against harvest-now, decrypt-later interception.

## Hybrid deployments preserve legacy stability

By layering newly standardized lattice algorithms alongside proven classical elliptic-curve handshakes, network engineers ensure uninterrupted uptime while validating performance across high-throughput fiber links.

## Cryptographic agility becomes procurement priority

Security architects increasingly audit software bills of materials to verify that encryption modules can swap algorithms cleanly without costly hardware replacements.`,
      views: 4730,
      publishedAt: hoursAgo(102),
      createdAt: hoursAgo(106),
      updatedAt: hoursAgo(102),
      translations: {},
      publishChannels: { website: true, mobileApi: true, rss: true, publicApi: true },
    },
  ];
}

function createSeedMemory(): MemoryEntry[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'mem-style-1',
      type: 'editorial_style',
      title: 'Broadsheet Neutrality Standard',
      content: 'Write in crisp, authoritative third-person prose with zero promotional superlatives, balanced attribution, active verbs, and tight paragraph pacing under 90 words.',
      tags: ['tone', 'style', 'newsroom'],
      updatedBy: 'ChronicleAI Editorial Desk',
      updatedAt: now,
    },
    {
      id: 'mem-pref-1',
      type: 'journalist_preference',
      title: 'Required Five-Part Structural Discipline',
      content: 'Every generated dispatch must open with a sharp nut-graf introduction, unfold across 3 to 5 informative subheadings in sentence case, include one restrained pull quote, and close with forward-looking context.',
      tags: ['structure', 'subheadings'],
      updatedBy: 'ChronicleAI Editorial Desk',
      updatedAt: now,
    },
    {
      id: 'mem-lt-1',
      type: 'long_term',
      title: 'Global Financial & Regulatory Lexicon',
      content: 'Distinguish carefully between retail speculation and institutional settlement rails, cite exact monetary authorities by full title on first reference, and specify currency units and timeframes.',
      tags: ['finance', 'crypto', 'accuracy'],
      updatedBy: 'ChronicleAI Editorial Desk',
      updatedAt: now,
    },
    {
      id: 'mem-kg-1',
      type: 'knowledge_graph',
      title: 'Core Regional Trade & Policy Entities',
      content: 'Link cross-border infrastructure reporting to multilateral institutions (IMF, World Bank, AfDB, BIS, OECD, IEA, WHO) where relevant and verify official policy publication titles.',
      tags: ['entities', 'grounding'],
      updatedBy: 'ChronicleAI Editorial Desk',
      updatedAt: now,
    },
  ];
}

function loadStore(): ChronicleStoreData {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as ChronicleStoreData;
      return {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        articles: Array.isArray(parsed.articles) ? parsed.articles : createSeedArticles(),
        pipelineJobs: Array.isArray(parsed.pipelineJobs) ? parsed.pipelineJobs : [],
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        aiMemory: Array.isArray(parsed.aiMemory) ? parsed.aiMemory : createSeedMemory(),
      };
    }
  } catch (err) {
    console.error('Failed to read store file, initializing clean store:', err);
  }
  const initial: ChronicleStoreData = {
    users: [],
    articles: createSeedArticles(),
    pipelineJobs: [],
    auditLogs: [],
    aiMemory: createSeedMemory(),
  };
  saveStore(initial);
  return initial;
}

function saveStore(store: ChronicleStoreData): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

export const db = loadStore();

export function persistStore(): void {
  saveStore(db);
}

export function addAuditLog(entry: {
  actorId: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  resource: string;
  details: string;
  ip: string;
}): AuditLogEntry {
  const record: AuditLogEntry = {
    id: `aud-${crypto.randomUUID().slice(0, 8)}`,
    ...entry,
    createdAt: new Date().toISOString(),
  };
  db.auditLogs.unshift(record);
  if (db.auditLogs.length > 500) {
    db.auditLogs.length = 500;
  }
  persistStore();
  return record;
}

export function toPublicArticle(article: ArticleRecord): PublicArticle {
  return {
    id: article.id,
    slug: article.slug,
    title: article.title,
    deck: article.deck,
    content: article.content,
    featuredImage: article.featuredImage,
    imageCaption: article.imageCaption,
    imageAlt: article.imageAlt,
    industry: article.industry,
    secondaryIndustries: article.secondaryIndustries,
    authorName: article.authorName,
    authorTitle: article.authorTitle,
    isBreaking: article.isBreaking,
    isTrending: article.isTrending,
    readingTimeMinutes: article.readingTimeMinutes,
    keywords: article.keywords,
    citations: article.citations,
    seo: article.seo,
    views: article.views,
    publishedAt: article.publishedAt,
    translations: article.translations,
  };
}

export function generateUniqueSlug(base: string, excludeId?: string): string {
  const clean = base
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90) || 'article';
  let slug = clean;
  let counter = 2;
  while (db.articles.some((a) => a.slug === slug && a.id !== excludeId)) {
    slug = `${clean}-${counter}`;
    counter += 1;
  }
  return slug;
}

// Release scheduled articles whose scheduled time has passed
export function releaseScheduledArticles(): number {
  const now = Date.now();
  let published = 0;
  for (const article of db.articles) {
    if (
      article.status === 'scheduled' &&
      article.scheduledFor &&
      Date.parse(article.scheduledFor) <= now
    ) {
      article.status = 'published';
      article.publishedAt = new Date().toISOString();
      article.updatedAt = new Date().toISOString();
      article.publishChannels = {
        website: true,
        mobileApi: true,
        rss: true,
        publicApi: true,
      };
      published += 1;
    }
  }
  if (published > 0) persistStore();
  return published;
}
