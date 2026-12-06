import React from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowRight,
  ScanLine,
  FlaskConical,
  BarChart3,
  RefreshCw,
  MapPin,
  Microscope,
  Globe2,
  Award,
  ShieldCheck,
  Sparkles,
  LayoutDashboard,
} from 'lucide-react';
import type { WasteSection } from '../types';

interface LandingPageProps {
  user: User | null;
  isSigningIn?: boolean;
  onSignIn: () => void;
  onNavigate: (section: WasteSection) => void;
  onQuickAnalyzeSpecimen: (imageUrl: string, label: string) => void;
  onOpenWiseAi: () => void;
}

const SPECIMEN_PREVIEWS = [
  {
    title: 'Clear PET #1 Beverage Bottle',
    material: 'Polyethylene Terephthalate · High NIR Sortability',
    image: '/src/assets/images/specimen_pet_bottle_1796322768647.jpg',
  },
  {
    title: 'Printed Circuit Board Assembly',
    material: 'FR-4 Fiberglass · Copper, Gold & Brominated Flame Retardants',
    image: '/src/assets/images/specimen_ewaste_pcb_1796322769225.jpg',
  },
  {
    title: 'Brushed Aluminum Beverage Can',
    material: 'Alloy 3004 / 5182 · Infinite Remelt Circularity',
    image: '/src/assets/images/specimen_aluminum_can_1796322770012.jpg',
  },
  {
    title: 'Separated Organic Fractions',
    material: 'Nitrogen Greens & Carbon Browns · Thermophilic Composting',
    image: '/src/assets/images/specimen_organic_compost_1796322769292.jpg',
  },
];

interface FeatureCardSpec {
  id: string;
  num: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  targetSection?: WasteSection;
  opensWiseAi?: boolean;
  featured?: boolean;
}

const PLATFORM_FEATURES: FeatureCardSpec[] = [
  {
    id: 'ai-scanner',
    num: '01',
    title: 'AI Waste Scanner',
    description:
      'Upload or capture any discarded item. Gemini AI classifies across 11 organic and inorganic categories, detects SPI resin codes (#1–#7) and composite coatings, and discloses visual uncertainty bounds.',
    icon: ScanLine,
    targetSection: 'intelligence',
    featured: true,
  },
  {
    id: 'wise-ai',
    num: '02',
    title: 'Wise AI Science Companion',
    description:
      'Ask environmental engineering, wastewater, composting C:N balance, or polymer chemistry questions with Foundational, Academic, and Technical depth modes and saved conversation threads.',
    icon: Sparkles,
    opensWiseAi: true,
  },
  {
    id: 'explorer',
    num: '03',
    title: 'Waste Science Explorer',
    description:
      'Compare polymer resins (#1–#7), metals, glass cullet, cellulose fibers, organics, hazardous households items, and e-waste across density, thermal behavior, and degradation kinetics.',
    icon: FlaskConical,
    targetSection: 'explorer',
  },
  {
    id: 'wastewatch',
    num: '04',
    title: 'WasteWatch Community',
    description:
      'Document neighborhood waste accumulation and illegal dumping on an interactive Google Map with geotagged coordinates, severity triage, verified photos, and cleanup status tracking.',
    icon: MapPin,
    targetSection: 'wastewatch',
  },
  {
    id: 'research',
    num: '05',
    title: 'Environmental Research Lab',
    description:
      'Design gravimetric school or community waste audits, record hypotheses and sorted mass fractions, inspect mass-balance distributions, and generate AI peer-review feedback.',
    icon: Microscope,
    targetSection: 'research',
  },
  {
    id: 'ecochallenge',
    num: '06',
    title: 'EcoChallenge',
    description:
      'Commit to scientifically grounded source-reduction and zero-contamination habits, earn verified EcoPoints, and unlock environmental achievement badges.',
    icon: Award,
    targetSection: 'ecochallenge',
  },
  {
    id: 'impact',
    num: '07',
    title: 'Environmental Impact Intelligence',
    description:
      'Model carbon dioxide equivalent, embodied energy, water savings, and landfill volume using transparent US EPA WARM v16 and IPCC 2019 disposal factors.',
    icon: BarChart3,
    targetSection: 'impact',
  },
  {
    id: 'simulator',
    num: '08',
    title: 'Waste Transformation Simulator',
    description:
      'Step through physical, thermal, and biological transformations across sorting lines, cullet furnaces, pulpers, and windrow composters—labeled explicitly as educational process models.',
    icon: RefreshCw,
    targetSection: 'simulator',
  },
  {
    id: 'observatory',
    num: '09',
    title: 'Global Waste Observatory',
    description:
      'Examine verified World Bank What a Waste 2.0 and UNEP global municipal waste baselines alongside live user-submitted WasteWatch field observations.',
    icon: Globe2,
    targetSection: 'observatory',
  },
];

const CAPABILITY_PILLARS = [
  {
    code: '01 · Precision',
    title: '11-Category Scientific Taxonomy',
    detail:
      'Distinguishes organic biodegradables from textiles, bioplastics (PLA), composite foil-lined packaging, rubber, and hazardous household streams to prevent wishcycling.',
  },
  {
    code: '02 · Transparency',
    title: 'Verified Reference Baselines',
    detail:
      'Clearly separates US EPA WARM v16 and World Bank empirical metrics from educational pathway models and surfaces confidence bounds on every visual scan.',
  },
  {
    code: '03 · Continuity',
    title: 'Unified Cloud Workspace',
    detail:
      'Sign in once to access your personal Analytics Dashboard, Scan Archive, Research Lab gravimetric logs, WasteWatch reports, and synced EcoChallenge progress.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  user,
  isSigningIn = false,
  onSignIn,
  onNavigate,
  onQuickAnalyzeSpecimen,
  onOpenWiseAi,
}) => {
  const scrollToFeatures = () => {
    document
      .getElementById('features-showcase')
      ?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="bg-[#F8FAFC] dark:bg-[#07111F] transition-colors duration-200">
      {/* Authenticated visitor notice when browsing /home */}
      {user && (
        <div className="bg-emerald-50/90 dark:bg-emerald-950/60 border-b border-emerald-200 dark:border-emerald-500/30 px-4 py-2.5">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-emerald-900 dark:text-emerald-200 font-medium">
              Viewing WasteWise Public Overview as {user.displayName || user.email}.
            </span>
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="inline-flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              Return to Application Dashboard
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Hero Section */}
      <section className="bg-white dark:bg-[#0B192C] text-[#0B192C] dark:text-white border-b border-slate-200 dark:border-[#1E3252] transition-colors duration-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            {/* Left Copy Column */}
            <div className="lg:col-span-6 flex flex-col justify-between">
              <div>
                <p className="text-xs font-mono tracking-wider uppercase text-emerald-700 dark:text-emerald-300 mb-4">
                  AI-Powered Environmental Intelligence &amp; Waste Management
                </p>
                <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.4rem] font-bold leading-[1.08] tracking-tight text-[#0B192C] dark:text-white [text-wrap:balance]">
                  Decipher the material science behind every piece of waste.
                </h1>
                <p className="mt-6 text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                  Humanity generates over two billion tonnes of municipal waste
                  each year, yet most discarded materials remain misclassified
                  or misunderstood. WasteWise unites Gemini multimodal vision,
                  polymer chemistry, lifecycle analytics, and citizen science in
                  one scientific platform.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3.5">
                  {user ? (
                    <button
                      type="button"
                      onClick={() => onNavigate('dashboard')}
                      className="inline-flex items-center gap-2.5 px-6 py-3.5 bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <LayoutDashboard className="w-4 h-4" />
                      Open Dashboard
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={isSigningIn}
                        onClick={onSignIn}
                        className="inline-flex items-center gap-2.5 px-6 py-3.5 bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isSigningIn ? 'Signing in...' : 'Get Started'}
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('dashboard')}
                        className="inline-flex items-center gap-2 px-5 py-3.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-[#0B192C] dark:bg-[#132642] dark:hover:bg-[#1B3357] dark:border-[#28426B] dark:text-slate-100 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <LayoutDashboard className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
                        Open Dashboard
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={scrollToFeatures}
                    className="inline-flex items-center gap-2 px-4 py-3.5 text-slate-600 hover:text-[#0B192C] dark:text-slate-300 dark:hover:text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer underline-offset-4 hover:underline"
                  >
                    Explore Features
                  </button>
                </div>
              </div>

              <div className="mt-10 pt-6 border-t border-slate-200 dark:border-[#1E3252] flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
                <span>11-Category Scientific Taxonomy</span>
                <span aria-hidden="true">·</span>
                <span>EPA WARM v16 &amp; IPCC Factors</span>
                <span aria-hidden="true">·</span>
                <span>Honest Uncertainty Reporting</span>
              </div>
            </div>

            {/* Right Visual Column */}
            <div className="lg:col-span-6 flex">
              <div className="relative w-full min-h-[340px] lg:min-h-[460px] rounded-xl overflow-hidden border border-slate-200 dark:border-[#1E3252] bg-slate-900 dark:bg-[#11223A]">
                <img
                  src="/src/assets/images/hero_wastewise_lab_1796322768279.jpg"
                  alt="Circular materials research laboratory with polymer pellet jars and indoor botanical wall"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B192C]/90 via-[#0B192C]/25 to-transparent" />
                <div className="absolute bottom-0 inset-x-0 p-6">
                  <p className="text-xs font-mono text-emerald-300 uppercase tracking-wider mb-1">
                    Specimen Diagnostic Engine
                  </p>
                  <p className="text-sm sm:text-base font-medium text-white max-w-md">
                    Inspect resin identification codes, thermal stability,
                    biodegradability timescales, and contamination risks from a
                    single photograph.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Full-Width 4-Column Verified Baseline Strip */}
      <section className="bg-slate-50 dark:bg-[#07111F] border-b border-slate-200 dark:border-[#1E3252] transition-colors duration-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="pb-4 sm:pb-0 sm:border-r border-slate-200 dark:border-[#1E3252] sm:pr-6">
              <p className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Annual Municipal Waste
              </p>
              <p className="mt-2 font-mono tabular-nums text-3xl font-bold text-[#0B192C] dark:text-white">
                2.01B <span className="text-sm font-normal text-slate-500 dark:text-slate-400">tonnes/yr</span>
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                World Bank What a Waste 2.0 baseline
              </p>
            </div>
            <div className="pb-4 sm:pb-0 lg:border-r border-slate-200 dark:border-[#1E3252] lg:pr-6">
              <p className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Global Recycling &amp; Compost
              </p>
              <p className="mt-2 font-mono tabular-nums text-3xl font-bold text-emerald-700 dark:text-emerald-300">
                19.0 <span className="text-sm font-normal text-slate-500 dark:text-slate-400">%</span>
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Recovered globally across material streams
              </p>
            </div>
            <div className="pb-4 sm:pb-0 sm:border-r border-slate-200 dark:border-[#1E3252] sm:pr-6">
              <p className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Unmanaged Open Dumping
              </p>
              <p className="mt-2 font-mono tabular-nums text-3xl font-bold text-[#0B192C] dark:text-white">
                33.0 <span className="text-sm font-normal text-slate-500 dark:text-slate-400">%</span>
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                High-risk leakage into soils &amp; waterways
              </p>
            </div>
            <div>
              <p className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Secondary Aluminum Savings
              </p>
              <p className="mt-2 font-mono tabular-nums text-3xl font-bold text-emerald-700 dark:text-emerald-300">
                95 <span className="text-sm font-normal text-slate-500 dark:text-slate-400">% energy</span>
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Remelting vs. primary bauxite electrolysis
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Core Platform Capabilities & Architecture */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-16 pb-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {CAPABILITY_PILLARS.map((pillar) => (
            <div
              key={pillar.code}
              className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-6"
            >
              <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                {pillar.code}
              </p>
              <h2 className="mt-2 font-display text-lg font-semibold text-[#0B192C] dark:text-white">
                {pillar.title}
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {pillar.detail}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Application Dashboard Showcase */}
      <section
        id="dashboard-showcase"
        className="max-w-7xl mx-auto px-4 sm:px-6 pt-10 pb-4"
      >
        <div className="bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl p-6 sm:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-4">
            <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Authenticated Workspace · /dashboard
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B192C] dark:text-white [text-wrap:balance]">
              Application Dashboard for waste analytics, scan history, and eco insights
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              Sign in to track your saved specimen classifications across all 11
              material categories, monitor organic vs. inorganic stream purity,
              inspect weekly and monthly scan trends, and review EPA WARM v16
              diversion estimates alongside your Research Lab and EcoChallenge
              activity.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="inline-flex items-center gap-2 px-5 py-3 bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LayoutDashboard className="w-4 h-4" />
                Open Dashboard
                <ArrowRight className="w-4 h-4" />
              </button>
              {!user && (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Prompts for Google Sign-In when signed out
                </span>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 bg-[#F8FAFC] dark:bg-[#07111F] border border-slate-200 dark:border-[#1E3252] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-[#1E3252]">
              <span className="text-xs font-mono uppercase tracking-wider text-[#0B192C] dark:text-white font-semibold">
                Dashboard Modules
              </span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Real-time Firestore sync
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 rounded-lg bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252]">
                <p className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                  Taxonomy Breakdown
                </p>
                <p className="mt-1 font-display text-sm font-semibold text-[#0B192C] dark:text-white">
                  11 Waste Streams
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Organic, polymer resins, metals &amp; composites
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252]">
                <p className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                  Activity Cadence
                </p>
                <p className="mt-1 font-display text-sm font-semibold text-[#0B192C] dark:text-white">
                  Weekly &amp; Monthly
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Chronological scan trend buckets
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252]">
                <p className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                  Diversion Model
                </p>
                <p className="mt-1 font-display text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                  CO₂e · MJ · Liters
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  EPA WARM v16 displacement factors
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252]">
                <p className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                  Personal Archive
                </p>
                <p className="mt-1 font-display text-sm font-semibold text-[#0B192C] dark:text-white">
                  AI Eco Insights
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Contamination alerts &amp; saved scans
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Instant Specimen Scan Gallery */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-2">
              Live Gemini Vision Pipeline
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B192C] dark:text-white">
              Test AI Waste Intelligence on Verified Lab Specimens
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('intelligence')}
            className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300 hover:text-emerald-800 dark:hover:text-emerald-200 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {user ? 'Open AI Waste Scanner' : 'Sign in to scan your own photo'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {SPECIMEN_PREVIEWS.map((specimen) => (
            <button
              key={specimen.title}
              type="button"
              onClick={() =>
                onQuickAnalyzeSpecimen(specimen.image, specimen.title)
              }
              className="group text-left bg-white dark:bg-[#0B192C] border border-slate-200 dark:border-[#1E3252] rounded-xl overflow-hidden hover:border-emerald-500 dark:hover:border-emerald-400 transition-colors cursor-pointer flex flex-col"
            >
              <div className="aspect-[4/3] bg-slate-100 dark:bg-[#0F2138] overflow-hidden">
                <img
                  src={specimen.image}
                  alt={specimen.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                />
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="font-display text-base font-semibold text-[#0B192C] dark:text-white">
                    {specimen.title}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {specimen.material}
                  </p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  Analyze with Gemini
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Platform Features & Ecosystem Showcase */}
      <section
        id="features-showcase"
        className="bg-white dark:bg-[#0B192C]/45 border-y border-slate-200 dark:border-[#1E3252] py-16 transition-colors duration-200"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl mb-12">
            <p className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mb-2">
              Integrated Ecosystem
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B192C] dark:text-white [text-wrap:balance]">
              Environmental diagnostics, material chemistry, and field research in one workspace
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {PLATFORM_FEATURES.map((mod) => {
              const Icon = mod.icon;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => {
                    if (mod.opensWiseAi) {
                      onOpenWiseAi();
                    } else if (mod.targetSection) {
                      onNavigate(mod.targetSection);
                    }
                  }}
                  className={`text-left p-6 rounded-xl border transition-colors cursor-pointer flex flex-col justify-between ${
                    mod.featured
                      ? 'md:col-span-2 bg-emerald-50/70 text-[#0B192C] border-emerald-300 hover:border-emerald-500 dark:bg-[#0B192C] dark:text-white dark:border-emerald-500/45 dark:hover:border-emerald-400'
                      : 'bg-[#F8FAFC] dark:bg-[#0B192C] text-[#0B192C] dark:text-white border-slate-200 dark:border-[#1E3252] hover:border-emerald-600 dark:hover:border-emerald-400 hover:bg-white dark:hover:bg-[#0F2138]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-4 mb-4">
                      <span className="font-mono text-xs font-medium text-emerald-700 dark:text-emerald-300">
                        Feature {mod.num}
                      </span>
                      <Icon
                        className={`w-5 h-5 ${
                          mod.featured
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      />
                    </div>
                    <h3 className="font-display text-xl font-semibold">
                      {mod.title}
                    </h3>
                    <p
                      className={`mt-2.5 text-sm leading-relaxed ${
                        mod.featured
                          ? 'text-slate-700 dark:text-slate-300'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {mod.description}
                    </p>
                  </div>

                  <div className="mt-6 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    {mod.opensWiseAi ? 'Launch Wise AI' : 'Explore feature'}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Scientific Integrity Pledge */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
        <div className="bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-500/30 rounded-xl p-8 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8">
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-emerald-800 dark:text-emerald-300 mb-3">
              <ShieldCheck className="w-4 h-4" />
              Scientific Rigor &amp; Data Transparency
            </div>
            <h2 className="font-display text-2xl font-bold text-[#0B192C] dark:text-white">
              Built for empirical honesty—never guesswork
            </h2>
            <p className="mt-3 text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed">
              Visual inspection alone cannot confirm hidden chemical additives,
              laminated barriers, or local MRF acceptance rules. WasteWise
              explicitly surfaces confidence levels and diagnostic limitations
              on every scan, separates verified World Bank and EPA WARM v16
              datasets from educational simulations, and preserves user-submitted
              community records transparently.
            </p>
          </div>
          <div className="lg:col-span-4 flex flex-wrap lg:justify-end gap-3">
            {user ? (
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="inline-flex items-center gap-2 px-5 py-3 bg-[#0B192C] hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LayoutDashboard className="w-4 h-4" />
                Open Dashboard
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isSigningIn}
                  onClick={onSignIn}
                  className="px-5 py-3 bg-[#0B192C] hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isSigningIn ? 'Signing in...' : 'Get Started Free'}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('dashboard')}
                  className="inline-flex items-center gap-2 px-4 py-3 bg-white dark:bg-[#0B192C] border border-slate-300 dark:border-[#243B5E] text-[#0B192C] dark:text-slate-100 hover:border-emerald-600 dark:hover:border-emerald-400 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LayoutDashboard className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
                  Open Dashboard
                </button>
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
