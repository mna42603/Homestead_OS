import { expect, test } from 'vitest';
import { havenAppearance, havenLogo, hasHavenPalette } from './havenCreek';

test('Kitchen preset selects Georgia and the farm emblem without replacing a user profile',()=>{
  const custom={name:'A different farm',logoDataUrl:'custom'};
  const selected={...custom,...havenAppearance};
  expect(hasHavenPalette(selected)).toBe(true);
  expect(selected.brandFont).toBe('classic');
  expect(selected.logoDataUrl).toBe(custom.logoDataUrl);
  expect(selected.name).toBe(custom.name);
  expect(havenLogo).toMatch(/^data:image\/png;base64,iVBOR/);
  expect(hasHavenPalette({...selected,applyBrandTheme:false})).toBe(false);
  expect(hasHavenPalette({...selected,brandPrimary:'#2f5d50'})).toBe(false);
});
