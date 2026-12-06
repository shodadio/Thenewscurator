// What the AI curation pass actually did, said in a way the edition can show. The server used to
// keep this in its own log: a dead provider still answered 200 with the built-in edition, and the
// reader was told nothing. The report travels in the digest summary so the banner and the settings
// line read the same facts.

export interface AiCurationInput {
  // A provider was chosen and given a key, so an AI build was genuinely attempted.
  configured: boolean;
  // What went wrong: the provider's own failure, or a reply whose picks named nothing usable.
  error: string | null;
  // Picks from the provider that ended up in the edition. Zero means the built-in ranking built it.
  resolvedSelections: number;
}

export interface AiCurationReport {
  configured: boolean;
  // True only when the provider actually built the edition.
  ok: boolean;
  error: string | null;
  curatedBy: 'provider' | 'built-in';
}

export function aiCurationReport(input: AiCurationInput): AiCurationReport {
  const curatedByProvider = input.configured && !input.error && input.resolvedSelections > 0;
  return {
    configured: input.configured,
    ok: curatedByProvider,
    // Nothing was asked of a provider that is not configured, so there is nothing to blame it for.
    error: input.configured ? input.error : null,
    curatedBy: curatedByProvider ? 'provider' : 'built-in',
  };
}

// Only the fields the sentence needs, so an edition saved before the report existed (or a summary
// with no provider at all) reads as no notice instead of throwing.
export interface AiCurationLineSource {
  configured?: boolean;
  ok?: boolean;
  curatedBy?: 'provider' | 'built-in';
}

export function aiCurationNotice(report: AiCurationLineSource | null | undefined): string | null {
  if (!report || !report.configured || report.ok) return null;
  return 'Your AI provider could not build this edition, so the built-in ranking did. Check its key in Settings.';
}
