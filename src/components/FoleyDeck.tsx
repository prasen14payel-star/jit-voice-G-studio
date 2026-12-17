import { Volume2 } from 'lucide-react';
import { useState } from 'react';
import { type LanguageCode, SFX_CATALOG, type SfxId } from '../types/studio';

interface FoleyDeckProps {
  language: LanguageCode;
  onTestSfx: (sfxId: SfxId) => Promise<void>;
}

export function FoleyDeck({ language, onTestSfx }: FoleyDeckProps) {
  const [activeSfx, setActiveSfx] = useState<SfxId | null>(null);

  const handleTest = async (sfxId: SfxId) => {
    setActiveSfx(sfxId);
    await onTestSfx(sfxId);
    setTimeout(() => {
      setActiveSfx((prev) => (prev === sfxId ? null : prev));
    }, 850);
  };

  return (
    <section
      id="foley-deck"
      className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111827]/90 dark:backdrop-blur-md p-5"
    >
      <div className="flex items-center justify-between gap-4 mb-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Foley Sound Effects Deck
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Procedural Web Audio effects · Auto-triggered from script cues or Test SFX
          </p>
        </div>
        <span className="font-mono-tabular text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
          Gain 0.45
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {SFX_CATALOG.map((sfx) => {
          const isFlashing = activeSfx === sfx.id;
          const localizedSub = language === 'bn' ? sfx.bnLabel : sfx.hiLabel;
          return (
            <button
              key={sfx.id}
              type="button"
              onClick={() => void handleTest(sfx.id)}
              className={`group flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                isFlashing
                  ? 'bg-amber-500/15 border-amber-500 text-amber-700 dark:text-amber-300'
                  : 'bg-slate-50 dark:bg-[#0B0F17]/60 border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-slate-200 hover:border-amber-500/60 hover:bg-amber-500/5'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-medium truncate">{sfx.label}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {localizedSub}
                </div>
              </div>
              <Volume2
                className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                  isFlashing
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-400 group-hover:text-amber-500'
                }`}
              />
            </button>
          );
        })}
      </div>
    </section>
  );
}
