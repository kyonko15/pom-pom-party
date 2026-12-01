import React, { useEffect, useState } from 'react';

const KEYBOARD_ITEMS = [
  { keys: '← → / A D', desc: '移动' },
  { keys: '↑ / W / Z / Space', desc: '上下互换' },
  { keys: '↓ / S', desc: '软降' },
  { keys: 'X / J / Q', desc: '攻击 (+N行)' },
  { keys: 'C / K / E', desc: '防御 (-N行)' },
];

const GAMEPAD_ITEMS = [
  { keys: '十字键 / 左摇杆', desc: '移动 / 软降' },
  { keys: 'A / B / × / ○', desc: '上下互换' },
  { keys: 'L2 / R2', desc: '攻击 (+N行)' },
  { keys: 'L1 / R1', desc: '防御 (-N行)' },
  { keys: 'Start', desc: '暂停' },
];

export const KeybindHint: React.FC = () => {
  const [gamepadName, setGamepadName] = useState<string | null>(null);

  useEffect(() => {
    const checkPads = () => {
      if (!navigator.getGamepads) return;
      const pads = navigator.getGamepads();
      for (let i = 0; i < pads.length; i++) {
        const p = pads[i];
        if (p && p.connected) {
          setGamepadName(p.id.slice(0, 26));
          return;
        }
      }
      setGamepadName(null);
    };

    checkPads();
    window.addEventListener('gamepadconnected', checkPads);
    window.addEventListener('gamepaddisconnected', checkPads);
    const interval = window.setInterval(checkPads, 1500);
    return () => {
      window.removeEventListener('gamepadconnected', checkPads);
      window.removeEventListener('gamepaddisconnected', checkPads);
      window.clearInterval(interval);
    };
  }, []);

  const items = gamepadName ? GAMEPAD_ITEMS : KEYBOARD_ITEMS;

  return (
    <div className="orbal-panel rounded-lg px-4 py-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs">
      <span
        className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
          gamepadName
            ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
            : 'bg-slate-900/70 border-cyan-500/30 text-cyan-300/80'
        }`}
        title={gamepadName ? `已连接手柄：${gamepadName}` : '支持 Xbox / PlayStation / Switch 手柄即插即用'}
      >
        {gamepadName ? '🎮 手柄已连接' : '⌨ 键盘 / 🎮 支持手柄'}
      </span>

      {items.map((item) => (
        <div key={item.desc} className="flex items-center gap-1.5">
          <kbd className="px-1.5 py-0.5 rounded bg-cyan-950/90 border border-cyan-400/50 text-cyan-200 font-mono text-[11px] font-semibold">
            {item.keys}
          </kbd>
          <span className="text-slate-300">{item.desc}</span>
        </div>
      ))}
    </div>
  );
};
