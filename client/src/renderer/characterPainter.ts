import { CHARACTERS, type CharacterId } from '@pom/shared';

/**
 * Renders a stylized chibi character portrait emblem inside the glowing circular
 * halo behind each player's 7x12 checkerboard, dynamically reflecting who is battling
 * (no external images required).
 */
export function drawCharacterBackdrop(
  ctx: CanvasRenderingContext2D,
  characterId: CharacterId,
  cx: number,
  cy: number,
  radius: number,
  time: number,
  dangerLevel: number
): void {
  const char = CHARACTERS[characterId] ?? CHARACTERS.rean;
  const floatY = Math.sin(time * 2.1) * radius * 0.035;

  ctx.save();
  ctx.translate(cx, cy + floatY);

  // Outer translucent orbal halo ring (like in the Trails screenshot!)
  const haloGrad = ctx.createRadialGradient(0, 0, radius * 0.15, 0, 0, radius);
  haloGrad.addColorStop(0, `${char.accentColor}38`);
  haloGrad.addColorStop(0.75, `${char.accentColor}1c`);
  haloGrad.addColorStop(1, `${char.accentColor}00`);
  ctx.fillStyle = haloGrad;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();

  // Crisp glowing ring perimeter
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.88, 0, Math.PI * 2);
  ctx.strokeStyle = dangerLevel > 0.55 ? 'rgba(244, 63, 94, 0.55)' : `${char.accentColor}75`;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Subtle rotating inner orbital arcs
  ctx.save();
  ctx.rotate(time * 0.35);
  ctx.strokeStyle = `${char.secondaryColor}45`;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([radius * 0.3, radius * 0.2]);
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.96, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Draw signature weapon / motif behind chibi silhouette
  ctx.save();
  ctx.globalAlpha = 0.52;
  drawWeaponMotif(ctx, characterId, radius, char.accentColor, char.secondaryColor);
  ctx.restore();

  // Stylized Chibi Character Figure (translucent so Poms always stay 100% readable)
  ctx.save();
  ctx.globalAlpha = 0.58;

  // Back hair (for long-haired characters: Renne, Tio, Elie, Alisa, Altina)
  if (
    characterId === 'renne' ||
    characterId === 'tio' ||
    characterId === 'elie' ||
    characterId === 'alisa' ||
    characterId === 'altina'
  ) {
    ctx.fillStyle = char.hairColor;
    ctx.beginPath();
    ctx.ellipse(0, radius * 0.08, radius * 0.44, radius * 0.56, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Altina's signature twin silver side tails
  if (characterId === 'altina') {
    ctx.fillStyle = char.hairColor;
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(dir * radius * 0.44, radius * 0.22, radius * 0.14, radius * 0.42, dir * -0.18, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Torso / Coat
  ctx.fillStyle = char.outfitColor;
  ctx.beginPath();
  ctx.moveTo(-radius * 0.28, radius * 0.24);
  ctx.lineTo(radius * 0.28, radius * 0.24);
  ctx.lineTo(radius * 0.36, radius * 0.68);
  ctx.lineTo(-radius * 0.36, radius * 0.68);
  ctx.closePath();
  ctx.fill();

  // Outfit collar/tie accent
  ctx.fillStyle = char.accentColor;
  ctx.beginPath();
  ctx.moveTo(-radius * 0.14, radius * 0.24);
  ctx.lineTo(radius * 0.14, radius * 0.24);
  ctx.lineTo(0, radius * 0.45);
  ctx.closePath();
  ctx.fill();

  // Chibi head
  const headY = -radius * 0.14;
  const headR = radius * 0.34;
  ctx.fillStyle = '#fde6d8';
  ctx.beginPath();
  ctx.arc(0, headY, headR, 0, Math.PI * 2);
  ctx.fill();

  // Anime eyes
  const eyeY = headY + headR * 0.08;
  for (const dir of [-1, 1]) {
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.ellipse(dir * headR * 0.38, eyeY, headR * 0.15, headR * 0.19, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = char.eyeColor;
    ctx.beginPath();
    ctx.ellipse(dir * headR * 0.38, eyeY + headR * 0.04, headR * 0.11, headR * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(dir * headR * 0.33, eyeY - headR * 0.05, headR * 0.05, 0, Math.PI * 2);
    ctx.fill();
  }

  // Roberts signature glasses!
  if (characterId === 'roberts') {
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.strokeRect(-headR * 0.56, eyeY - headR * 0.16, headR * 0.38, headR * 0.28);
    ctx.strokeRect(headR * 0.18, eyeY - headR * 0.16, headR * 0.38, headR * 0.28);
    ctx.beginPath();
    ctx.moveTo(-headR * 0.18, eyeY);
    ctx.lineTo(headR * 0.18, eyeY);
    ctx.stroke();
  }

  // Gentle smile / determined mouth
  ctx.strokeStyle = '#7c2d12';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  if (dangerLevel > 0.6) {
    ctx.arc(0, headY + headR * 0.45, headR * 0.1, Math.PI * 1.15, Math.PI * 1.85);
  } else {
    ctx.arc(0, headY + headR * 0.34, headR * 0.12, 0.2, Math.PI - 0.2);
  }
  ctx.stroke();

  // Front hair & bangs
  ctx.fillStyle = char.hairColor;
  ctx.beginPath();
  ctx.arc(0, headY - headR * 0.08, headR * 1.07, Math.PI * 0.92, Math.PI * 2.08);
  // Spiky / sculpted bangs
  ctx.lineTo(headR * 0.72, headY + headR * 0.02);
  ctx.lineTo(headR * 0.42, headY - headR * 0.22);
  ctx.lineTo(headR * 0.14, headY + headR * 0.06);
  ctx.lineTo(-headR * 0.08, headY - headR * 0.25);
  ctx.lineTo(-headR * 0.38, headY + headR * 0.04);
  ctx.lineTo(-headR * 0.75, headY - headR * 0.12);
  ctx.closePath();
  ctx.fill();

  // Renne's signature top ribbon bow
  if (characterId === 'renne') {
    ctx.fillStyle = '#312e81';
    ctx.beginPath();
    ctx.ellipse(-headR * 0.34, headY - headR * 0.98, headR * 0.28, headR * 0.14, -0.3, 0, Math.PI * 2);
    ctx.ellipse(headR * 0.34, headY - headR * 0.98, headR * 0.28, headR * 0.14, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Elie's signature emerald hair ribbon
  if (characterId === 'elie') {
    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.ellipse(-headR * 0.32, headY - headR * 0.96, headR * 0.26, headR * 0.13, -0.28, 0, Math.PI * 2);
    ctx.ellipse(headR * 0.32, headY - headR * 0.96, headR * 0.26, headR * 0.13, 0.28, 0, Math.PI * 2);
    ctx.fill();
  }

  // Alisa's crimson twin side hairclips / ribbon accents
  if (characterId === 'alisa') {
    ctx.fillStyle = '#f43f5e';
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(dir * headR * 0.78, headY - headR * 0.45, headR * 0.2, headR * 0.12, dir * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Altina's Black Rabbit dark-indigo bunny-ear hairbands!
  if (characterId === 'altina') {
    ctx.fillStyle = '#312e81';
    ctx.strokeStyle = '#818cf8';
    ctx.lineWidth = 1.6;
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(dir * headR * 0.52, headY - headR * 1.15, headR * 0.16, headR * 0.38, dir * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Tio's signature cat-ear hair ornaments / Aeon headset
  if (characterId === 'tio') {
    ctx.fillStyle = '#22d3ee';
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * headR * 0.45, headY - headR * 0.85);
      ctx.lineTo(dir * headR * 0.78, headY - headR * 1.18);
      ctx.lineTo(dir * headR * 0.85, headY - headR * 0.65);
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.restore();

  // Subtle character nameplate below halo
  ctx.save();
  ctx.globalAlpha = 0.52;
  ctx.font = `700 ${Math.max(10, Math.round(radius * 0.16))}px "Orbitron", "Microsoft YaHei", sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = char.accentColor;
  ctx.fillText(char.name, 0, radius * 0.83);
  ctx.restore();

  ctx.restore();
}

function drawWeaponMotif(
  ctx: CanvasRenderingContext2D,
  id: CharacterId,
  r: number,
  accent: string,
  secondary: string
): void {
  ctx.strokeStyle = accent;
  ctx.fillStyle = secondary;
  ctx.lineWidth = 3;

  if (id === 'renne') {
    // Crescent golden scythe silhouette
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(r * 0.45, -r * 0.65);
    ctx.lineTo(-r * 0.42, r * 0.72);
    ctx.stroke();

    ctx.fillStyle = 'rgba(251, 191, 36, 0.45)';
    ctx.beginPath();
    ctx.arc(-r * 0.1, -r * 0.1, r * 0.72, Math.PI * 0.72, Math.PI * 1.52);
    ctx.arc(r * 0.12, -r * 0.05, r * 0.56, Math.PI * 1.48, Math.PI * 0.78, true);
    ctx.closePath();
    ctx.fill();
  } else if (id === 'rean') {
    // Tachi blade diagonal slash
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-r * 0.65, r * 0.45);
    ctx.lineTo(r * 0.68, -r * 0.35);
    ctx.stroke();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.62, -0.4, 0.9);
    ctx.stroke();
  } else if (id === 'tio') {
    // Orbal staff diamond prism
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(r * 0.55, -r * 0.7);
    ctx.lineTo(r * 0.35, r * 0.7);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(r * 0.55, -r * 0.85);
    ctx.lineTo(r * 0.7, -r * 0.65);
    ctx.lineTo(r * 0.55, -r * 0.45);
    ctx.lineTo(r * 0.4, -r * 0.65);
    ctx.closePath();
    ctx.stroke();
  } else if (id === 'alisa') {
    // Glowing Reinford Orbal Bow & energy arrow
    ctx.strokeStyle = '#fb7185';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(-r * 0.12, 0, r * 0.72, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.stroke();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.35, 0);
    ctx.lineTo(r * 0.72, 0);
    ctx.lineTo(r * 0.54, -r * 0.12);
    ctx.moveTo(r * 0.72, 0);
    ctx.lineTo(r * 0.54, r * 0.12);
    ctx.stroke();
  } else if (id === 'altina') {
    // Claimh Solais twin floating obsidian/cyan geometric wings
    ctx.strokeStyle = '#818cf8';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
    ctx.lineWidth = 2.4;
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * r * 0.28, -r * 0.15);
      ctx.lineTo(dir * r * 0.82, -r * 0.62);
      ctx.lineTo(dir * r * 0.68, r * 0.32);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else if (id === 'elie') {
    // SSS Orbal Gun & emerald wind crest
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.64, Math.PI * 0.15, Math.PI * 1.45);
    ctx.stroke();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.52, -r * 0.38);
    ctx.lineTo(r * 0.58, -r * 0.38);
    ctx.lineTo(r * 0.58, -r * 0.18);
    ctx.stroke();
  } else if (id === 'olivier') {
    // Elegant bard lute & golden musical arc motif for Olivier!
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(r * 0.56, -r * 0.68);
    ctx.lineTo(-r * 0.36, r * 0.55);
    ctx.stroke();
    ctx.fillStyle = 'rgba(251, 113, 133, 0.36)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.22, r * 0.32, r * 0.3, r * 0.22, -0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // Hex orbal circuit sigil for Lloyd / Roberts
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const x = Math.cos(a) * r * 0.68;
      const y = Math.sin(a) * r * 0.68;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }
}
