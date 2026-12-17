import {
  CheckCircle2,
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  Moon,
  Music,
  Play,
  Plus,
  Radio,
  Sparkles,
  Square,
  Sun,
  Upload,
  Volume2,
  Wand2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LiveAmbienceController } from './audio/ambienceEngine';
import { triggerFoleyEffect } from './audio/foleyEngine';
import { exportRadioDramaMp3 } from './audio/mp3Exporter';
import { fetchTtsLine, runWithConcurrency, TtsHttpError } from './audio/ttsDecoder';
import { AudioVisualizer } from './components/AudioVisualizer';
import { FoleyDeck } from './components/FoleyDeck';
import { ScriptCardItem } from './components/ScriptCardItem';
import {
  AMBIENCE_OPTIONS,
  type AmbienceId,
  type CharacterRole,
  type EmotionType,
  type LanguageCode,
  type ReadingMode,
  ROLE_TO_VOICE,
  SAMPLE_SCRIPTS,
  type ScriptCard,
  type SfxId,
} from './types/studio';
import { parseScriptToCards, resolveAutoAmbience } from './utils/scriptParser';

type InputTab = 'paste' | 'ocr' | 'pdf';

function formatClock(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${secs.toFixed(1).padStart(4, '0')}`;
}

export default function App() {
  // Theme state (Light/Dark)
  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('jit_studio_theme');
    return saved ? saved === 'dark' : true;
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('jit_studio_theme', isDark ? 'dark' : 'light');
  }, [isDark]);

  // Studio Core Controls
  const [language, setLanguage] = useState<LanguageCode>('bn');
  const [mode, setMode] = useState<ReadingMode>('drama');
  const [ambienceSelection, setAmbienceSelection] = useState<AmbienceId>('auto');
  const [inputTab, setInputTab] = useState<InputTab>('paste');
  const [rawScript, setRawScript] = useState<string>(SAMPLE_SCRIPTS.bn);

  // Parsed Script Cards
  const [cards, setCards] = useState<ScriptCard[]>(() =>
    parseScriptToCards(SAMPLE_SCRIPTS.bn, 'drama')
  );

  // Document extraction & AI formatting states
  const [isExtractingDoc, setIsExtractingDoc] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [ocrPreviewUrl, setOcrPreviewUrl] = useState<string | null>(null);
  const [pdfFileName, setPdfFileName] = useState<string | null>(null);
  const [isAiFormatting, setIsAiFormatting] = useState(false);

  // TTS Batch Generation state
  const [isBatchGenerating, setIsBatchGenerating] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });

  // Playback & Web Audio Engine Refs
  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const ambienceCtrlRef = useRef<LiveAmbienceController>(new LiveAmbienceController());
  const playbackAbortRef = useRef<AbortController | null>(null);
  const activeVoiceSourceRef = useRef<AudioBufferSourceNode | null>(null);

  const [isPlayingAll, setIsPlayingAll] = useState(false);
  const [playingCardId, setPlayingCardId] = useState<string | null>(null);
  const [isAmbiencePreviewing, setIsAmbiencePreviewing] = useState(false);

  // MP3 Export State
  const [isExporting, setIsExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState<{ percent: number; stage: string }>({
    percent: 0,
    stage: '',
  });
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportedUrl, setExportedUrl] = useState<string | null>(null);
  const [exportedMeta, setExportedMeta] = useState<{
    durationSec: number;
    sizeBytes: number;
  } | null>(null);

  const resolvedAmbience = useMemo(
    () => resolveAutoAmbience(mode, ambienceSelection, cards, rawScript),
    [mode, ambienceSelection, cards, rawScript]
  );

  // Ensure AudioContext & AnalyserNode exist and are resumed on user gesture
  const ensureResumedAudioContext = useCallback(async (): Promise<{
    ctx: AudioContext;
    master: GainNode;
    analyser: AnalyserNode;
  }> => {
    if (!audioCtxRef.current) {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioContextClass({ sampleRate: 44100 });
      const master = ctx.createGain();
      master.gain.setValueAtTime(1.0, ctx.currentTime);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      master.connect(analyser);
      analyser.connect(ctx.destination);

      audioCtxRef.current = ctx;
      masterGainRef.current = master;
      analyserRef.current = analyser;
    }

    if (audioCtxRef.current.state === 'suspended') {
      await audioCtxRef.current.resume();
    } else {
      await audioCtxRef.current.resume();
    }

    return {
      ctx: audioCtxRef.current,
      master: masterGainRef.current!,
      analyser: analyserRef.current!,
    };
  }, []);

  // Cleanup audio on unmount only
  useEffect(() => {
    const ambienceCtrl = ambienceCtrlRef.current;
    return () => {
      playbackAbortRef.current?.abort();
      ambienceCtrl.stop();
    };
  }, []);

  // Update ambience live if currently playing and user switches ambience dropdown
  useEffect(() => {
    if (
      (isPlayingAll || playingCardId || isAmbiencePreviewing) &&
      audioCtxRef.current &&
      masterGainRef.current
    ) {
      ambienceCtrlRef.current.start(
        audioCtxRef.current,
        masterGainRef.current,
        resolvedAmbience
      );
    }
  }, [resolvedAmbience, isPlayingAll, playingCardId, isAmbiencePreviewing]);

  // Reparse script cleanly when switching Reading Mode
  const handleModeSwitch = (nextMode: ReadingMode) => {
    stopAllPlayback();
    setMode(nextMode);
    setCards(parseScriptToCards(rawScript, nextMode));
  };

  // Switch spoken output language (Bengali / Hindi ONLY)
  const handleLanguageSwitch = (nextLang: LanguageCode) => {
    stopAllPlayback();
    setLanguage(nextLang);
    // If current rawScript matches the previous language sample, switch sample cleanly
    if (rawScript.trim() === SAMPLE_SCRIPTS[language].trim()) {
      const nextSample = SAMPLE_SCRIPTS[nextLang];
      setRawScript(nextSample);
      setCards(parseScriptToCards(nextSample, mode));
    } else {
      // Clear cached audio buffers since spoken language changed
      setCards((prev) =>
        prev.map((c) => ({
          ...c,
          audioBuffer: undefined,
          duration: undefined,
          status: 'idle',
          errorMsg: undefined,
        }))
      );
    }
  };

  const handleParseScript = () => {
    stopAllPlayback();
    setCards(parseScriptToCards(rawScript, mode));
  };

  const handleLoadSample = () => {
    stopAllPlayback();
    const sample = SAMPLE_SCRIPTS[language];
    setRawScript(sample);
    setCards(parseScriptToCards(sample, mode));
  };

  const handleAiFormatScript = async () => {
    if (!rawScript.trim()) return;
    stopAllPlayback();
    setIsAiFormatting(true);
    setExtractError(null);
    try {
      const res = await fetch('/api/format-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storyText: rawScript, language }),
      });
      const data = (await res.json()) as {
        lines?: Array<{
          speaker: string;
          role: CharacterRole;
          emotion: EmotionType;
          text: string;
          sfx: SfxId[];
        }>;
        error?: string;
      };
      if (!res.ok || !data.lines || data.lines.length === 0) {
        throw new Error(data.error || 'Could not cast story lines.');
      }

      const nextCards: ScriptCard[] = data.lines
        .filter((l) => l.text && l.text.trim().length > 0)
        .map((l, idx) => {
          const role: CharacterRole = mode === 'host' ? 'Host' : l.role || 'Narrator';
          return {
            id: `ai-${idx}-${Math.random().toString(36).slice(2, 7)}`,
            speaker: mode === 'host' ? 'Studio Host' : l.speaker || role,
            role,
            voiceName: ROLE_TO_VOICE[role] ?? 'Zephyr',
            emotion: mode === 'host' ? 'Warm' : l.emotion || 'Dramatic',
            text: l.text.trim(),
            sfx: Array.isArray(l.sfx) ? l.sfx : [],
            status: 'idle',
          };
        });

      setCards(nextCards);
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'AI script cast failed.');
    } finally {
      setIsAiFormatting(false);
    }
  };

  const handleDocumentUpload = async (file: File, expectedType: 'ocr' | 'pdf') => {
    setExtractError(null);
    setIsExtractingDoc(true);

    if (expectedType === 'ocr') {
      if (ocrPreviewUrl) URL.revokeObjectURL(ocrPreviewUrl);
      setOcrPreviewUrl(URL.createObjectURL(file));
    } else {
      setPdfFileName(file.name);
    }

    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('Failed to read file.'));
        reader.readAsDataURL(file);
      });

      const res = await fetch('/api/extract-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataBase64: base64,
          mimeType: file.type || (expectedType === 'pdf' ? 'application/pdf' : 'image/png'),
          language,
        }),
      });

      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok || !data.text) {
        throw new Error(data.error || 'Could not extract text from file.');
      }

      setRawScript(data.text);
      setCards(parseScriptToCards(data.text, mode));
      setInputTab('paste');
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'Document extraction failed.');
    } finally {
      setIsExtractingDoc(false);
    }
  };

  // Card mutation helpers
  const updateCard = useCallback((id: string, patch: Partial<ScriptCard>) => {
    setCards((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }, []);

  const deleteCard = useCallback((id: string) => {
    setCards((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const addEmptyCard = () => {
    const defaultRole: CharacterRole = mode === 'host' ? 'Host' : 'Narrator';
    setCards((prev) => [
      ...prev,
      {
        id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        speaker: mode === 'host' ? 'Studio Host' : 'Narrator',
        role: defaultRole,
        voiceName: ROLE_TO_VOICE[defaultRole],
        emotion: 'Warm',
        text: '',
        sfx: [],
        status: 'idle',
      },
    ]);
  };

  // Synthesize a single card via /api/tts
  const generateCardAudio = useCallback(
    async (card: ScriptCard): Promise<AudioBuffer | null> => {
      if (!card.text.trim()) return null;
      const { ctx } = await ensureResumedAudioContext();

      updateCard(card.id, { status: 'generating', errorMsg: undefined });
      try {
        const buffer = await fetchTtsLine({
          text: card.text,
          language,
          voiceName: card.voiceName,
          emotion: card.emotion,
          audioContext: ctx,
        });
        updateCard(card.id, {
          status: 'ready',
          audioBuffer: buffer,
          duration: buffer.duration,
          errorMsg: undefined,
        });
        return buffer;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'TTS failed.';
        updateCard(card.id, {
          status: 'error',
          errorMsg: msg,
        });
        return null;
      }
    },
    [ensureResumedAudioContext, language, updateCard]
  );

  const handleGenerateOne = useCallback(
    async (id: string) => {
      const target = cards.find((c) => c.id === id);
      if (!target) return;
      await generateCardAudio(target);
    },
    [cards, generateCardAudio]
  );

  // Batch generate all pending/error lines with MAX 2 CONCURRENCY
  const generateMissingCards = useCallback(
    async (targetCards: ScriptCard[]): Promise<ScriptCard[]> => {
      const pending = targetCards.filter(
        (c) => c.text.trim().length > 0 && (c.status !== 'ready' || !c.audioBuffer)
      );
      if (pending.length === 0) return targetCards;

      setIsBatchGenerating(true);
      setBatchProgress({ done: 0, total: pending.length });

      const updatedMap = new Map<string, ScriptCard>();
      targetCards.forEach((c) => updatedMap.set(c.id, c));

      const { ctx } = await ensureResumedAudioContext();

      await runWithConcurrency(
        pending,
        2,
        async (card) => {
          updateCard(card.id, { status: 'generating', errorMsg: undefined });
          try {
            const buffer = await fetchTtsLine({
              text: card.text,
              language,
              voiceName: card.voiceName,
              emotion: card.emotion,
              audioContext: ctx,
            });
            const nextCard: ScriptCard = {
              ...card,
              status: 'ready',
              audioBuffer: buffer,
              duration: buffer.duration,
              errorMsg: undefined,
            };
            updatedMap.set(card.id, nextCard);
            updateCard(card.id, {
              status: 'ready',
              audioBuffer: buffer,
              duration: buffer.duration,
              errorMsg: undefined,
            });
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'TTS failed.';
            const errCard: ScriptCard = {
              ...card,
              status: 'error',
              errorMsg: msg,
            };
            updatedMap.set(card.id, errCard);
            updateCard(card.id, { status: 'error', errorMsg: msg });
            if (err instanceof TtsHttpError && err.code === 429) {
              await new Promise((r) => setTimeout(r, 1500));
            }
          } finally {
            setBatchProgress((prev) => ({ ...prev, done: prev.done + 1 }));
          }
        },
        350
      );

      setIsBatchGenerating(false);
      return targetCards.map((c) => updatedMap.get(c.id) ?? c);
    },
    [ensureResumedAudioContext, language, updateCard]
  );

  // Stop all active audio playback cleanly
  const stopAllPlayback = useCallback(() => {
    playbackAbortRef.current?.abort();
    playbackAbortRef.current = null;
    if (activeVoiceSourceRef.current) {
      try {
        activeVoiceSourceRef.current.onended = null;
        activeVoiceSourceRef.current.stop();
        activeVoiceSourceRef.current.disconnect();
      } catch {
        // ignore already stopped
      }
      activeVoiceSourceRef.current = null;
    }
    ambienceCtrlRef.current.stop();
    setIsPlayingAll(false);
    setPlayingCardId(null);
    setIsAmbiencePreviewing(false);
  }, []);

  // Test SFX button (resumes AudioContext + plays procedural Foley at 0.45 gain)
  const handleTestSfx = useCallback(
    async (sfxId: SfxId) => {
      const { ctx, master } = await ensureResumedAudioContext();
      triggerFoleyEffect(ctx, master, sfxId, ctx.currentTime + 0.02, 0.45);
    },
    [ensureResumedAudioContext]
  );

  // Toggle standalone ambience bed audition
  const handleToggleAmbiencePreview = async () => {
    if (isAmbiencePreviewing) {
      ambienceCtrlRef.current.stop();
      setIsAmbiencePreviewing(false);
      return;
    }
    const { ctx, master } = await ensureResumedAudioContext();
    ambienceCtrlRef.current.start(ctx, master, resolvedAmbience);
    ambienceCtrlRef.current.duck(ctx, false);
    setIsAmbiencePreviewing(true);
  };

  // Play a single card with Foley SFX + Ambience Ducking + exact source.onended + 350ms padding
  const playSingleBufferSequence = async (
    card: ScriptCard,
    buffer: AudioBuffer,
    signal: AbortSignal
  ): Promise<void> => {
    if (signal.aborted) return;
    const { ctx, master } = await ensureResumedAudioContext();

    setPlayingCardId(card.id);

    // Trigger card's Foley cues
    card.sfx.forEach((sfxId, sfxIdx) => {
      triggerFoleyEffect(ctx, master, sfxId, ctx.currentTime + sfxIdx * 0.2, 0.45);
    });

    // Small lead if SFX present so door/thunder hits just before dialogue
    if (card.sfx.length > 0) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 220);
        signal.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            resolve();
          },
          { once: true }
        );
      });
    }

    if (signal.aborted) return;

    // Duck ambience smoothly during speech
    ambienceCtrlRef.current.duck(ctx, true);

    await new Promise<void>((resolve) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const voiceGain = ctx.createGain();
      voiceGain.gain.setValueAtTime(1.05, ctx.currentTime);
      src.connect(voiceGain).connect(master);

      activeVoiceSourceRef.current = src;

      const onAbort = () => {
        try {
          src.onended = null;
          src.stop();
          src.disconnect();
        } catch {
          // ignore
        }
        resolve();
      };

      signal.addEventListener('abort', onAbort, { once: true });

      // Wait strictly for source.onended so no mid-sentence cut-off ever occurs
      src.onended = () => {
        signal.removeEventListener('abort', onAbort);
        activeVoiceSourceRef.current = null;
        resolve();
      };

      src.start(ctx.currentTime);
    });

    if (signal.aborted) return;

    // Ramp ambience back up smoothly & enforce 350ms silence padding before advancing
    ambienceCtrlRef.current.duck(ctx, false);

    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 350);
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true }
      );
    });
  };

  const handlePlayHere = async (cardId: string) => {
    stopAllPlayback();
    const { ctx, master } = await ensureResumedAudioContext();

    const target = cards.find((c) => c.id === cardId);
    if (!target) return;

    const controller = new AbortController();
    playbackAbortRef.current = controller;

    let buffer = target.audioBuffer ?? null;
    if (!buffer) {
      buffer = await generateCardAudio(target);
    }
    if (!buffer || controller.signal.aborted) {
      stopAllPlayback();
      return;
    }

    ambienceCtrlRef.current.start(ctx, master, resolvedAmbience);
    await playSingleBufferSequence(target, buffer, controller.signal);
    if (!controller.signal.aborted) {
      stopAllPlayback();
    }
  };

  const handlePlayAll = async () => {
    if (isPlayingAll) {
      stopAllPlayback();
      return;
    }
    stopAllPlayback();

    const { ctx, master } = await ensureResumedAudioContext();
    const controller = new AbortController();
    playbackAbortRef.current = controller;
    setIsPlayingAll(true);

    // Ensure all lines are generated (concurrency 2) before seamless playback
    const populatedCards = await generateMissingCards(cards);
    if (controller.signal.aborted) return;

    const hasPlayable = populatedCards.some((c) => Boolean(c.audioBuffer));
    if (!hasPlayable) {
      stopAllPlayback();
      return;
    }

    ambienceCtrlRef.current.start(ctx, master, resolvedAmbience);

    // Brief 350ms ambience intro
    await new Promise<void>((resolve) => {
      const t = setTimeout(resolve, 350);
      controller.signal.addEventListener(
        'abort',
        () => {
          clearTimeout(t);
          resolve();
        },
        { once: true }
      );
    });

    for (const card of populatedCards) {
      if (controller.signal.aborted) break;
      if (!card.audioBuffer) continue;
      await playSingleBufferSequence(card, card.audioBuffer, controller.signal);
    }

    if (!controller.signal.aborted) {
      stopAllPlayback();
    }
  };

  // Unified 192kbps Stereo .MP3 Export
  const handleExportMp3 = async () => {
    stopAllPlayback();
    setExportError(null);
    setIsExporting(true);
    setExportStatus({ percent: 2, stage: 'Preparing all voice tracks...' });

    try {
      const readyCards = await generateMissingCards(cards);
      const result = await exportRadioDramaMp3({
        cards: readyCards,
        ambience: resolvedAmbience,
        onProgress: (percent, stage) => setExportStatus({ percent, stage }),
      });

      if (exportedUrl) URL.revokeObjectURL(exportedUrl);
      const url = URL.createObjectURL(result.blob);
      setExportedUrl(url);
      setExportedMeta({
        durationSec: result.durationSec,
        sizeBytes: result.sizeBytes,
      });

      // Trigger automatic download
      const link = document.createElement('a');
      link.href = url;
      const prefix = mode === 'host' ? 'jit-host-story' : 'jit-radio-drama';
      link.download = `${prefix}-${language}-192kbps.mp3`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'MP3 export failed.');
    } finally {
      setIsExporting(false);
    }
  };

  // Computed Studio Totals
  const readyCount = cards.filter((c) => c.status === 'ready').length;
  const batchPercent =
    batchProgress.total > 0
      ? Math.round((batchProgress.done / batchProgress.total) * 100)
      : 0;
  const allReady = cards.length > 0 && readyCount === cards.length && !isBatchGenerating;
  const totalSpeechSec = cards.reduce((acc, c) => acc + (c.duration ?? 0), 0);
  const totalEstimatedDuration =
    totalSpeechSec + Math.max(0, cards.length) * 0.35 + (cards.length > 0 ? 1.35 : 0);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 transition-colors">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0B0F17]/90 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark (single line, no attached descriptor) */}
          <a
            href="#top"
            className="inline-flex items-center gap-2.5 text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            <Radio className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>JIT Radio Drama &amp; AI Voice Studio</span>
          </a>

          {/* Zone 2: Concise single-line nav links */}
          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a
              href="#script-input"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Script Input
            </a>
            <a
              href="#foley-deck"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Foley Deck
            </a>
            <a
              href="#dialogue-cast"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Dialogue Cast
            </a>
            <a
              href="#master-mix"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Master Mix
            </a>
          </nav>

          {/* Zone 3: Theme Toggle + 1 Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              aria-label={isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
              title={isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => void handleExportMp3()}
              disabled={isExporting || cards.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {isExporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>Export 192k MP3</span>
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Studio Header Strip & Broadcast Mode Controls */}
        <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111827]/90 dark:backdrop-blur-md p-5">
          <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
            <div className="space-y-1">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                JIT Radio Drama &amp; AI Voice Studio
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                JIT Computer Training Institute · 44.1kHz Stereo Radio Drama, Background Ambience &amp; 192kbps MP3 Studio
              </p>
            </div>

            {/* Uniform h-10 Studio Toolbar Row */}
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Spoken Output Language (Bengali / Hindi ONLY) */}
              <div
                role="group"
                aria-label="Spoken Output Language"
                className="h-10 inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0F17]/80 border border-slate-200 dark:border-white/[0.08]"
              >
                <button
                  type="button"
                  onClick={() => handleLanguageSwitch('bn')}
                  className={`h-8 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center ${
                    language === 'bn'
                      ? 'bg-white dark:bg-[#111827] text-amber-600 dark:text-amber-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  বাংলা (Bengali)
                </button>
                <button
                  type="button"
                  onClick={() => handleLanguageSwitch('hi')}
                  className={`h-8 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center ${
                    language === 'hi'
                      ? 'bg-white dark:bg-[#111827] text-amber-600 dark:text-amber-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  हिंदी (Hindi)
                </button>
              </div>

              {/* Reading Mode Toggle */}
              <div
                role="group"
                aria-label="Reading Mode"
                className="h-10 inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0F17]/80 border border-slate-200 dark:border-white/[0.08]"
              >
                <button
                  type="button"
                  onClick={() => handleModeSwitch('host')}
                  className={`h-8 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center ${
                    mode === 'host'
                      ? 'bg-white dark:bg-[#111827] text-amber-600 dark:text-amber-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Host Mode
                </button>
                <button
                  type="button"
                  onClick={() => handleModeSwitch('drama')}
                  className={`h-8 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center ${
                    mode === 'drama'
                      ? 'bg-white dark:bg-[#111827] text-amber-600 dark:text-amber-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Radio Drama
                </button>
              </div>

              {/* Background Ambience Bed Selector + Test Bed */}
              <select
                aria-label="Background Ambience Bed"
                value={ambienceSelection}
                onChange={(e) => setAmbienceSelection(e.target.value as AmbienceId)}
                className="h-10 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-100 dark:bg-[#0B0F17]/80 px-3 text-xs font-medium text-slate-800 dark:text-slate-200 focus:outline-none focus:border-amber-500"
              >
                {AMBIENCE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    Ambience: {opt.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => void handleToggleAmbiencePreview()}
                title="Audition continuous background ambience"
                className={`h-10 inline-flex items-center gap-1.5 px-3.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                  isAmbiencePreviewing
                    ? 'bg-amber-500 border-amber-500 text-slate-950 font-semibold'
                    : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0F17]/80 text-slate-700 dark:text-slate-200 hover:border-amber-500/60'
                }`}
              >
                <Music className="w-3.5 h-3.5" />
                <span>{isAmbiencePreviewing ? 'Stop Bed' : 'Test Bed'}</span>
              </button>
            </div>
          </div>
        </section>

        {/* Main 2-Column Studio Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Pane (5 cols): Script Source + Foley Sound Deck */}
          <div className="lg:col-span-5 space-y-6">
            <section
              id="script-input"
              className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111827]/90 dark:backdrop-blur-md p-5"
            >
              {/* Input Source Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setInputTab('paste')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      inputTab === 'paste'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Paste Story
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputTab('ocr')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      inputTab === 'ocr'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    Photo / OCR
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputTab('pdf')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      inputTab === 'pdf'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    PDF Upload
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleLoadSample}
                  className="text-xs font-medium text-amber-600 dark:text-amber-400 hover:underline whitespace-nowrap shrink-0"
                >
                  Load {language === 'bn' ? 'বাংলা' : 'हिंदी'} Sample
                </button>
              </div>

              {extractError && (
                <div className="mb-3 rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                  {extractError}
                </div>
              )}

              {inputTab === 'paste' && (
                <div className="space-y-3">
                  <textarea
                    value={rawScript}
                    onChange={(e) => setRawScript(e.target.value)}
                    rows={10}
                    placeholder={
                      language === 'bn'
                        ? 'এখানে বাংলা গল্প বা বেতার নাটকের স্ক্রিপ্ট লিখুন বা পেস্ট করুন... যেমন:\n[SFX: বৃষ্টি]\nকথক: রাত তখন গভীর...'
                        : 'यहाँ हिंदी कहानी या रेडियो नाटक की स्क्रिप्ट पेस्ट करें... जैसे:\n[SFX: बारिश]\nसूत्रधार: रात गहरी थी...'
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 p-3 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
                  />
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Bracketed cues like <code className="font-mono-tabular">[দরজা খোলার শব্দ]</code> or <code className="font-mono-tabular">[SFX: Rain]</code> are stripped silently before speech synthesis and mapped to Foley SFX.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleParseScript}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      Parse Script to Cards
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleAiFormatScript()}
                      disabled={isAiFormatting || !rawScript.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      {isAiFormatting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                      )}
                      AI Cast &amp; Format
                    </button>
                  </div>
                </div>
              )}

              {inputTab === 'ocr' && (
                <div className="space-y-4">
                  <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 p-8 text-center cursor-pointer hover:border-amber-500 transition-colors">
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={isExtractingDoc}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleDocumentUpload(file, 'ocr');
                      }}
                    />
                    {isExtractingDoc ? (
                      <>
                        <Loader2 className="w-8 h-8 text-amber-500 animate-spin mb-2" />
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                          Extracting Bengali / Hindi text via OCR...
                        </p>
                      </>
                    ) : (
                      <>
                        <ImageIcon className="w-8 h-8 text-slate-400 mb-2" />
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                          Upload Story Page Photo or Screenshot
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          Supports PNG, JPG, WEBP in বাংলা or हिंदी
                        </p>
                      </>
                    )}
                  </label>

                  {ocrPreviewUrl && (
                    <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 max-h-48">
                      <img
                        src={ocrPreviewUrl}
                        alt="Uploaded OCR script preview"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain bg-slate-900/20"
                      />
                    </div>
                  )}
                </div>
              )}

              {inputTab === 'pdf' && (
                <div className="space-y-4">
                  <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 p-8 text-center cursor-pointer hover:border-amber-500 transition-colors">
                    <input
                      type="file"
                      accept="application/pdf"
                      className="hidden"
                      disabled={isExtractingDoc}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleDocumentUpload(file, 'pdf');
                      }}
                    />
                    {isExtractingDoc ? (
                      <>
                        <Loader2 className="w-8 h-8 text-amber-500 animate-spin mb-2" />
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                          Reading PDF pages ({pdfFileName})...
                        </p>
                      </>
                    ) : (
                      <>
                        <Upload className="w-8 h-8 text-slate-400 mb-2" />
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                          Upload Bengali or Hindi Story PDF
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          Handles both Unicode and scanned Bengali / Hindi PDFs
                        </p>
                      </>
                    )}
                  </label>
                </div>
              )}
            </section>

            {/* Foley Sound Effects Deck */}
            <FoleyDeck language={language} onTestSfx={handleTestSfx} />
          </div>

          {/* Right Pane (7 cols): Master Transport + Dialogue Script Cards */}
          <div className="lg:col-span-7 space-y-6">
            {/* Master Broadcast Transport & 192kbps Stereo MP3 Export */}
            <section
              id="master-mix"
              className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111827]/90 dark:backdrop-blur-md p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Master Broadcast Console
                    </h2>
                    {allReady && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>100% Ready</span>
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono-tabular">
                    <span>{readyCount} / {cards.length} voices ready</span>
                    <span aria-hidden="true">·</span>
                    <span>Est. {formatClock(totalEstimatedDuration)}</span>
                    <span aria-hidden="true">·</span>
                    <span>Bed: {AMBIENCE_OPTIONS.find((a) => a.id === resolvedAmbience)?.label}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void generateMissingCards(cards)}
                    disabled={isBatchGenerating || cards.length === 0}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                      allReady
                        ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-white/[0.1] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                    } disabled:opacity-60`}
                  >
                    {isBatchGenerating ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500" />
                        <span className="font-mono-tabular">
                          Generating {batchProgress.done} / {batchProgress.total} · {batchPercent}%
                        </span>
                      </>
                    ) : allReady ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                        <span>100% Ready</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3.5 h-3.5 text-amber-500" />
                        <span>Generate All Voices</span>
                      </>
                    )}
                  </button>

                  {isPlayingAll ? (
                    <button
                      type="button"
                      onClick={stopAllPlayback}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-red-600 text-white hover:bg-red-700 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>Stop Broadcast</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handlePlayAll()}
                      disabled={cards.length === 0 || isBatchGenerating}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Play All</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Live Batch Voice Generation Percentage Progress Bar */}
              {isBatchGenerating && (
                <div className="rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3.5 py-2.5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-medium text-amber-700 dark:text-amber-300">
                    <span className="inline-flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>
                        Generating {batchProgress.done} / {batchProgress.total} lines · {batchPercent}%
                      </span>
                    </span>
                    <span className="font-mono-tabular font-semibold">{batchPercent}%</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800/90 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all duration-300 ease-out"
                      style={{ width: `${Math.max(4, batchPercent)}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Live Analyser Waveform */}
              <AudioVisualizer
                analyser={analyserRef.current}
                isPlaying={Boolean(isPlayingAll || playingCardId || isAmbiencePreviewing)}
                isDark={isDark}
              />

              {/* MP3 Export Progress & Player */}
              {isExporting && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                    <span>{exportStatus.stage}</span>
                    <span className="font-mono-tabular">{exportStatus.percent}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-amber-500 transition-all duration-200"
                      style={{ width: `${exportStatus.percent}%` }}
                    />
                  </div>
                </div>
              )}

              {exportError && (
                <div className="rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                  {exportError}
                </div>
              )}

              {exportedUrl && exportedMeta && !isExporting && (
                <div className="rounded-lg border border-emerald-300/60 dark:border-emerald-800/70 bg-emerald-500/5 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs space-y-0.5">
                    <div className="font-semibold text-emerald-700 dark:text-emerald-300">
                      192kbps Stereo MP3 Master Ready
                    </div>
                    <div className="font-mono-tabular text-slate-500 dark:text-slate-400">
                      {formatClock(exportedMeta.durationSec)} · {(exportedMeta.sizeBytes / (1024 * 1024)).toFixed(2)} MB · 44.1kHz Stereo
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <audio controls src={exportedUrl} className="h-8 max-w-[220px]" />
                    <a
                      href={exportedUrl}
                      download={`${mode === 'host' ? 'jit-host-story' : 'jit-radio-drama'}-${language}-192kbps.mp3`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download .MP3
                    </a>
                  </div>
                </div>
              )}
            </section>

            {/* Dialogue Cast / Script Cards List */}
            <section id="dialogue-cast" className="space-y-3">
              <div className="flex items-center justify-between gap-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {mode === 'host'
                    ? 'Host Narration Script'
                    : 'Radio Drama Character Script'}
                </h2>
                <button
                  type="button"
                  onClick={addEmptyCard}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111827]/90 text-slate-700 dark:text-slate-200 hover:border-amber-500/60 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Dialogue Line
                </button>
              </div>

              {cards.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/[0.12] bg-white dark:bg-[#111827]/90 p-10 text-center space-y-3">
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    No script lines parsed yet. Paste a Bengali or Hindi story or load a sample script.
                  </p>
                  <button
                    type="button"
                    onClick={handleLoadSample}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors"
                  >
                    Load Sample Story
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {cards.map((card, index) => (
                    <ScriptCardItem
                      key={card.id}
                      card={card}
                      index={index}
                      language={language}
                      mode={mode}
                      isCurrentlyPlaying={playingCardId === card.id}
                      onUpdate={updateCard}
                      onDelete={deleteCard}
                      onGenerateOne={handleGenerateOne}
                      onPlayHere={handlePlayHere}
                      onStopPlayback={stopAllPlayback}
                      onPreviewSfx={handleTestSfx}
                    />
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
