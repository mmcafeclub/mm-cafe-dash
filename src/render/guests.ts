import type { GuestMember, GuestTypeId } from '../core/types.ts';
import { drawHeartShape, drawRoundedRect } from './primitives.ts';

export interface GuestDrawOpts {
  mood?: 'happy' | 'neutral' | 'angry';
  facing?: 'front' | 'back' | 'left' | 'right';
  guestType?: GuestTypeId;
  scale?: number;
  bob?: number;
  clock?: number;
  readingMenu?: boolean;
  isVip?: boolean;
  isRegular?: boolean;
  isImpatient?: boolean;
}

/**
 * Rich, diverse Western-bistro customer character renderer.
 * 8 distinct outfits, 10 hairstyles, glasses, accessories, blinking eyes,
 * natural blush & expressions, menu booklet, VIP pin, and rush-regular watch badge.
 */
export function drawGuestAvatar(
  ctx: CanvasRenderingContext2D,
  member: GuestMember,
  x: number,
  y: number,
  opts: GuestDrawOpts = {},
): void {
  const {
    mood = 'happy',
    facing = 'front',
    scale = 1,
    bob = 0,
    clock = 0,
    readingMenu = false,
    isVip = false,
    isRegular = false,
    isImpatient = false,
  } = opts;

  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(scale, scale);
  const flip = facing === 'left' ? -1 : 1;
  ctx.scale(flip, 1);

  // Soft contact shadow
  ctx.fillStyle = 'rgba(28, 23, 25, 0.16)';
  ctx.beginPath();
  ctx.ellipse(0, 18.5, 14, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Back hair layer for long hairstyles
  if (facing !== 'back') {
    if (member.hairStyle === 'long_wavy') {
      ctx.fillStyle = member.hairColor;
      ctx.strokeStyle = '#1C1719';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-13, -10);
      ctx.quadraticCurveTo(-17, 2, -13, 12);
      ctx.lineTo(13, 12);
      ctx.quadraticCurveTo(17, 2, 13, -10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (member.hairStyle === 'high_ponytail') {
      ctx.fillStyle = member.hairColor;
      ctx.strokeStyle = '#1C1719';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(facing === 'right' ? -11 : 10, -17, 6.5, 11, facing === 'right' ? 0.35 : -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (member.hairStyle === 'braid_side') {
      ctx.fillStyle = member.hairColor;
      ctx.strokeStyle = '#1C1719';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(10.5, -5 + i * 5.2, 3.6 - i * 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = '#C41E2A';
      ctx.beginPath();
      ctx.arc(10.5, 9, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Distinct outfit torso
  drawOutfit(ctx, member, facing);

  // Neck
  ctx.fillStyle = member.skinColor;
  ctx.fillRect(-3.5, -2.5, 7, 4.5);

  // Head
  ctx.fillStyle = member.skinColor;
  ctx.strokeStyle = '#241C1A';
  ctx.lineWidth = 1.75;
  ctx.beginPath();
  ctx.arc(0, -11.5, 12.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Earrings (visible on front/side)
  if (facing !== 'back' && member.accessory === 'earrings') {
    ctx.fillStyle = '#E3B04B';
    ctx.beginPath();
    ctx.arc(-11.2, -9, 1.7, 0, Math.PI * 2);
    ctx.arc(11.2, -9, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Hairstyle crown & bangs
  drawHair(ctx, member, facing);

  // Face details
  if (facing !== 'back') {
    const shift = facing === 'right' ? 3.2 : 0;
    const isBlinking = Math.sin((clock + member.blinkOffset) * 1.45) > 0.985;

    ctx.fillStyle = '#1C1719';
    ctx.strokeStyle = '#1C1719';
    if (mood === 'angry') {
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(shift - 6.2, -13);
      ctx.lineTo(shift - 2.2, -10.8);
      ctx.moveTo(shift + 6.2, -13);
      ctx.lineTo(shift + 2.2, -10.8);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(shift - 3.8, -9.2, 1.5, 0, Math.PI * 2);
      ctx.arc(shift + 3.8, -9.2, 1.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (isBlinking) {
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(shift - 5.5, -10);
      ctx.lineTo(shift - 2, -10);
      ctx.moveTo(shift + 2, -10);
      ctx.lineTo(shift + 5.5, -10);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.ellipse(shift - 3.9, -10, 1.75, 2.1, 0, 0, Math.PI * 2);
      ctx.ellipse(shift + 3.9, -10, 1.75, 2.1, 0, 0, Math.PI * 2);
      ctx.fill();
      // Eye sparkle
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(shift - 4.4, -10.7, 0.7, 0, Math.PI * 2);
      ctx.arc(shift + 3.4, -10.7, 0.7, 0, Math.PI * 2);
      ctx.fill();
    }

    // Stylish glasses
    if (member.glasses) {
      ctx.strokeStyle = '#3B2C26';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(shift - 3.9, -9.8, 3.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(shift + 3.9, -9.8, 3.2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(shift - 0.7, -9.8);
      ctx.lineTo(shift + 0.7, -9.8);
      ctx.stroke();
    }

    // Rosy happy cheeks
    if (mood === 'happy') {
      ctx.fillStyle = 'rgba(234, 116, 132, 0.44)';
      ctx.beginPath();
      ctx.ellipse(shift - 7.1, -6.9, 2.4, 1.4, 0, 0, Math.PI * 2);
      ctx.ellipse(shift + 7.1, -6.9, 2.4, 1.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mouth
    ctx.strokeStyle = '#4A2B26';
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (mood === 'happy') {
      ctx.arc(shift, -6.6, 2.9, 0.15, Math.PI - 0.15);
    } else if (mood === 'angry') {
      ctx.arc(shift, -2.4, 2.8, Math.PI + 0.2, -0.2);
    } else {
      ctx.moveTo(shift - 2.3, -5.2);
      ctx.lineTo(shift + 2.3, -5.2);
    }
    ctx.stroke();
  }

  // Archetype status marker (grounded Western-bistro cues)
  if (isVip) {
    // Gold Food Critic Emblem / Lapel Star
    ctx.fillStyle = '#E3B04B';
    ctx.strokeStyle = '#6E4C06';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-7, -25);
    ctx.lineTo(-4, -30.5);
    ctx.lineTo(0, -27);
    ctx.lineTo(4, -30.5);
    ctx.lineTo(7, -25);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (isImpatient) {
    // Small crimson pocket-watch indicator on Rush Regular / Executive
    ctx.fillStyle = '#FBF4EA';
    ctx.strokeStyle = '#C41E2A';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(11.5, -23.5, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(11.5, -23.5);
    ctx.lineTo(11.5, -26.5);
    ctx.moveTo(11.5, -23.5);
    ctx.lineTo(13.8, -22.5);
    ctx.stroke();
  } else if (isRegular) {
    drawHeartShape(ctx, 11, -26, 6.2, '#C41E2A');
  }

  // Open bistro menu while browsing
  if (readingMenu) {
    ctx.fillStyle = '#FBF4EA';
    ctx.strokeStyle = '#7A1F4B';
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, -10, 1, 20, 13, 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, 1);
    ctx.lineTo(0, 14);
    ctx.stroke();
    ctx.strokeStyle = '#C41E2A';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-7, 5);
    ctx.lineTo(-2.5, 5);
    ctx.moveTo(2.5, 5);
    ctx.lineTo(7, 5);
    ctx.stroke();
  }

  ctx.restore();
}

function drawOutfit(ctx: CanvasRenderingContext2D, m: GuestMember, facing: string): void {
  const isBack = facing === 'back';
  ctx.strokeStyle = '#241C1A';
  ctx.lineWidth = 1.7;

  // Base shoulders / torso
  if (m.outfit === 'summer_dress' || m.outfit === 'evening_chic') {
    ctx.fillStyle = m.outfitPrimary;
    ctx.beginPath();
    ctx.moveTo(-9, 0);
    ctx.lineTo(9, 0);
    ctx.lineTo(14.5, 18.5);
    ctx.lineTo(-14.5, 18.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (!isBack) {
      // Straps / neckline trim
      ctx.fillStyle = m.skinColor;
      ctx.beginPath();
      ctx.arc(0, 1, 5.2, 0, Math.PI, false);
      ctx.fill();
      // Waist ribbon / belt
      ctx.fillStyle = m.outfitSecondary;
      ctx.fillRect(-10.5, 9, 21, 2.8);
      if (m.outfit === 'evening_chic') {
        ctx.fillStyle = '#E3B04B';
        ctx.beginPath();
        ctx.arc(0, 10.4, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return;
  }

  if (m.outfit === 'kid_outfit') {
    ctx.fillStyle = m.outfitPrimary;
    drawRoundedRect(ctx, -9.5, 2, 19, 15, 6);
    ctx.fill();
    ctx.stroke();
    if (!isBack) {
      ctx.fillStyle = m.outfitSecondary;
      ctx.beginPath();
      ctx.arc(0, 2, 4.2, 0, Math.PI, false);
      ctx.fill();
    }
    return;
  }

  // Standard jacket / sweater / shirt silhouette
  ctx.fillStyle = m.outfitPrimary;
  drawRoundedRect(ctx, -11.5, 0, 23, 18.5, 7);
  ctx.fill();
  ctx.stroke();

  if (isBack) return;

  switch (m.outfit) {
    case 'suit_tie':
      // Crisp shirt V & tailored lapels
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(-4.8, 0);
      ctx.lineTo(4.8, 0);
      ctx.lineTo(0, 10.5);
      ctx.closePath();
      ctx.fill();
      // Tie
      ctx.fillStyle = m.outfitSecondary;
      ctx.beginPath();
      ctx.moveTo(-1.8, 2);
      ctx.lineTo(1.8, 2);
      ctx.lineTo(2.4, 12.5);
      ctx.lineTo(0, 15.5);
      ctx.lineTo(-2.4, 12.5);
      ctx.closePath();
      ctx.fill();
      // Pocket square
      ctx.fillStyle = '#FBF4EA';
      ctx.fillRect(4.5, 6.2, 4, 2);
      break;

    case 'office_blouse':
      // Blazer cardigan sides
      ctx.fillStyle = m.outfitSecondary;
      ctx.fillRect(-11, 0, 5.5, 17.5);
      ctx.fillRect(5.5, 0, 5.5, 17.5);
      // Scarf or pearl dot
      ctx.fillStyle = '#E3B04B';
      ctx.beginPath();
      ctx.arc(0, 5, 1.8, 0, Math.PI * 2);
      ctx.fill();
      break;

    case 'school_uniform':
      // White collar + crisp ribbon/tie
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(-8, 0);
      ctx.lineTo(8, 0);
      ctx.lineTo(0, 7);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#3A2E28';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = m.outfitSecondary;
      ctx.beginPath();
      ctx.moveTo(-4.2, 4);
      ctx.lineTo(4.2, 4);
      ctx.lineTo(0, 7.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(-1.4, 6.5, 2.8, 5);
      break;

    case 'casual_hoodie':
      // Drawstrings & front pocket seam
      ctx.strokeStyle = m.outfitSecondary;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-3.2, 1);
      ctx.lineTo(-3.2, 9);
      ctx.moveTo(3.2, 1);
      ctx.lineTo(3.2, 9);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.moveTo(-6.5, 13.5);
      ctx.lineTo(6.5, 13.5);
      ctx.stroke();
      break;

    case 'smart_casual':
      // Open overshirt & tee center
      ctx.fillStyle = m.outfitSecondary;
      ctx.fillRect(-4.2, 0.8, 8.4, 16.5);
      break;
  }

  // Optional accessories
  if (m.accessory === 'scarf') {
    ctx.fillStyle = '#C41E2A';
    drawRoundedRect(ctx, -8.5, -1, 17, 4.4, 2);
    ctx.fill();
    ctx.fillRect(2, 2.5, 4.2, 8.5);
  } else if (m.accessory === 'pin') {
    ctx.fillStyle = '#E3B04B';
    ctx.beginPath();
    ctx.arc(-6, 5.5, 2.1, 0, Math.PI * 2);
    ctx.fill();
  } else if (m.accessory === 'bowtie') {
    ctx.fillStyle = '#8E1B22';
    ctx.beginPath();
    ctx.moveTo(-4, 2.5);
    ctx.lineTo(0, 4);
    ctx.lineTo(-4, 5.5);
    ctx.closePath();
    ctx.moveTo(4, 2.5);
    ctx.lineTo(0, 4);
    ctx.lineTo(4, 5.5);
    ctx.closePath();
    ctx.fill();
  }
}

function drawHair(ctx: CanvasRenderingContext2D, m: GuestMember, facing: string): void {
  ctx.fillStyle = m.hairColor;
  ctx.strokeStyle = '#1C1719';
  ctx.lineWidth = 1.65;

  if (facing === 'back') {
    ctx.beginPath();
    ctx.arc(0, -12, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (m.hairStyle === 'top_bun') {
      ctx.beginPath();
      ctx.arc(0, -26, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    return;
  }

  const shift = facing === 'right' ? -1.4 : 0;
  ctx.beginPath();
  ctx.arc(shift, -14, 13, Math.PI * 0.92, Math.PI * 2.08);

  if (m.hairStyle === 'sleek_bob' || m.hairStyle === 'long_wavy' || m.hairStyle === 'half_up') {
    ctx.lineTo(13.5, -3);
    ctx.lineTo(8.5, -8.5);
    ctx.lineTo(2, -12);
    ctx.lineTo(-4, -9.5);
    ctx.lineTo(-10, -12);
    ctx.lineTo(-13.5, -3);
  } else if (m.hairStyle === 'spiky_fade') {
    ctx.lineTo(12, -13);
    ctx.lineTo(6, -21);
    ctx.lineTo(2, -16);
    ctx.lineTo(-2, -23);
    ctx.lineTo(-7, -17);
    ctx.lineTo(-12, -13);
  } else if (m.hairStyle === 'curly_crop') {
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    for (const [cx, cy] of [[-9, -20], [-4, -24], [2, -25], [8, -22], [11, -17]]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    drawHairSheen(ctx);
    return;
  } else if (m.hairStyle === 'side_part') {
    ctx.lineTo(11.5, -11);
    ctx.lineTo(4, -15.5);
    ctx.lineTo(-9, -11);
  } else {
    ctx.lineTo(11, -12);
    ctx.lineTo(3, -15);
    ctx.lineTo(-5, -12);
    ctx.lineTo(-11, -12);
  }

  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (m.hairStyle === 'top_bun') {
    ctx.beginPath();
    ctx.arc(-1, -27, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  drawHairSheen(ctx);
}

function drawHairSheen(ctx: CanvasRenderingContext2D): void {
  ctx.strokeStyle = 'rgba(255, 250, 240, 0.34)';
  ctx.lineWidth = 2.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, -14.5, 9.2, Math.PI * 1.18, Math.PI * 1.62);
  ctx.stroke();
}
