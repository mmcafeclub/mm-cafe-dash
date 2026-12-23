import type { GuestMember, GuestTypeId, HairStyle, OutfitStyle } from '../core/types.ts';
import { rand, randChoice } from './rng.ts';

const SKIN_TONES = ['#FCE3CF', '#F5D3B8', '#E9BE9A', '#F9DCC4', '#D7A37B', '#F0C7A8'] as const;
const HAIR_TONES = [
  '#221C1E',
  '#3A2A24',
  '#5C3D2E',
  '#7D5236',
  '#4A3842',
  '#2B2833',
  '#8C6239',
  '#5E2A2A',
] as const;

const SUIT_COLORS = ['#2A313D', '#353C4A', '#44353C', '#2E3A36', '#4A433C'] as const;
const TIE_COLORS = ['#A8202C', '#7A1F4B', '#2F5572', '#B58320', '#3F6A58'] as const;
const DRESS_COLORS = ['#C84B5B', '#7A2E4F', '#3E6E5F', '#D29B3F', '#5E6E8A', '#D67C8C', '#4A4058'] as const;
const CASUAL_COLORS = ['#4C6D8A', '#B85A64', '#587E6B', '#C98A42', '#6C647E', '#3A3437', '#8A5244', '#6D8596'] as const;
const BLOUSE_COLORS = ['#FBF6EE', '#F4DFE4', '#E0EAF2', '#EFE8D8', '#E5EFE8'] as const;
const HOODIE_COLORS = ['#5C6B73', '#8C4A52', '#4F6D5E', '#6D5C7A', '#B07B4A', '#3B4252'] as const;
const KID_COLORS = ['#E06B58', '#4F9A8A', '#E3AC3B', '#6A83C9', '#DC6E90'] as const;

const HAIR_ALL_F: HairStyle[] = ['long_wavy', 'sleek_bob', 'high_ponytail', 'half_up', 'top_bun', 'braid_side'];
const HAIR_ALL_M: HairStyle[] = ['short_textured', 'side_part', 'curly_crop', 'spiky_fade'];

export function createGuestMember(typeKey: GuestTypeId, indexInGroup: number, groupSize: number): GuestMember {
  const isKid = typeKey === 'family' && groupSize >= 3 && indexInGroup >= 2;
  let outfit: OutfitStyle = 'smart_casual';
  let outfitPrimary: string = randChoice(CASUAL_COLORS);
  let outfitSecondary: string = '#FBF6EE';
  let hairStyle: HairStyle = randChoice([...HAIR_ALL_F, ...HAIR_ALL_M]);
  let glasses = rand() < 0.2;
  let accessory: GuestMember['accessory'] = 'none';

  switch (typeKey) {
    case 'office':
      if (indexInGroup % 2 === 0) {
        outfit = 'suit_tie';
        outfitPrimary = randChoice(SUIT_COLORS);
        outfitSecondary = randChoice(TIE_COLORS);
        hairStyle = randChoice(['side_part', 'short_textured', 'spiky_fade']);
        glasses = rand() < 0.42;
        accessory = rand() < 0.65 ? 'watch' : 'none';
      } else {
        outfit = 'office_blouse';
        outfitPrimary = randChoice(BLOUSE_COLORS);
        outfitSecondary = randChoice(SUIT_COLORS);
        hairStyle = randChoice(['sleek_bob', 'top_bun', 'half_up', 'high_ponytail']);
        glasses = rand() < 0.35;
        accessory = rand() < 0.5 ? 'earrings' : 'watch';
      }
      break;

    case 'critic':
      outfit = indexInGroup === 0 ? 'evening_chic' : 'suit_tie';
      outfitPrimary = '#241C20';
      outfitSecondary = '#D49A24';
      hairStyle = indexInGroup === 0 ? randChoice(['sleek_bob', 'side_part', 'top_bun']) : randChoice(['side_part', 'short_textured']);
      glasses = true;
      accessory = 'pin';
      break;

    case 'student':
      outfit = 'school_uniform';
      outfitPrimary = rand() < 0.55 ? '#FBF7F0' : '#2C3448';
      outfitSecondary = rand() < 0.6 ? '#A8202C' : '#35496E';
      hairStyle = randChoice(['high_ponytail', 'sleek_bob', 'braid_side', 'short_textured', 'spiky_fade', 'curly_crop']);
      glasses = rand() < 0.22;
      accessory = rand() < 0.35 ? 'bowtie' : 'none';
      break;

    case 'couple':
      if (indexInGroup === 0) {
        outfit = rand() < 0.7 ? 'summer_dress' : 'evening_chic';
        outfitPrimary = randChoice(DRESS_COLORS);
        outfitSecondary = '#FBF5EA';
        hairStyle = randChoice(['long_wavy', 'half_up', 'sleek_bob', 'top_bun']);
        accessory = rand() < 0.75 ? 'earrings' : 'scarf';
        glasses = rand() < 0.1;
      } else {
        outfit = rand() < 0.65 ? 'smart_casual' : 'suit_tie';
        outfitPrimary = randChoice(['#2E3540', '#4A3830', '#38504A', '#4A433C']);
        outfitSecondary = randChoice(['#F7EFE2', '#DFC9A6', '#A8202C']);
        hairStyle = randChoice(['short_textured', 'side_part', 'curly_crop']);
        accessory = 'watch';
      }
      break;

    case 'family':
      if (isKid) {
        outfit = 'kid_outfit';
        outfitPrimary = randChoice(KID_COLORS);
        outfitSecondary = '#FFF8EE';
        hairStyle = randChoice(['curly_crop', 'high_ponytail', 'sleek_bob', 'spiky_fade']);
        glasses = rand() < 0.1;
      } else if (indexInGroup === 0) {
        outfit = 'summer_dress';
        outfitPrimary = randChoice(['#C85A68', '#527B6D', '#6D7A96', '#C9974A']);
        outfitSecondary = '#FFF8EE';
        hairStyle = randChoice(['half_up', 'top_bun', 'long_wavy', 'sleek_bob']);
        accessory = rand() < 0.5 ? 'scarf' : 'earrings';
      } else {
        outfit = 'smart_casual';
        outfitPrimary = randChoice(['#3C5060', '#5E4B3E', '#485A4F']);
        outfitSecondary = '#FBF6EE';
        hairStyle = randChoice(['short_textured', 'side_part']);
        glasses = rand() < 0.35;
      }
      break;

    case 'commuter':
      outfit = rand() < 0.6 ? 'suit_tie' : 'office_blouse';
      outfitPrimary = randChoice(SUIT_COLORS);
      outfitSecondary = randChoice(['#C41E2A', '#E3B04B', '#7A1F4B']);
      hairStyle = randChoice(['short_textured', 'side_part', 'high_ponytail', 'sleek_bob']);
      accessory = 'watch';
      glasses = rand() < 0.38;
      break;

    case 'party':
      if (indexInGroup % 3 === 0) {
        outfit = 'evening_chic';
        outfitPrimary = randChoice(['#7A1F4B', '#9E2432', '#262126', '#334E46']);
        outfitSecondary = '#E3B04B';
        hairStyle = randChoice(['long_wavy', 'top_bun', 'half_up', 'side_part']);
        accessory = rand() < 0.6 ? 'earrings' : 'bowtie';
      } else if (indexInGroup % 3 === 1) {
        outfit = 'smart_casual';
        outfitPrimary = randChoice(CASUAL_COLORS);
        outfitSecondary = '#FBF5EC';
        hairStyle = randChoice(['short_textured', 'spiky_fade', 'curly_crop']);
        accessory = rand() < 0.45 ? 'scarf' : 'watch';
      } else {
        outfit = 'summer_dress';
        outfitPrimary = randChoice(DRESS_COLORS);
        outfitSecondary = '#FFF7EA';
        hairStyle = randChoice(['braid_side', 'high_ponytail', 'sleek_bob']);
        accessory = 'earrings';
      }
      break;

    case 'regular':
      outfit = rand() < 0.5 ? 'smart_casual' : (rand() < 0.5 ? 'office_blouse' : 'summer_dress');
      outfitPrimary = randChoice(['#6B4E3F', '#7A2E4F', '#3F6E5D', '#3D4B5E', '#A84244']);
      outfitSecondary = '#F9F0E1';
      hairStyle = randChoice(['side_part', 'sleek_bob', 'half_up', 'short_textured', 'long_wavy']);
      accessory = rand() < 0.55 ? 'scarf' : 'pin';
      glasses = rand() < 0.3;
      break;

    case 'casual':
    default:
      if (rand() < 0.38) {
        outfit = 'casual_hoodie';
        outfitPrimary = randChoice(HOODIE_COLORS);
        outfitSecondary = '#F7EFE2';
        hairStyle = randChoice(['short_textured', 'curly_crop', 'spiky_fade', 'high_ponytail']);
      } else if (rand() < 0.55) {
        outfit = 'summer_dress';
        outfitPrimary = randChoice(DRESS_COLORS);
        outfitSecondary = '#FFF7EA';
        hairStyle = randChoice(['long_wavy', 'sleek_bob', 'braid_side', 'half_up']);
        accessory = rand() < 0.4 ? 'earrings' : 'none';
      } else {
        outfit = 'smart_casual';
        outfitPrimary = randChoice(CASUAL_COLORS);
        outfitSecondary = '#F7EFE2';
        hairStyle = randChoice([...HAIR_ALL_F, ...HAIR_ALL_M]);
        accessory = rand() < 0.25 ? 'scarf' : 'none';
      }
      break;
  }

  return {
    skinColor: randChoice(SKIN_TONES),
    hairColor: randChoice(HAIR_TONES),
    hairStyle,
    outfit,
    outfitPrimary,
    outfitSecondary,
    glasses,
    accessory,
    blinkOffset: rand() * 5.0,
  };
}
