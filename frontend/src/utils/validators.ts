/**
 * Shared frontend field validation helpers.
 */

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INDIAN_PHONE_REGEX = /^[6-9]\d{9}$/;

export const isValidEmail = (value: string): boolean => EMAIL_REGEX.test(value.trim());

export const isValidIndianPhone = (value: string): boolean => INDIAN_PHONE_REGEX.test(value.trim());

export const isNonEmptyText = (value: string): boolean => value.trim().length > 0;
