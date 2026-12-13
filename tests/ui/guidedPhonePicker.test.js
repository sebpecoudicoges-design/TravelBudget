import { describe, expect, it } from 'vitest';
import { internationalPhone, splitInternationalPhone } from '../../public/guided-setup/phone-picker.js';

describe('optional international phone in guided account settings', () => {
  it('normalizes local and international input without adding the country prefix twice', () => {
    expect(internationalPhone('', 'FR')).toBe('');
    expect(internationalPhone('06 00 00 00 00', 'FR')).toBe('+33600000000');
    expect(internationalPhone('87 00 00 00', 'PF')).toBe('+68987000000');
    expect(internationalPhone('+689 87 00 00 00', 'FR')).toBe('+68987000000');
    expect(internationalPhone('00689 (87) 00-00-00', 'FR')).toBe('+68987000000');
    expect(internationalPhone('06 0000 0000', 'IT')).toBe('+390600000000');
  });
  it('detects the prefix, preserving the chosen region when several share it', () => {
    expect(splitInternationalPhone('+68987000000', 'FR')).toEqual({region:'PF',number:'87000000'});
    expect(splitInternationalPhone('+14165550100', 'CA')).toEqual({region:'CA',number:'4165550100'});
  });
});
