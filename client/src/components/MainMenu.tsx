import {
  AI_DIFFICULTY_ORDER,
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

const BADGE_STYLES: Record<AIDifficulty, string> = {
  novice: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50',
  easy: 'bg-teal-500/20 text-teal-300 border-teal-400/50',
  casual: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/50',
  normal: 'bg-sky-500/20 text-sky-300 border-sky-400/50',
  advanced: 'bg-amber-500/20 text-amber-300 border-amber-400/50',
  expert: 'bg-indigo-500/25 text-indigo-200 border-indigo-400/60',
  hard: 'bg-rose-500/20 text-rose-300 border-rose-400/50',
  nightmare: 'bg-fuchsia-500/25 text-fuchsia-200 border-fuchsia-400/60',
};

export const MainMenu: React.FC<MainMenuProps> = ({
  playerCharacter,
  onSelectPlayerCharacter,
  selectedDifficulty,
  onSelectDifficulty,
  onStartPvE,
  onStartSolo,
  onOpenPvP,
}) => {
  const activePreset = AI_PRESETS[selectedDifficulty];

  return (
    <div className="min-h-screen orbal-backdrop flex flex-col items-center justify-between px-4 py-4 gap-4">
      {/* Top Orbal Brand Header */}
      <header className="w-full max-w-6xl orbal-panel rounded-2xl px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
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
      <main className="w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left: Player Character Picker */}
        <section className="lg:col-span-4 orbal-panel rounded-2xl p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-black tracking-widest uppercase text-cyan-300">
                1. 己方参战角色
              </h2>
              <span className="text-[11px] text-slate-400">显示于棋盘光环</span>
            </div>

            <div className="grid grid-cols-3 lg:grid-cols-3 gap-1.5">
              {CHARACTER_LIST.map((ch) => {
                const active = ch.id === playerCharacter;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => onSelectPlayerCharacter(ch.id)}
                    className={`rounded-xl p-2 flex flex-col items-center text-center border transition-all ${
                      active
                        ? 'bg-cyan-500/20 border-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.3)]'
                        : 'bg-slate-950/55 border-slate-700/70 hover:border-cyan-500/45'
                    }`}
                  >
                    <CharacterAvatarCanvas characterId={ch.id} size={44} />
                    <div className="text-xs font-black text-white truncate w-full mt-1">
                      {ch.name}
                    </div>
                    <div className="text-[10px] text-cyan-300/80 truncate w-full">
                      {ch.title}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-cyan-500/20 text-[11px] text-slate-400 leading-relaxed">
            支持键盘与原生游戏手柄（十字键/摇杆移动、A/B/×/○ 互换、L2/R2 攻击、L1/R1 防御）。
          </div>
        </section>

        {/* Right: 6-Tier PvE Challenge Ladder + PvP Online Card */}
        <section className="lg:col-span-8 flex flex-col gap-3.5">
          {/* 6-Tier PvE Ladder Card */}
          <div className="orbal-panel rounded-2xl p-4 flex-1 flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h2 className="text-sm font-black tracking-widest uppercase text-cyan-300">
                  2. 单人 AI 阶梯挑战（8 档难度）
                </h2>
                <span className="text-[11px] text-amber-300/90 font-semibold">
                  从 LV.1 罗伯兹主任一路挑战至 LV.8 噩梦·缇欧
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {AI_DIFFICULTY_ORDER.map((diff) => {
                  const preset = AI_PRESETS[diff];
                  const selected = selectedDifficulty === diff;

                  return (
                    <button
                      key={diff}
                      type="button"
                      onClick={() => onSelectDifficulty(diff)}
                      className={`rounded-xl p-2.5 flex items-center gap-2.5 border transition-all text-left ${
                        selected
                          ? 'bg-cyan-500/20 border-cyan-300 shadow-[0_0_18px_rgba(34,211,238,0.28)]'
                          : 'bg-slate-950/60 border-slate-700/70 hover:border-cyan-500/45'
                      }`}
                    >
                      <CharacterAvatarCanvas
                        characterId={preset.characterId}
                        size={48}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5 mb-0.5">
                          <span className="text-sm font-black text-white truncate">
                            {preset.label}
                          </span>
                          <span
                            className={`text-[10px] font-black px-1.5 py-0.5 rounded border shrink-0 ${BADGE_STYLES[diff]}`}
                          >
                            {preset.tag}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300/85 leading-snug line-clamp-2">
                          {preset.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-3.5 pt-3 border-t border-cyan-500/20 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-300">
                当前挑战：<strong className="text-cyan-200">{activePreset.tag} · {activePreset.label}</strong>
              </div>
              <button
                type="button"
                onClick={() => onStartPvE(selectedDifficulty)}
                className="w-full sm:w-auto px-8 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-blue-400 hover:from-cyan-300 hover:to-blue-300 text-slate-950 font-black text-sm tracking-widest uppercase transition shadow-[0_0_24px_rgba(56,189,248,0.5)]"
              >
                开始对战 →
              </button>
            </div>
          </div>

          {/* PvP Online Card */}
          <div className="orbal-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 border-purple-400/35">
            <div>
              <h3 className="text-sm font-black tracking-wider text-purple-200">
                3. 联机双人实时对战（6 位房间码 PvP）
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                服务端统一随机种子同源掉落 · 固定平滑加速 · 断线判负与 Rematch
              </p>
            </div>
            <button
              type="button"
              disabled={!onOpenPvP}
              onClick={onOpenPvP}
              className={`px-5 py-2 rounded-lg text-xs font-black tracking-wider border transition ${
                onOpenPvP
                  ? 'bg-purple-500/25 hover:bg-purple-500/40 border-purple-300 text-purple-100 shadow-[0_0_16px_rgba(192,132,252,0.3)] cursor-pointer'
                  : 'bg-slate-900/60 border-slate-700 text-slate-500 cursor-not-allowed'
              }`}
            >
              进入联机大厅
            </button>
          </div>
        </section>
      </main>

      <footer className="w-full max-w-6xl">
        <KeybindHint />
      </footer>
    </div>
  );
};
