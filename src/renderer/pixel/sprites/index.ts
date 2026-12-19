import type { PixelSpriteSet } from '../pixelSprites';
import { ACHIEVEMENT_SPRITES } from './achievementSprites';
import { DOOR_SPRITES, EMBLEM_SPRITES, RESIDENT_SPRITES, WARE_SPRITES } from './miscSprites';
import { RELIC_SPRITES_A } from './relicSpritesA';
import { RELIC_SPRITES_B } from './relicSpritesB';

/** Every hand-drawn sprite set, by the folder its paintings live in (`assets/ui/<set>/`). */
export const PIXEL_SPRITE_SETS: Readonly<Record<string, PixelSpriteSet>> = {
  relics: { ...RELIC_SPRITES_A, ...RELIC_SPRITES_B },
  achievements: ACHIEVEMENT_SPRITES,
  wares: WARE_SPRITES,
  residents: RESIDENT_SPRITES,
  emblems: EMBLEM_SPRITES,
  doors: DOOR_SPRITES,
};
