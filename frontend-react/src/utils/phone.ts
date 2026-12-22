export const PHONE_NUMBER_PATTERN = /^09\d{9}$/;
export const PHONE_NUMBER_ERROR = 'Phone number must be exactly 11 digits and start with 09';

export const sanitizePhoneNumberInput = (value: string) =>
  value.replace(/\D/g, '').slice(0, 11);

export const isValidPhoneNumber = (value: string) =>
  PHONE_NUMBER_PATTERN.test(value.trim());
