import type { CharacterId } from '@pom/shared';
import React, { useEffect, useRef } from 'react';
import { drawCharacterBackdrop } from '../renderer/characterPainter';

interface CharacterAvatarCanvasProps {
  characterId: CharacterId;
  size?: number;
  className?: string;
}

export const CharacterAvatarCanvas: React.FC<CharacterAvatarCanvasProps> = ({
  characterId,
  size = 64,
  className = '',
}) => {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    drawCharacterBackdrop(ctx, characterId, size / 2, size / 2 + 2, size * 0.44, 0, 0);
  }, [characterId, size]);

  return (
    <canvas
      ref={ref}
      style={{ width: size, height: size }}
      className={`block shrink-0 ${className}`}
    />
  );
};
