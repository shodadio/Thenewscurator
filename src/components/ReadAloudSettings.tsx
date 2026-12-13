// The online voices in Settings: the ones this app's server makes, rather than the phone.
//
// They are offered next to the device voices in the same picker, because to the reader they are
// the same kind of choice — a voice to listen to — and a second setting would only ask the same
// question twice.
import { Volume2 } from 'lucide-react';
import { SettingsSection } from './SettingsSection';
import { SPEECH_RATE_MAX, SPEECH_RATE_MIN } from '../../lib/readAloud';
import { SPEECH_VOICE_AUTO, SPEECH_VOICE_JAMIE_DEFAULT } from '../../lib/speech';
import { EDGE_VOICES, ONLINE_SPEECH_PREFIX, isOnlineSpeechVoice } from '../../lib/edgeVoices';

const FIELD_CLASS =
  'w-full bg-paper border border-[#ddd2bc] rounded-xl px-3 py-2 min-h-11 text-xs text-[#3f3a33] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8a5a24]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-paper focus:border-[#8a5a24]';
const SELECT_CLASS = `${FIELD_CLASS} cursor-pointer`;

export interface ReadAloudSettingsProps {
  rate: number;
  onRateChange: (rate: number) => void;
  deviceVoiceUri: string;
  onDeviceVoiceChange: (uri: string) => void;
  deviceVoices: SpeechSynthesisVoice[];
  automaticVoice: SpeechSynthesisVoice | null;
  jamieVoice: SpeechSynthesisVoice | null;
  onPreview: () => void;
}

export function ReadAloudSettings({
  rate,
  onRateChange,
  deviceVoiceUri,
  onDeviceVoiceChange,
  deviceVoices,
  automaticVoice,
  jamieVoice,
  onPreview,
}: ReadAloudSettingsProps) {
  const online = isOnlineSpeechVoice(deviceVoiceUri);
  return (
    <SettingsSection
      icon={<Volume2 className="w-4 h-4" />}
      title="Read aloud"
      meta={`${rate.toFixed(2)}×`}
    >
      <div>
        <label htmlFor="read-aloud-voice" className="block text-xs font-medium text-[#3f3a33] mb-1.5">Voice</label>
        <select id="read-aloud-voice" value={deviceVoiceUri} onChange={event => onDeviceVoiceChange(event.target.value)} className={SELECT_CLASS}>
          <option value={SPEECH_VOICE_JAMIE_DEFAULT}>
            Jamie (Premium){jamieVoice?.lang ? `, ${jamieVoice.lang}` : ''} — default
          </option>
          <option value={SPEECH_VOICE_AUTO}>
            {automaticVoice ? `Automatic — ${automaticVoice.name}` : 'Automatic — your device voice'}
          </option>
          {deviceVoices
            .filter(voice => voice.voiceURI !== jamieVoice?.voiceURI)
            .map(voice => (
              <option key={voice.voiceURI} value={voice.voiceURI}>
                {voice.name}, {voice.lang}
              </option>
            ))}
          <optgroup label="Online voices — made by this app">
            {EDGE_VOICES.map(voice => (
              <option key={voice.id} value={`${ONLINE_SPEECH_PREFIX}${voice.id}`}>
                {voice.name}, {voice.note} — online
              </option>
            ))}
          </optgroup>
        </select>
        <p className="text-xs text-ink-muted mt-1">
          {online
            ? 'This voice sounds the same on every phone. It is free to use and needs the app’s server.'
            : deviceVoices.length > 0
              ? `${deviceVoices.length} ${deviceVoices.length === 1 ? 'voice' : 'voices'} on this device`
              : 'Start Read aloud once to load this device’s voices.'}
        </p>
      </div>

      <div>
        <label htmlFor="read-aloud-speed" className="block text-xs font-medium text-[#3f3a33] mb-1.5 flex items-center justify-between">
          <span>Speed</span>
          <span className="text-ink tabular-nums">{rate.toFixed(2)}×</span>
        </label>
        <input
          id="read-aloud-speed"
          type="range"
          min={SPEECH_RATE_MIN}
          max={SPEECH_RATE_MAX}
          step={0.05}
          value={rate}
          onChange={event => onRateChange(Number(event.target.value))}
          className="min-h-11 w-full accent-[#8a5a24]"
          aria-label="Read aloud speed"
        />
        <div className="flex justify-between text-xs text-ink-muted">
          <span>Slower</span>
          <span>Faster</span>
        </div>
      </div>

      <button
        type="button"
        onClick={onPreview}
        className="inline-flex min-h-11 items-center px-4 py-2 text-xs font-medium rounded-xl bg-ink/10 border border-rule text-ink hover:bg-ink/10 transition"
      >
        Hear this voice
      </button>
    </SettingsSection>
  );
}
