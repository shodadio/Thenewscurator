import {
  type ComponentType,
  type Dispatch,
  type MouseEvent,
  type RefObject,
  type SetStateAction,
} from 'react';
import {
  Activity, ArrowLeft, ArrowRight, BarChart3, ChevronDown, GraduationCap, HardDrive, RefreshCw,
  Sliders, Sparkles, Tags, TriangleAlert, X,
} from 'lucide-react';

import { BuildIdentity } from '../components/BuildIdentity';
import { DEEPSEEK_PRESET, startingAiProvider, serviceNameForProvider, writingChoice } from '../aiProvider';
import { DoseRow } from '../components/DoseRow';
import { InterestsEditor } from '../components/InterestsEditor';
import { ModelField } from '../components/ModelField';
import {
  CHAT_PROVIDER_PRESETS,
  MATCHING_PROVIDER_PRESETS,
  PRESET_DEFAULT_MODELS,
  PresetChips,
} from '../components/ProviderPresets';
import { ProviderTestButton } from '../components/ProviderTestButton';
import { ReadAloudSettings } from '../components/ReadAloudSettings';
import { SettingsSection } from '../components/SettingsSection';
import { UpdateRow } from '../components/UpdateRow';
import { resolveSpeechVoice, speechVoiceChoices } from '../../lib/speech';
import type { StorageReport } from '../../lib/storageHealth';
import { bucketLine, formatGbp, formatUsd, monthTokensLine, rateNote, type UsageBucketView } from '../../lib/usageView';
import { summarizeWeek } from '../../lib/weeklyReview';
import type { InterestSet } from '../interests';
import { useAutoBackup } from '../useAutoBackup';
import type { ReadingSignals, SemanticFeedbackItem, SemanticSummary, SourceItem, TabId, UsageStats } from '../types';
import { useSettingsScreen } from './useSettingsScreen';

interface SettingsScreenProps {
  autoBackup: ReturnType<typeof useAutoBackup>;
  sources: SourceItem[];
  showDigestSettings: boolean;
  setShowDigestSettings: Dispatch<SetStateAction<boolean>>;
  pendingReset: boolean;
  setPendingReset: Dispatch<SetStateAction<boolean>>;
  restoreError: string | null;
  restoreInputRef: RefObject<HTMLInputElement | null>;
  storageReport: StorageReport | null;
  usageStats: UsageStats | null;
  showToast: (message: string, actionLabel?: string, onAction?: () => void, actionIcon?: ComponentType<{ className?: string }>) => void;
  setActiveTab: (tab: TabId) => void;
  lastTabBeforeSettingsRef: RefObject<'today' | 'saved' | 'sources' | 'feeds' | 'desk'>;
  tabLabels: Record<'today' | 'saved' | 'sources' | 'feeds' | 'desk', string>;
  aiProvider: string;
  setAiProvider: Dispatch<SetStateAction<string>>;
  aiModel: string;
  setAiModel: Dispatch<SetStateAction<string>>;
  aiBaseUrl: string;
  setAiBaseUrl: Dispatch<SetStateAction<string>>;
  customApiKey: string;
  setCustomApiKey: Dispatch<SetStateAction<string>>;
  embeddingProvider: string;
  setEmbeddingProvider: Dispatch<SetStateAction<string>>;
  embeddingApiKey: string;
  setEmbeddingApiKey: Dispatch<SetStateAction<string>>;
  embeddingBaseUrl: string;
  setEmbeddingBaseUrl: Dispatch<SetStateAction<string>>;
  embeddingModel: string;
  setEmbeddingModel: Dispatch<SetStateAction<string>>;
  embeddingKeyMatchesChatProvider: boolean;
  serverGeminiAvailable: boolean;
  serverEditionProvider: string;
  serverMatchingProvider: string;
  semanticServiceReady: boolean;
  semanticSummary: SemanticSummary | null;
  serendipityDial: number;
  setSerendipityDial: Dispatch<SetStateAction<number>>;
  itemCount: number;
  setItemCount: Dispatch<SetStateAction<number>>;
  interests: InterestSet;
  setInterests: Dispatch<SetStateAction<InterestSet>>;
  interestSuggestions: string[];
  signals: ReadingSignals;
  setSignals: Dispatch<SetStateAction<ReadingSignals>>;
  semanticFeedback: SemanticFeedbackItem[];
  setSemanticFeedback: Dispatch<SetStateAction<SemanticFeedbackItem[]>>;
  hasReadingProfile: boolean;
  speechRate: number;
  setSpeechRate: Dispatch<SetStateAction<number>>;
  speechVoiceUri: string;
  setSpeechVoiceUri: Dispatch<SetStateAction<string>>;
  speechVoiceOptions: ReturnType<typeof speechVoiceChoices>;
  automaticSpeechVoice: ReturnType<typeof resolveSpeechVoice>;
  jamiePremiumSpeechVoice: ReturnType<typeof resolveSpeechVoice>;
  loadingDigest: boolean;
  setRebuildTick: Dispatch<SetStateAction<number>>;
  checkStartupServices: () => void;
  startupApiStatus: 'checking' | 'healthy' | 'issue';
  startupApiMessage: string;
  showWeeklyReviewModal: boolean;
  setShowWeeklyReviewModal: Dispatch<SetStateAction<boolean>>;
  weeklyRecent: ReturnType<typeof summarizeWeek>['recent'];
  totalWeeklyMinutes: number;
  topWeeklyTopic: string | null;
  freeStorageSpace: () => void;
  generateDigest: (options?: { fresh?: boolean }) => Promise<void>;
  resetAllSources: () => void;
  resetReadingPreferences: () => void;
  factoryReset: () => void;
  handleExportBackup: () => Promise<void>;
  handleRestoreBackup: (file: File) => Promise<void>;
  handlePreviewSpeech: () => void;
  openSetupWizard: () => void;
  handleExternalClick: (event: MouseEvent<HTMLAnchorElement>, url?: string | null) => boolean;
  formatBytes: (bytes: number) => string;
}

// The settings page: preferences, provider keys, usage and the library actions. The preferences
// themselves belong to the app, because the digest engine reads them too; the page owns only the
// debugging flag and the dose it shows.
export function SettingsScreen({
  showDigestSettings,
  setShowDigestSettings,
  pendingReset,
  setPendingReset,
  restoreError,
  restoreInputRef,
  storageReport,
  usageStats,
  showToast,
  setActiveTab,
  lastTabBeforeSettingsRef,
  tabLabels,
  aiProvider,
  setAiProvider,
  aiModel,
  setAiModel,
  aiBaseUrl,
  setAiBaseUrl,
  customApiKey,
  setCustomApiKey,
  embeddingProvider,
  setEmbeddingProvider,
  embeddingApiKey,
  setEmbeddingApiKey,
  embeddingBaseUrl,
  setEmbeddingBaseUrl,
  embeddingModel,
  setEmbeddingModel,
  embeddingKeyMatchesChatProvider,
  serverGeminiAvailable,
  serverEditionProvider,
  serverMatchingProvider,
  semanticServiceReady,
  semanticSummary,
  serendipityDial,
  setSerendipityDial,
  itemCount,
  setItemCount,
  interests,
  setInterests,
  interestSuggestions,
  signals,
  setSignals,
  autoBackup,
  sources,
  semanticFeedback,
  setSemanticFeedback,
  hasReadingProfile,
  speechRate,
  setSpeechRate,
  speechVoiceUri,
  setSpeechVoiceUri,
  speechVoiceOptions,
  automaticSpeechVoice,
  jamiePremiumSpeechVoice,
  loadingDigest,
  setRebuildTick,
  checkStartupServices,
  startupApiStatus,
  startupApiMessage,
  showWeeklyReviewModal,
  setShowWeeklyReviewModal,
  weeklyRecent,
  totalWeeklyMinutes,
  topWeeklyTopic,
  freeStorageSpace,
  generateDigest,
  resetAllSources,
  resetReadingPreferences,
  factoryReset,
  handleExportBackup,
  handleRestoreBackup,
  handlePreviewSpeech,
  openSetupWizard,
  handleExternalClick,
  formatBytes,
}: SettingsScreenProps) {
  const { showDiagnostics, currentDose } = useSettingsScreen(itemCount);
  return (
<div className="-mt-6 sm:-mt-8 no-sideways paper-panels flex flex-col gap-4 animate-fade-in">
  <div className="flex items-start justify-between gap-3 paper-rule-bottom pb-4">
    <div>
      <h2 className="font-serif text-[1.6rem] font-semibold leading-tight text-ink">Settings</h2>
      <p className="mt-1 text-[12px] text-ink-muted">Preferences &amp; library</p>
    </div>
    <button
      type="button"
      onClick={() => setActiveTab(lastTabBeforeSettingsRef.current)}
      className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-[12px] font-medium text-[#3f3a33] transition hover:text-ink"
    >
      <ArrowLeft className="w-3.5 h-3.5" />
      <span>Back to {tabLabels[lastTabBeforeSettingsRef.current]}</span>
    </button>
  </div>


  <SettingsSection
    icon={<Sliders className="w-4 h-4" />}
    title="Today’s edition"
    meta={`${currentDose.label}, ${itemCount} stories`}
  >
    <p className="text-xs leading-relaxed text-ink-muted">
      Choose the size and focus of the edition the News Curator builds for you.
    </p>
    <button
      type="button"
      onClick={() => setShowDigestSettings(true)}
      aria-haspopup="dialog"
      aria-expanded={showDigestSettings}
      className="inline-flex min-h-11 items-center rounded-xl border border-rule px-3.5 text-xs font-semibold text-[#3f3a33] transition hover:border-ink hover:text-ink"
    >
      Edit edition preferences
    </button>
  </SettingsSection>

  {/* Weekly Reading Activity Summary in Settings */}
  <SettingsSection
    icon={<BarChart3 className="w-4 h-4" />}
    title="Weekly retrospective"
    meta={`${totalWeeklyMinutes}m, ${weeklyRecent.length} ${weeklyRecent.length === 1 ? 'article' : 'articles'}`}
  >
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span className="text-xs text-ink-muted">Past 7 days</span>
      <button
        type="button"
        onClick={() => setShowWeeklyReviewModal(true)}
        className="px-3.5 py-1.5 rounded-xl bg-ink/10 border border-rule text-ink hover:bg-ink/10 transition text-xs font-semibold flex items-center gap-1.5 cursor-pointer min-h-11"
      >
        <span>Open full review</span>
        <ArrowRight className="w-3 h-3" />
      </button>
    </div>

    <div className="grid grid-cols-3 gap-3">
      <div className="p-3 rounded-xl bg-[#e9e1cf] border border-[#ddd2bc] text-center">
        <span className="text-xs text-ink-muted block mb-0.5">Time spent</span>
        <span className="text-base font-bold text-ink">{totalWeeklyMinutes}m</span>
      </div>
      <div className="p-3 rounded-xl bg-[#e9e1cf] border border-[#ddd2bc] text-center">
        <span className="text-xs text-ink-muted block mb-0.5">Finished</span>
        <span className="text-base font-bold text-ink">{weeklyRecent.length}</span>
      </div>
      <div className="p-3 rounded-xl bg-[#e9e1cf] border border-[#ddd2bc] text-center truncate">
        <span className="text-xs text-ink-muted block mb-0.5">Focus</span>
        <span className="text-xs font-bold text-ink block leading-tight whitespace-normal">{topWeeklyTopic}</span>
      </div>
    </div>
  </SettingsSection>

  {/* The provider-spend warning is not plumbing: it stays visible without the debug flag. */}
  {usageStats?.spendAlert && (
    usageStats.spendAlert.over ? (
      <div role="alert" className="rounded-xl border border-[#8a5a24]/60 bg-[#f7ead8] p-4">
        <div className="flex items-start gap-3">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#8a5a24]" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">Provider spend passed the limit</p>
            <p className="mt-0.5 text-xs leading-relaxed text-[#3f3a33]">{usageStats.spendAlert.message}</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              Analysis and edition requests keep spending against the provider key. Lower the usage or
              raise the limit.
            </p>
          </div>
        </div>
      </div>
    ) : (
      <p className="text-xs leading-relaxed text-ink-muted">{usageStats.spendAlert.message}</p>
    )
  )}

  {/* Server-side request tally: plumbing, and only shown with the debug flag on */}
  {showDiagnostics && (
  <details className="group space-y-4 border border-[#d3c7ae] bg-[#efe8d6] p-5 open:border-[#b9ad97]">
    <summary className="flex items-start justify-between gap-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
      <div>
        <h3 className="text-sm font-semibold text-[#3f3a33] flex items-center gap-2">
          <Activity className="w-4 h-4 text-ink" />
          <span>Server activity</span>
          <ChevronDown className="w-3.5 h-3.5 text-ink-muted transition-transform group-open:rotate-180" />
        </h3>
        <p className="text-xs text-ink-muted mt-0.5">
          Every request the News Curator has made, counted on the server. Kept for {usageStats?.retentionDays ?? 120} days. Open for the tally and cost estimate.
        </p>
      </div>
    </summary>

    <div className="space-y-2">
      {([
        ['Today', usageStats?.today],
        ['Last 7 days', usageStats?.week],
        ['Last 30 days', usageStats?.month],
      ] as Array<[string, UsageBucketView | undefined]>).map(([label, bucket]) => (
        <div key={label} className="p-3 rounded-xl bg-[#e9e1cf] border border-[#ddd2bc] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#3f3a33]">{label}</div>
            <div className="text-xs text-ink-muted mt-0.5 break-words">
              {bucketLine(bucket)}
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-sm font-semibold text-ink">
              {bucket ? `£${formatGbp(bucket.gbp)}` : '—'}
            </div>
            <div className="text-xs text-ink-muted">
              {bucket ? `$${formatUsd(bucket.usd)}` : ''}
            </div>
          </div>
        </div>
      ))}
    </div>

    {monthTokensLine(usageStats?.month) && (
      <p className="text-xs text-ink-muted">{monthTokensLine(usageStats?.month)}</p>
    )}

    <p className="text-xs text-ink-muted leading-relaxed">
      {rateNote({ rates: usageStats?.rates, usdPerGbp: usageStats?.usdPerGbp, peakNow: usageStats?.peakNow })}
    </p>

    <p className="text-xs text-ink-muted">
      Counted inside the server container, so it survives app restarts but starts fresh on a redeploy.
    </p>
  </details>
  )}

  <details id="advanced-configuration" className="order-10 group border border-[#d3c7ae] bg-[#efe8d6] open:border-[#b9ad97]">
    <summary className="flex cursor-pointer list-none items-start gap-2.5 px-5 py-4 [&::-webkit-details-marker]:hidden">
      <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
      <span className="min-w-0 flex-1">
        <span className="block font-serif text-[1.05rem] font-semibold leading-tight text-ink [overflow-wrap:break-word]">Advanced configuration</span>
        <span className="mt-1 block text-xs leading-snug text-ink-muted [overflow-wrap:break-word]">AI, models, embeddings &amp; reading aloud</span>
      </span>
      <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted transition-transform group-open:rotate-180" />
    </summary>
    <div className="space-y-4 px-5 pb-5">
  <ReadAloudSettings
    rate={speechRate}
    onRateChange={setSpeechRate}
    deviceVoiceUri={speechVoiceUri}
    onDeviceVoiceChange={setSpeechVoiceUri}
    deviceVoices={speechVoiceOptions}
    automaticVoice={automaticSpeechVoice}
    jamieVoice={jamiePremiumSpeechVoice}
    onPreview={handlePreviewSpeech}
  />

  {/* Provider-configurable AI services */}
  <SettingsSection
    id="provider-settings"
    icon={<Sparkles className="w-4 h-4" />}
    title="Connect an AI service"
    meta="Optional"
  >
    <div
      role={startupApiStatus === 'issue' ? 'alert' : 'status'}
      aria-live={startupApiStatus === 'issue' ? 'assertive' : 'polite'}
      className={`rounded-xl border px-3 py-2 text-xs leading-relaxed space-y-1 ${
        startupApiStatus === 'issue'
          ? 'border-rule bg-[#ece4d1] text-ink'
          : startupApiStatus === 'healthy'
            ? 'border-ink bg-[#ece4d1] text-ink'
            : 'border-[#ddd2bc] bg-[#e9e1cf] text-[#3f3a33]'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="font-semibold flex items-center gap-2">
          <span className={`w-2 h-2 rounded-full shrink-0 ${
            startupApiStatus === 'issue' ? 'bg-ink' : startupApiStatus === 'healthy' ? 'bg-ink' : 'bg-[#a39a8c] animate-pulse'
          }`} />
          {startupApiStatus === 'checking' ? 'Checking server and APIs' : startupApiStatus === 'healthy' ? 'Server and API check passed' : 'Server or API needs attention'}
        </span>
        <button
          type="button"
          onClick={() => void checkStartupServices()}
          disabled={startupApiStatus === 'checking'}
          className="inline-flex min-h-11 shrink-0 items-center underline underline-offset-2 disabled:opacity-50"
        >
          {startupApiStatus === 'checking' ? 'Checking…' : 'Check again'}
        </button>
      </div>
      <p>{startupApiMessage}</p>
      <p className="text-xs opacity-75">A check sends one small request to your provider and may incur a charge.</p>
    </div>

    {/* Edition writing: the provider that writes the edition copy */}
    <div className="space-y-3 rounded-2xl border border-[#d3c7ae] bg-[#e9e1cf] p-4">
      <h4 className="text-[12px] font-semibold text-[#3f3a33]">Edition writing</h4>

      {(() => {
        const chatKey = customApiKey.trim();
        // The deployment spends its own edition key when this device brought none and the
        // provider is the one the deployment offers.
        const usesServerEdition = !chatKey && Boolean(serverEditionProvider)
          && aiProvider === startingAiProvider(null, serverEditionProvider);
        const hasChatKey = Boolean(chatKey) || usesServerEdition;
        const providerConfigured = aiProvider !== 'openai-compatible' || Boolean(aiBaseUrl.trim() && aiModel.trim());
        const masked = chatKey ? `••••${chatKey.slice(-4)}` : '';

        let heading = 'API key not active';
        let detail = 'No key saved — editions use the built-in engine.';
        let tone = 'border-rule bg-[#ece4d1] text-ink';

        if (aiProvider === 'deterministic') {
          heading = 'Built-in engine';
          detail = 'No API key in use. Nothing is sent to an external service.';
          tone = 'border-[#ddd2bc] bg-[#e9e1cf] text-[#3f3a33]';
        } else if (!hasChatKey) {
          heading = 'API key not active';
          detail = 'No key saved yet — the built-in engine keeps writing your edition.';
        } else if (!providerConfigured) {
          heading = 'API key saved, provider incomplete';
          detail = `The key (${masked || 'server'}) is stored, but the provider URL and model are missing.`;
        } else {
          heading = 'API key active';
          detail = usesServerEdition
            ? `Using the server’s key for editions (${serviceNameForProvider(serverEditionProvider)}).`
            : `Key saved in this browser (${masked}), sent only with your requests.`;
          tone = 'border-ink bg-[#ece4d1] text-ink';
        }

        return (
          <div className={`rounded-xl border px-3 py-2 text-xs leading-relaxed ${tone}`}>
            <span className="font-semibold">{heading}.</span> {detail}
          </div>
        );
      })()}

      <div>
        <label htmlFor="digest-writing-service" className="block text-xs font-medium text-[#3f3a33] mb-1.5">Service</label>
        <select
          id="digest-writing-service"
          value={writingChoice(aiProvider, aiBaseUrl)}
          onChange={e => {
            const choice = e.target.value;
            setAiProvider(choice === 'deepseek' ? 'openai-compatible' : choice);
            if (choice === 'deepseek') {
              setAiBaseUrl(DEEPSEEK_PRESET.url);
              setAiModel(DEEPSEEK_PRESET.model);
            }
          }}
          className="w-full bg-paper border border-[#ddd2bc] rounded-xl px-3 py-2 min-h-11 text-xs text-[#3f3a33] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8a5a24]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-paper focus:border-[#8a5a24] cursor-pointer"
        >
          <option value="deterministic">Built-in (no external AI)</option>
          <option value="deepseek">DeepSeek</option>
          <option value="openai-compatible">OpenAI or compatible service</option>
          <option value="anthropic">Anthropic</option>
          <option value="gemini">Google Gemini</option>
        </select>
        {aiProvider === 'deterministic' && (
          <p className="text-xs text-[#3f3a33] mt-1">Built-in is on. Choose a service, such as DeepSeek, to add a key and use its model.</p>
        )}
      </div>

      {aiProvider === 'openai-compatible' && (
        <div>
          <label htmlFor="digest-provider-url" className="block text-xs font-medium text-[#3f3a33] mb-1.5">Provider URL</label>
          <input
            id="digest-provider-url"
            name="digest-provider-url"
            autoComplete="off"
            spellCheck={false}
            type="url"
            value={aiBaseUrl}
            onChange={e => setAiBaseUrl(e.target.value)}
            placeholder="https://api.openai.com/v1"
            className="w-full bg-paper border border-[#ddd2bc] rounded-xl px-3 py-2 min-h-11 text-xs text-[#3f3a33] font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8a5a24]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-paper focus:border-[#8a5a24]"
          />
          <p className="text-xs text-[#3f3a33] mt-1">Pick a provider below, or paste your own HTTPS API URL.</p>
          <div className="mt-2">
            <PresetChips
              presets={CHAT_PROVIDER_PRESETS}
              value={aiBaseUrl}
              label="Popular edition writing providers"
              onPick={preset => {
                setAiBaseUrl(preset.url);
                setAiModel(current => (!current.trim() || PRESET_DEFAULT_MODELS.has(current.trim()) ? preset.model : current));
              }}
            />
          </div>
        </div>
      )}

      <ModelField
        label="Model name"
        value={aiModel}
        onChange={setAiModel}
        placeholder={aiProvider === 'openai-compatible' ? 'e.g. gpt-4o-mini or provider model ID' : aiProvider === 'anthropic' ? 'e.g. claude-3-5-sonnet-20241022' : aiProvider === 'gemini' ? 'e.g. gemini-2.5-flash' : 'e.g. deepseek-flash'}
        provider={aiProvider}
        apiKey={customApiKey}
        baseUrl={aiBaseUrl}
        kind="chat"
      />

      {aiProvider !== 'deterministic' && (
        <>
          <div>
            <label htmlFor="digest-provider-key" className="block text-xs font-medium text-[#3f3a33] mb-1.5">Provider API key</label>
            <div className="relative">
              <input
                id="digest-provider-key"
                name="digest-provider-key"
                autoComplete="off"
                spellCheck={false}
                type="password"
                value={customApiKey}
                onChange={e => setCustomApiKey(e.target.value)}
                placeholder="Your provider API key"
                className="w-full min-h-11 bg-paper border border-[#ddd2bc] rounded-xl px-3 pr-12 py-2 text-xs text-[#3f3a33] font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8a5a24]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-paper focus:border-[#8a5a24]"
              />
              {/* A saved key is long and dots are hard to delete one by one, so it clears in one press. */}
              {customApiKey && (
                <button
                  type="button"
                  onClick={() => setCustomApiKey('')}
                  aria-label="Clear provider API key"
                  title="Clear"
                  className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8a5a24]/50"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <p className="text-xs text-[#3f3a33] mt-1">Stored in this browser, then forwarded only to your provider.</p>
          </div>

          <ProviderTestButton
            kind="chat"
            provider={aiProvider}
            apiKey={customApiKey}
            baseUrl={aiBaseUrl}
            model={aiModel}
            disabled={loadingDigest}
          />
        </>
      )}

      <button
        type="button"
        onClick={() => {
          generateDigest({ fresh: true });
          showToast('Writing service applied — refreshing your edition');
        }}
        disabled={loadingDigest}
        className="w-full min-h-11 px-4 py-2 text-xs font-semibold rounded-xl bg-ink/10 border border-rule text-ink hover:bg-ink/10 transition disabled:opacity-50"
      >
        Save &amp; rebuild today’s edition
      </button>
    </div>

    {/* Deeper matching: optional embeddings that sharpen ranking, configured apart */}
    <div className="space-y-3 rounded-2xl border border-[#d3c7ae] bg-[#e9e1cf] p-4">
      <h4 className="text-[12px] font-semibold text-[#3f3a33]">Deeper matching</h4>

      <div>
        <label htmlFor="topic-matching-service" className="block text-xs font-medium text-[#3f3a33] mb-1.5">Service</label>
        <select
          id="topic-matching-service"
          value={embeddingProvider}
          onChange={e => {
            const nextProvider = e.target.value;
            setEmbeddingProvider(nextProvider);
            setEmbeddingModel(current => {
              if (current === 'text-embedding-3-small' || current === 'gemini-embedding-001') {
                return nextProvider === 'gemini' ? 'gemini-embedding-001' : 'text-embedding-3-small';
              }
              return current;
            });
          }}
          className="w-full bg-paper border border-[#ddd2bc] rounded-xl px-3 py-2 min-h-11 text-xs text-[#3f3a33] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8a5a24]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-paper focus:border-[#8a5a24] cursor-pointer"
        >
          <option value="openai-compatible">
            {`OpenAI or compatible service${(embeddingApiKey.trim() || (embeddingKeyMatchesChatProvider && customApiKey.trim()) || serverMatchingProvider === 'openai') ? '' : ' (needs a key)'}`}
          </option>
          <option value="gemini">
            {`Google Gemini${(embeddingApiKey.trim() || (embeddingKeyMatchesChatProvider && customApiKey.trim()) || serverGeminiAvailable || serverMatchingProvider === 'gemini') ? '' : ' (needs a key)'}`}
          </option>
          <option value="none">Off — use built-in matching</option>
        </select>
        <p className="text-xs text-[#3f3a33] mt-1">Matches by meaning, not just shared words.</p>
        {(() => {
          const hasEmbeddingKey = Boolean(embeddingApiKey.trim() || (embeddingKeyMatchesChatProvider && customApiKey.trim()));
          const hasEmbeddingBase = Boolean(embeddingBaseUrl.trim() || (embeddingKeyMatchesChatProvider && aiBaseUrl.trim()));
          // The deployment spends its own matching key when this device brought none and the
          // service is the one the deployment offers for matching.
          const usesServerMatching = !hasEmbeddingKey && Boolean(serverMatchingProvider)
            && embeddingProvider === startingAiProvider(null, serverMatchingProvider);
          const embeddingActive =
            embeddingProvider === 'gemini'
              ? Boolean(hasEmbeddingKey || serverGeminiAvailable || usesServerMatching)
              : embeddingProvider === 'openai-compatible'
                ? Boolean((hasEmbeddingKey && hasEmbeddingBase) || usesServerMatching)
                : false;
          const serviceName = embeddingProvider === 'gemini' ? 'Google Gemini' : 'OpenAI-compatible service';
          return (
            <p className="text-xs mt-1 font-medium text-ink">
              {embeddingProvider === 'none'
                ? 'Currently matching with: Built-in engine (no key needed).'
                : embeddingActive
                  ? `Currently matching with: ${serviceName}${usesServerMatching
                    ? ` — the server’s ${serviceNameForProvider(serverMatchingProvider)} key`
                    : ''}.`
                  : `Currently matching with: Built-in engine — ${serviceName} has no working key yet.`}
            </p>
          );
        })()}
      </div>

      {embeddingProvider === 'openai-compatible' && (
        <>
          <div>
            <label htmlFor="matching-provider-url" className="block text-xs font-medium text-[#3f3a33] mb-1.5">Provider URL</label>
            <input
              id="matching-provider-url"
              name="matching-provider-url"
              autoComplete="off"
              spellCheck={false}
              type="url"
              value={embeddingBaseUrl}
              onChange={e => setEmbeddingBaseUrl(e.target.value)}
              placeholder="https://api.openai.com/v1"
              className="w-full bg-paper border border-[#ddd2bc] rounded-xl px-3 py-2 min-h-11 text-xs text-[#3f3a33] font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8a5a24]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-paper focus:border-[#8a5a24]"
            />
            <p className="text-xs text-[#3f3a33] mt-1">Pick a provider below, or paste your own HTTPS API URL.</p>
            <div className="mt-2">
              <PresetChips
                presets={MATCHING_PROVIDER_PRESETS}
                value={embeddingBaseUrl}
                label="Popular matching providers"
                onPick={preset => {
                  setEmbeddingBaseUrl(preset.url);
                  setEmbeddingModel(current => (
                    !current.trim() || PRESET_DEFAULT_MODELS.has(current.trim()) ? preset.model : current
                  ));
                }}
              />
            </div>
          </div>
          <ModelField
            label="Matching model name"
            value={embeddingModel}
            onChange={setEmbeddingModel}
            placeholder="text-embedding-3-small"
            provider={embeddingProvider}
            apiKey={embeddingApiKey || (embeddingKeyMatchesChatProvider ? customApiKey : '')}
            baseUrl={embeddingBaseUrl || (embeddingKeyMatchesChatProvider ? aiBaseUrl : '')}
            kind="embedding"
          />
        </>
      )}

      {embeddingProvider === 'gemini' && (
        <div>
          <label htmlFor="matching-model-name" className="block text-xs font-medium text-[#3f3a33] mb-1.5">Matching model name</label>
          <input
            id="matching-model-name"
            name="matching-model-name"
            autoComplete="off"
            spellCheck={false}
            type="text"
            value={embeddingModel}
            onChange={e => setEmbeddingModel(e.target.value)}
            placeholder="gemini-embedding-001"
            className="w-full bg-paper border border-[#ddd2bc] rounded-xl px-3 py-2 min-h-11 text-xs text-[#3f3a33] font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8a5a24]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-paper focus:border-[#8a5a24]"
          />
        </div>
      )}

      {embeddingProvider !== 'none' && (
        <div>
          <label htmlFor="matching-provider-key" className="block text-xs font-medium text-[#3f3a33] mb-1.5">Provider API key (optional)</label>
          <div className="relative">
            <input
              id="matching-provider-key"
              name="matching-provider-key"
              autoComplete="off"
              spellCheck={false}
              type="password"
              value={embeddingApiKey}
              onChange={e => setEmbeddingApiKey(e.target.value)}
              placeholder="Optional — blank reuses the chat key"
              className="w-full min-h-11 bg-paper border border-[#ddd2bc] rounded-xl px-3 pr-12 py-2 text-xs text-[#3f3a33] font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8a5a24]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-paper focus:border-[#8a5a24]"
            />
            {embeddingApiKey && (
              <button
                type="button"
                onClick={() => setEmbeddingApiKey('')}
                aria-label="Clear matching API key"
                title="Clear"
                className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8a5a24]/50"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <p className="text-xs text-[#3f3a33] mt-1">Stored in this browser. HTTPS only.</p>
        </div>
      )}

      {embeddingProvider !== 'none' && (
        <ProviderTestButton
          kind="embedding"
          provider={embeddingProvider}
          apiKey={embeddingApiKey || (embeddingKeyMatchesChatProvider ? customApiKey : '')}
          baseUrl={embeddingBaseUrl || (embeddingKeyMatchesChatProvider ? aiBaseUrl : '')}
          model={embeddingModel}
          disabled={loadingDigest}
        />
      )}

      {embeddingProvider !== 'none' && (
        <button
          type="button"
          onClick={() => {
            generateDigest({ fresh: true });
            showToast('Matching service applied — re-ranking your edition');
          }}
          disabled={loadingDigest}
          className="w-full min-h-11 px-4 py-2 text-xs font-semibold rounded-xl bg-ink/10 border border-rule text-ink hover:bg-ink/10 transition disabled:opacity-50"
        >
          Save &amp; re-rank today’s stories
        </button>
      )}
    </div>
  </SettingsSection>
    </div>
  </details>

  {/* Browser-local semantic reading profile */}
  <SettingsSection
    icon={<Sliders className="w-4 h-4" />}
    title="Your reading preferences"
    meta={`${semanticFeedback.length}/40 votes`}
  >
    {/* How each edition is built: the same two controls that sit behind the pill on
        Today, gathered here where a reader looks for a preference rather than a view. */}
    <div className="space-y-4 rounded-2xl border border-[#d3c7ae] bg-[#e9e1cf] p-4">
      <div>
        <span className="block text-xs font-medium text-[#3f3a33] mb-2">Stories per edition</span>
        <DoseRow ariaLabel={'Stories per edition in settings'} itemCount={itemCount} onPick={setItemCount} />
      </div>
      <div>
        <label htmlFor="serendipity-slider-settings" className="flex items-baseline justify-between text-xs font-medium text-[#3f3a33]">
          <span>Serendipity</span>
          <span className="font-semibold text-ink tabular-nums">{serendipityDial}%</span>
        </label>
        <input
          id="serendipity-slider-settings"
          type="range"
          min="0"
          max="100"
          value={serendipityDial}
          onChange={event => setSerendipityDial(Number(event.target.value))}
          aria-valuetext={`${serendipityDial}% outside your usual interests`}
          className="mt-2 min-h-11 w-full accent-[#8a5a24] cursor-pointer"
        />
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">{loadingDigest ? 'Rebuilding your edition…' : 'of the edition comes from outside your usual interests'}</p>
      </div>
    </div>

    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs text-ink-muted">
        {semanticFeedback.filter(item => item.vote === 'like').length} liked, {semanticFeedback.filter(item => item.vote === 'dislike').length} disliked
      </p>
      {(semanticFeedback.length > 0 || signals.moreIds.length > 0 || signals.lessIds.length > 0) && (
        <button
          type="button"
          onClick={() => {
            if (!pendingReset) {
              setPendingReset(true);
              showToast('Tap Reset again to confirm — this clears your votes and signals');
              return;
            }
            setPendingReset(false);
            setSemanticFeedback([]);
            setSignals({ moreTopics: [], lessTopics: [], moreIds: [], lessIds: [], more: [], less: [] });
            // Rebuild after the cleared state has landed, so the request carries the
            // emptied profile rather than the votes it just removed.
            setRebuildTick(tick => tick + 1);
            showToast('Reading preferences reset');
          }}
          className={`text-xs transition shrink-0 ${
            pendingReset
              ? 'text-ink font-semibold'
              : 'text-ink-muted hover:text-ink'
          }`}
        >
          {pendingReset ? 'Tap again to confirm reset' : 'Reset profile'}
        </button>
      )}
    </div>

    <button
      type="button"
      onClick={openSetupWizard}
      className="w-full min-h-11 px-3 py-2 rounded-xl bg-[#e9e1cf] border border-[#ddd2bc] text-xs font-medium text-ink hover:border-ink hover:text-ink transition flex items-center justify-center gap-1.5"
    >
      <GraduationCap className="w-3.5 h-3.5" />
      <span>{semanticFeedback.length > 0 ? 'Teach the News Curator with more articles' : 'Teach the News Curator with articles'}</span>
    </button>

    <div className="p-3 rounded-xl bg-[#e9e1cf] border border-[#ddd2bc] text-xs text-[#3f3a33]">
      <div className="flex items-center gap-2 font-medium">
        <span className="w-2 h-2 rounded-full bg-ink" />
        {embeddingProvider === 'none'
          ? 'Built-in topic matching is active'
          : semanticServiceReady
            ? `Built-in matching + ${embeddingProvider === 'gemini' ? 'Google Gemini' : 'external'} topic matching`
            : 'Built-in matching — add a service key for richer matching'}
      </div>
      {semanticSummary && (
        <p className="text-xs text-ink-muted mt-2">
          Last edition, {semanticSummary.feedbackExamples} vote example{semanticSummary.feedbackExamples === 1 ? '' : 's'},{' '}
          {semanticSummary.providerVectors > 0
            ? `${semanticSummary.providerVectors} AI-matched stories`
            : 'built-in matching only'},{' '}
          {semanticSummary.deprioritized} down-ranked
        </p>
      )}
      {semanticSummary?.matchingReason && (
        <p className="text-xs text-[#3f3a33] mt-1">
          Matching used the built-in engine: {semanticSummary.matchingReason}
        </p>
      )}
      <details className="mt-2 text-xs text-ink-muted">
        <summary className="cursor-pointer font-medium text-[#3f3a33]">What happens to my data?</summary>
        <p className="mt-2 leading-relaxed">
          Votes and excerpts stay in this browser and are sent to the News Curator's server for ranking. External
          matching also sends them to your provider; nothing is stored in a database.
        </p>
      </details>
    </div>
  </SettingsSection>

  {/* Declared interests: nudges for the ranking, never a filter */}
  <SettingsSection
    icon={<Tags className="w-4 h-4" />}
    title="Interests"
    meta={interests.more.length || interests.less.length
      ? `${interests.more.length} more, ${interests.less.length} less`
      : 'None yet'}
  >
    <InterestsEditor
      value={interests}
      suggestions={interestSuggestions}
      onChange={setInterests}
    />
  </SettingsSection>

  <details className="order-last group border border-[#d3c7ae] bg-[#efe8d6] open:border-[#b9ad97]">
    <summary className="flex cursor-pointer list-none items-start gap-2.5 px-5 py-4 [&::-webkit-details-marker]:hidden">
      <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
      <span className="min-w-0 flex-1">
        <span className="block font-serif text-[1.05rem] font-semibold leading-tight text-ink [overflow-wrap:break-word]">Library &amp; app controls</span>
        <span className="mt-1 block text-xs leading-snug text-ink-muted [overflow-wrap:break-word]">Backups, storage &amp; reset</span>
      </span>
      <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted transition-transform group-open:rotate-180" />
    </summary>
    <div className="space-y-4 px-5 pb-5">
  {/* The library, in and out, and what the browser holds of it. Storage used to be a second
      section beside this one, both reading the same size, so the two were indistinguishable.
      Export sits beside the way back in: a copy nobody can restore is not a backup. */}
  <SettingsSection
    icon={<HardDrive className="w-4 h-4" />}
    title="Your library"
    meta={storageReport ? formatBytes(storageReport.totalBytes) : 'In this browser'}
  >
    <p className="text-xs leading-relaxed text-ink-muted">
      Everything the News Curator knows about your reading lives in this browser: the votes that shape
      the ranking, your saved pieces and your reading history. Keep a copy, and you can bring
      it back on another device or after clearing this one. In Chrome or Edge, the first export
      asks where to keep backups and later exports open in that folder.
    </p>
    <div className="mt-3 flex flex-wrap gap-2">
      <button
        type="button"
        onClick={() => void handleExportBackup()}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#d3c7ae] px-3.5 text-xs font-medium text-[#3f3a33] transition hover:border-ink hover:text-ink"
      >
        Export a copy
      </button>
      <button
        type="button"
        onClick={() => restoreInputRef.current?.click()}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#d3c7ae] px-3.5 text-xs font-medium text-[#3f3a33] transition hover:border-ink hover:text-ink"
      >
        Restore from a backup
      </button>
      <input
        ref={restoreInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void handleRestoreBackup(file);
        }}
      />
    </div>
    {restoreError && (
      <p role="alert" className="mt-2 text-xs leading-relaxed text-ink">{restoreError}</p>
    )}

    {/* A copy the reader does not have to remember to make: one file they choose,
        rewritten in place whenever settings or the library change. */}
    <div className="mt-5 space-y-2 paper-rule pt-4">
      <h4 className="text-[12px] font-semibold text-ink-muted">Automatic backup</h4>
      {!autoBackup.state.supported ? (
        <p className="text-xs leading-relaxed text-ink-muted">
          This browser cannot keep a backup file up to date, so Export a copy saves one when
          you tap it — where you choose, where the browser asks.
          To keep a file on this computer up to date by itself, open the News Curator in Chrome or Edge.
        </p>
      ) : !autoBackup.state.fileName ? (
        <>
          <p className="text-xs leading-relaxed text-ink-muted">
            Choose a file on this computer — your Documents folder, or wherever you keep
            backups — and the News Curator rewrites it as your settings and library change. It holds
            everything Export a copy would, including any API keys you entered, so keep it
            somewhere private.
          </p>
          <button
            type="button"
            onClick={() => void autoBackup.chooseFile()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#d3c7ae] px-3.5 text-xs font-medium text-[#3f3a33] transition hover:border-ink hover:text-ink"
          >
            Back up to a file…
          </button>
        </>
      ) : (
        <>
          <p role="status" className="text-xs leading-relaxed text-ink-muted">
            The News Curator keeps{' '}
            <span className="font-medium text-[#3f3a33] [overflow-wrap:break-word]">{autoBackup.state.fileName}</span>{' '}
            up to date.
            {autoBackup.state.saving
              ? ' Writing…'
              : autoBackup.state.lastSavedAt
                ? ` Last written ${new Date(autoBackup.state.lastSavedAt).toLocaleString()}.`
                : ' Nothing written yet.'}
          </p>
          {autoBackup.state.needsPermission && (
            <p className="text-xs leading-relaxed text-ink-muted">
              This browser asks for access again when the News Curator is reopened. Reconnect to carry
              on updating the file.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {autoBackup.state.needsPermission ? (
              <button
                type="button"
                onClick={() => void autoBackup.reconnect()}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#d3c7ae] px-3.5 text-xs font-medium text-[#3f3a33] transition hover:border-ink hover:text-ink"
              >
                Reconnect backup file
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void autoBackup.saveNow()}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#d3c7ae] px-3.5 text-xs font-medium text-[#3f3a33] transition hover:border-ink hover:text-ink"
              >
                Back up now
              </button>
            )}
            <button
              type="button"
              onClick={() => void autoBackup.stop()}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#d3c7ae] px-3.5 text-xs font-medium text-[#3f3a33] transition hover:border-ink hover:text-ink"
            >
              Stop backing up
            </button>
          </div>
        </>
      )}
      {autoBackup.state.error && (
        <p role="alert" className="text-xs leading-relaxed text-ink">{autoBackup.state.error}</p>
      )}
    </div>

    {/* What the browser is holding, and the largest part of it that can be dropped. */}
    <div className="mt-5 space-y-3 paper-rule pt-4">
      <h4 className="text-[12px] font-semibold text-ink-muted">Storage</h4>
      {storageReport && storageReport.entries.length > 0 ? (
        <ul className="space-y-1">
          {storageReport.entries.slice(0, 5).map(entry => (
            <li key={entry.key} className="flex items-baseline justify-between gap-3 text-xs">
              <span className="min-w-0 flex-1 truncate text-[#3f3a33]">{entry.label}</span>
              <span className="shrink-0 tabular-nums text-ink-muted">{formatBytes(entry.bytes)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-ink-muted">Nothing stored yet.</p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-sm text-xs leading-relaxed text-ink-muted">
          Saved article text is the largest item, and the only part that can be fetched again.
        </p>
        <button
          type="button"
          onClick={freeStorageSpace}
          className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-[#d3c7ae] px-3.5 text-xs font-medium text-[#3f3a33] transition hover:border-ink hover:text-ink"
        >
          Free up space
        </button>
      </div>
    </div>
  </SettingsSection>

  {/* The one place a reader can ask for a newer build instead of waiting for the toast. */}
  <SettingsSection
    icon={<RefreshCw className="w-4 h-4" />}
    title="App version"
    meta="Update to the latest version"
  >
    <UpdateRow />
  </SettingsSection>

  <SettingsSection
    icon={<TriangleAlert className="w-4 h-4" />}
    title="Danger"
    meta="Destructive actions"
  >
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-rule bg-[#ece4d1] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink">Reset all sources</p>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">
            Delete all {sources.length} subscription{sources.length === 1 ? '' : 's'} and their unread markers. Saved articles and preferences stay.
          </p>
        </div>
        <button
          type="button"
          onClick={resetAllSources}
          disabled={sources.length === 0}
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border border-rule px-3.5 text-xs font-semibold text-ink transition hover:bg-ink/10 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Delete {sources.length} subscription{sources.length === 1 ? '' : 's'}
        </button>
      </div>
      <div className="flex flex-col gap-3 rounded-2xl border border-rule bg-[#ece4d1] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink">Reset reading preferences</p>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">
            Clear every vote that teaches the ranking, the signals built from them and the interests you declared. Feeds, saved stories and reading history stay.
          </p>
        </div>
        <button
          type="button"
          onClick={resetReadingPreferences}
          disabled={!hasReadingProfile}
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border border-rule px-3.5 text-xs font-semibold text-ink transition hover:bg-ink/10 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Clear votes and interests
        </button>
      </div>
      <div className="flex flex-col gap-3 rounded-2xl border border-rule bg-[#ece4d1] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink">Factory reset</p>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">
            Permanently erase every setting, subscription, saved story, API key and reading record the News Curator keeps in this browser. Starter feeds return on restart.
          </p>
        </div>
        <button
          type="button"
          onClick={factoryReset}
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-[#ece4d1] px-3.5 text-xs font-semibold text-ink transition hover:bg-ink/10"
        >
          Erase everything in this browser
        </button>
      </div>
    </div>
  </SettingsSection>

  {/* The embedded build identity and a manual comparison path to GitHub main. */}
  <BuildIdentity onExternalClick={handleExternalClick} />
    </div>
  </details>

</div>
  );
}
