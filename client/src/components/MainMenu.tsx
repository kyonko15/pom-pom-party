import {
  AI_PRESETS,
  CHARACTER_LIST,
  type AIDifficulty,
  type CharacterId,
} from '@pom/shared';
import React from 'react';
import { CharacterAvatarCanvas } from './CharacterAvatarCanvas';
import { KeybindHint } from './KeybindHint';

interface MainMenuProps {
  playerCharacter: CharacterId;
  onSelectPlayerCharacter: (id: CharacterId) => void;
  selectedDifficulty: AIDifficulty;
  onSelectDifficulty: (diff: AIDifficulty) => void;
  onStartPvE: (diff: AIDifficulty) => void;
  onStartSolo: () => void;
  onOpenPvP?: () => void;
}

const DIFF_ORDER: AIDifficulty[] = ['easy', 'normal', 'hard'];

export const MainMenu: React.FC<MainMenuProps> = ({
  playerCharacter,
  onSelectPlayerCharacter,
  selectedDifficulty,
  onSelectDifficulty,
  onStartPvE,
  onStartSolo,
  onOpenPvP,
}) => {
  return (
    <div className="min-h-screen orbal-backdrop flex flex-col items-center justify-between px-4 py-5 gap-5">
      {/* Top Orbal Brand Header */}
      <header className="w-full max-w-5xl orbal-panel rounded-2xl px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="flex items-center gap-1.5">
            <img src="/sprites/pom-yellow.png" alt="Pom" className="w-9 h-9 object-contain" />
            <img src="/sprites/pom-spom.png" alt="S-Pom" className="w-9 h-9 object-contain" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-black tracking-wider bg-gradient-to-r from-cyan-200 via-sky-300 to-amber-200 bg-clip-text text-transparent">
                POM! POM! PARTY!
              </h1>
              <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/50 text-[10px] font-bold tracking-widest text-cyan-200">
                ORBAL VER.
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Epstein Foundation 导力终端对战系统 · 致敬《英雄传说：轨迹系列》经典波姆碰
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onStartSolo}
          className="px-4 py-2 rounded-lg bg-slate-900/80 hover:bg-cyan-950/90 border border-cyan-400/45 text-cyan-200 text-xs font-bold tracking-wider transition"
        >
          单人练习 / 机制沙盒
        </button>
      </header>

      {/* Center Menu Workspace */}
      <main className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Player Character Picker */}
        <section className="lg:col-span-5 orbal-panel rounded-2xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-black tracking-widest uppercase text-cyan-300">
                1. 选择己方参战角色
              </h2>
              <span className="text-[11px] text-slate-400">显示于己方棋盘光环中</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2.5">
              {CHARACTER_LIST.map((ch) => {
                const active = ch.id === playerCharacter;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => onSelectPlayerCharacter(ch.id)}
                    className={`rounded-xl p-2.5 flex items-center gap-2.5 text-left border transition-all ${
                      active
                        ? 'bg-cyan-500/20 border-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.3)]'
                        : 'bg-slate-950/55 border-slate-700/70 hover:border-cyan-500/45'
                    }`}
                  >
                    <CharacterAvatarCanvas characterId={ch.id} size={46} />
                    <div className="min-w-0">
                      <div className="text-sm font-black text-white truncate">
                        {ch.name}
                      </div>
                      <div className="text-[10px] text-cyan-300/80 truncate">
                        {ch.title}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-cyan-500/20 text-[11px] text-slate-400 leading-relaxed">
            核心规则：7×13 主棋盘 + 顶部 1×2 烟囱，三消集气（每颗 +1 CP、连锁阶梯 +10/+25/+45/+75、闪耀 S 波姆 +100 CP），满 100 CP 发动攻防 S 战技与优先相杀！
          </div>
        </section>

        {/* Right: PvE Difficulty Selector + PvP Entry */}
        <section className="lg:col-span-7 flex flex-col gap-4">
          {/* PvE AI Battle Card */}
          <div className="orbal-panel rounded-2xl p-5 flex-1 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3.5">
                <h2 className="text-sm font-black tracking-widest uppercase text-cyan-300">
                  2. 单人 AI 对战（PvE）
                </h2>
                <span className="text-[11px] text-amber-300/90 font-semibold">
                  难度越高，下落提速越快 & AI 算力越强
                </span>
              </div>

              <div className="space-y-2.5">
                {DIFF_ORDER.map((diff) => {
                  const preset = AI_PRESETS[diff];
                  const selected = selectedDifficulty === diff;
                  const badgeStyle =
                    diff === 'easy'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
                      : diff === 'normal'
                      ? 'bg-amber-500/20 text-amber-300 border-amber-400/50'
                      : 'bg-rose-500/20 text-rose-300 border-rose-400/50';

                  return (
                    <button
                      key={diff}
                      type="button"
                      onClick={() => onSelectDifficulty(diff)}
                      className={`w-full rounded-xl p-3 flex items-center justify-between gap-3 border transition-all text-left ${
                        selected
                          ? 'bg-cyan-500/20 border-cyan-300 shadow-[0_0_20px_rgba(34,211,238,0.28)]'
                          : 'bg-slate-950/60 border-slate-700/70 hover:border-cyan-500/45'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <CharacterAvatarCanvas
                          characterId={preset.characterId}
                          size={54}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 mb-0.5">
                            <span className="text-base font-black text-white">
                              VS {preset.label}
                            </span>
                            <span
                              className={`text-[10px] font-black px-2 py-0.5 rounded border ${badgeStyle}`}
                            >
                              {preset.tag}
                            </span>
                          </div>
                          <p className="text-xs text-slate-300/90 leading-snug">
                            {preset.description}
                          </p>
                        </div>
                      </div>

                      <div
                        className={`w-4 h-4 rounded-full border-2 shrink-0 ${
                          selected
                            ? 'border-cyan-300 bg-cyan-300 shadow-[0_0_10px_#67e8f9]'
                            : 'border-slate-600'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-4 flex items-center justify-end">
              <button
                type="button"
                onClick={() => onStartPvE(selectedDifficulty)}
                className="w-full sm:w-auto px-8 py-3 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-blue-400 hover:from-cyan-300 hover:to-blue-300 text-slate-950 font-black text-sm tracking-widest uppercase transition shadow-[0_0_24px_rgba(56,189,248,0.5)]"
              >
                开始 AI 对战 →
              </button>
            </div>
          </div>

          {/* PvP Online Card (Phase 3 ready hook) */}
          <div className="orbal-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 border-cyan-500/30">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black tracking-wider text-purple-200">
                  3. 联机双人实时对战（房间号匹配 PvP）
                </h3>
                {!onOpenPvP && (
                  <span className="px-2 py-0.5 rounded bg-purple-500/20 border border-purple-400/40 text-[10px] font-bold text-purple-200">
                    阶段 3 接入
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                6 位房间码匹配 · 服务端统一随机种子同源掉落 · 固定适中下落加速 · 断线判负与 Rematch
              </p>
            </div>
            <button
              type="button"
              disabled={!onOpenPvP}
              onClick={onOpenPvP}
              className={`px-4 py-2 rounded-lg text-xs font-bold tracking-wider border transition ${
                onOpenPvP
                  ? 'bg-purple-500/25 hover:bg-purple-500/40 border-purple-300 text-purple-100 cursor-pointer'
                  : 'bg-slate-900/60 border-slate-700 text-slate-500 cursor-not-allowed'
              }`}
            >
              {onOpenPvP ? '进入联机大厅' : '即将开放'}
            </button>
          </div>
        </section>
      </main>

      <footer className="w-full max-w-5xl">
        <KeybindHint />
      </footer>
    </div>
  );
};
