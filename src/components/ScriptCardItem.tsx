import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Play,
  RefreshCw,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  ALL_VOICES,
  type CharacterRole,
  EMOTION_OPTIONS,
  type EmotionType,
  type LanguageCode,
  type ReadingMode,
  ROLE_TO_VOICE,
  type ScriptCard,
  SFX_CATALOG,
  type SfxId,
  VOICE_PERSONAS,
  type VoiceName,
} from '../types/studio';

interface ScriptCardItemProps {
  card: ScriptCard;
  index: number;
  language: LanguageCode;
  mode: ReadingMode;
  isCurrentlyPlaying: boolean;
  onUpdate: (id: string, patch: Partial<ScriptCard>) => void;
  onDelete: (id: string) => void;
  onGenerateOne: (id: string) => Promise<void>;
  onPlayHere: (id: string) => Promise<void>;
  onStopPlayback: () => void;
  onPreviewSfx: (sfxId: SfxId) => Promise<void>;
}

const ROLE_ACCENT_BORDER: Record<CharacterRole, string> = {
  Host: 'border-l-[3px] border-l-amber-500',
  Narrator: 'border-l-[3px] border-l-amber-500',
  Male: 'border-l-[3px] border-l-sky-500',
  'Male 2': 'border-l-[3px] border-l-cyan-500',
  Female: 'border-l-[3px] border-l-rose-500',
  Child: 'border-l-[3px] border-l-emerald-500',
  'Old Man': 'border-l-[3px] border-l-indigo-400',
  'Old Woman': 'border-l-[3px] border-l-purple-400',
  Villain: 'border-l-[3px] border-l-red-500',
};

export function ScriptCardItem({
  card,
  index,
  language,
  mode,
  isCurrentlyPlaying,
  onUpdate,
  onDelete,
  onGenerateOne,
  onPlayHere,
  onStopPlayback,
  onPreviewSfx,
}: ScriptCardItemProps) {
  const handleRoleChange = (newRole: CharacterRole) => {
    const mappedVoice = ROLE_TO_VOICE[newRole];
    onUpdate(card.id, {
      role: newRole,
      voiceName: mappedVoice,
      audioBuffer: undefined,
      duration: undefined,
      status: 'idle',
      errorMsg: undefined,
    });
  };

  const handleVoiceChange = (newVoice: VoiceName) => {
    onUpdate(card.id, {
      voiceName: newVoice,
      audioBuffer: undefined,
      duration: undefined,
      status: 'idle',
      errorMsg: undefined,
    });
  };

  const handleEmotionChange = (newEmotion: EmotionType) => {
    onUpdate(card.id, {
      emotion: newEmotion,
      audioBuffer: undefined,
      duration: undefined,
      status: 'idle',
      errorMsg: undefined,
    });
  };

  const handleTextChange = (newText: string) => {
    onUpdate(card.id, {
      text: newText,
      audioBuffer: undefined,
      duration: undefined,
      status: 'idle',
      errorMsg: undefined,
    });
  };

  const toggleSfxCue = (sfxId: SfxId) => {
    const exists = card.sfx.includes(sfxId);
    const nextSfx = exists
      ? card.sfx.filter((s) => s !== sfxId)
      : [...card.sfx, sfxId];
    onUpdate(card.id, { sfx: nextSfx });
    if (!exists) {
      void onPreviewSfx(sfxId);
    }
  };

  const roleAccent = ROLE_ACCENT_BORDER[card.role] ?? 'border-l-[3px] border-l-amber-500';

  return (
    <article
      className={`rounded-xl border p-4 transition-colors ${roleAccent} ${
        isCurrentlyPlaying
          ? 'border-amber-500 bg-amber-500/[0.06] dark:bg-amber-500/[0.09] ring-1 ring-amber-500/50'
          : card.status === 'error'
          ? 'border-red-400/70 dark:border-red-500/50 bg-white dark:bg-[#111827]/90 dark:backdrop-blur-md'
          : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111827]/90 dark:backdrop-blur-md'
      }`}
    >
      {/* Top Line: Quiet metadata + live status indicator + Transport actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 min-w-0">
          <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">
            #{String(index + 1).padStart(2, '0')}
          </span>
          <span aria-hidden="true">·</span>
          <input
            type="text"
            value={card.speaker}
            onChange={(e) => onUpdate(card.id, { speaker: e.target.value })}
            disabled={mode === 'host'}
            aria-label="Speaker name"
            className="bg-transparent font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-b focus:border-amber-500 max-w-[160px] disabled:opacity-80"
          />
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">{card.voiceName}</span>
          <span aria-hidden="true">·</span>

          {card.status === 'generating' ? (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 font-medium animate-pulse">
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>Generating...</span>
            </span>
          ) : card.status === 'ready' ? (
            <span className="inline-flex items-center gap-1 font-mono-tabular text-emerald-600 dark:text-emerald-400 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{card.duration ? `${card.duration.toFixed(1)}s` : '0.0s'} Ready</span>
            </span>
          ) : card.status === 'error' ? (
            <span className="font-mono-tabular text-red-600 dark:text-red-400 font-medium">
              Generation Failed
            </span>
          ) : (
            <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
              Pending
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isCurrentlyPlaying ? (
            <button
              type="button"
              onClick={onStopPlayback}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-red-600 text-white hover:bg-red-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Square className="w-3 h-3 fill-current" />
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void onPlayHere(card.id)}
              disabled={card.status === 'generating' || !card.text.trim()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 font-semibold"
            >
              {card.status === 'generating' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3 h-3 fill-current" />
              )}
              Play Here
            </button>
          )}

          <button
            type="button"
            onClick={() => void onGenerateOne(card.id)}
            disabled={card.status === 'generating' || !card.text.trim()}
            title="Regenerate line audio"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`w-3 h-3 ${card.status === 'generating' ? 'animate-spin' : ''}`}
            />
            {card.status === 'ready' ? 'Redo' : 'Generate'}
          </button>

          <button
            type="button"
            onClick={() => onDelete(card.id)}
            title="Remove line"
            aria-label="Remove line"
            className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Inline error retry banner if line failed */}
      {card.status === 'error' && (
        <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {card.errorMsg || 'Voice synthesis failed for this line.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void onGenerateOne(card.id)}
            className="px-2.5 py-1 rounded-md bg-red-600 text-white font-medium hover:bg-red-700 transition-colors whitespace-nowrap shrink-0"
          >
            Retry Line
          </button>
        </div>
      )}

      {/* Spoken Bengali / Hindi Verbatim Text */}
      <textarea
        value={card.text}
        onChange={(e) => handleTextChange(e.target.value)}
        rows={Math.min(4, Math.max(2, Math.ceil(card.text.length / 72)))}
        placeholder={
          language === 'bn'
            ? 'বাংলা সংলাপ লিখুন...'
            : 'हिंदी संवाद लिखें...'
        }
        className="w-full rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B0F17]/70 px-3 py-2 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-amber-500 resize-y"
      />

      {/* Voice Persona & Emotion Selectors */}
      <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
        <label className="block">
          <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            Character Role
          </span>
          <select
            value={card.role}
            disabled={mode === 'host'}
            onChange={(e) => handleRoleChange(e.target.value as CharacterRole)}
            className="w-full rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0F17]/80 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-amber-500 disabled:opacity-65"
          >
            {VOICE_PERSONAS.map((p) => (
              <option key={p.role} value={p.role}>
                {p.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            Neural Voice
          </span>
          <select
            value={card.voiceName}
            onChange={(e) => handleVoiceChange(e.target.value as VoiceName)}
            className="w-full rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0F17]/80 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-amber-500"
          >
            {ALL_VOICES.map((v) => (
              <option key={v.voice} value={v.voice}>
                {v.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            Delivery Emotion
          </span>
          <select
            value={card.emotion}
            onChange={(e) => handleEmotionChange(e.target.value as EmotionType)}
            className="w-full rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0F17]/80 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-amber-500"
          >
            {EMOTION_OPTIONS.map((emo) => (
              <option key={emo} value={emo}>
                {emo}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Clickable Action Cue Chips */}
      <div className="mt-3 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Action Cues (Foley SFX attached to this line)
          </span>
          {card.sfx.length > 0 && (
            <button
              type="button"
              onClick={() => onUpdate(card.id, { sfx: [] })}
              className="text-[11px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              Clear Cues
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {SFX_CATALOG.map((sfx) => {
            const active = card.sfx.includes(sfx.id);
            return (
              <button
                key={sfx.id}
                type="button"
                onClick={() => toggleSfxCue(sfx.id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-amber-500/15 border-amber-500 text-amber-700 dark:text-amber-300'
                    : 'bg-slate-50 dark:bg-[#0B0F17]/60 border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-white/20'
                }`}
              >
                {active && <Volume2 className="w-3 h-3 text-amber-500" />}
                <span>{sfx.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </article>
  );
}
