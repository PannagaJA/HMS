/**
 * Shared frontend field validation helpers.
 */

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INDIAN_PHONE_REGEX = /^[6-9]\d{9}$/;

export const isValidEmail = (value: string): boolean => EMAIL_REGEX.test(value.trim());

export const isValidIndianPhone = (value: string): boolean => INDIAN_PHONE_REGEX.test(value.trim());

export const isNonEmptyText = (value: string): boolean => value.trim().length > 0;

export const isGatePassExpired = (pass: {
  status?: string;
  expected_return_date?: string;
  return_date?: string;
  expected_return_time?: string;
}): boolean => {
  const status = (pass.status || '').toLowerCase().trim();
  if (status === 'expired') return true;
  if (status !== 'approved') return false;

  const retDate = pass.expected_return_date || pass.return_date;
  if (!retDate) return false;
  const retTime = pass.expected_return_time || '23:59:59';
  const dt = new Date(`${retDate}T${retTime}`);
  if (isNaN(dt.getTime())) return false;
  return dt.getTime() < Date.now();
};

export const getEffectiveGatePassStatus = (pass: {
  status?: string;
  expected_return_date?: string;
  return_date?: string;
  expected_return_time?: string;
}): string => {
  if (isGatePassExpired(pass)) return 'expired';
  return (pass.status || 'pending').toLowerCase().trim();
};
