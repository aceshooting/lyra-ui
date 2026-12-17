import { type LyraPhoneNumberAdapter } from '../src/components/lr-phone-input.js';

export const TEST_FLAG_SRC = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"%3E%3C/svg%3E';

export const adapter: LyraPhoneNumberAdapter = {
  countries: [
    { code: 'LU', callingCode: '352' },
    { code: 'FR', callingCode: '33' },
  ],
  parse(input, country) {
    const digits = input.replace(/\D/g, '');
    if (!digits) return { status: 'empty' };
    if (digits.length < 6) return { status: 'incomplete', formatted: input };
    if (digits.endsWith('000000')) return { status: 'invalid', formatted: input };
    const callingCode = country === 'FR' ? '33' : '352';
    const national = digits.replace(new RegExp(`^${callingCode}`), '').replace(/^0/, '');
    return {
      status: 'valid',
      e164: `+${callingCode}${national}`,
      country,
      formatted: national.replace(/(\d{3})(?=\d)/g, '$1 '),
    };
  },
};
