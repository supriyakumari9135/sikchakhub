export interface PhoneValidationResult {
  valid: boolean;
  e164?: string;
  greentickTo?: string;
  error?: string;
}

/**
 * Validates and normalizes mobile numbers into E.164 format (+91XXXXXXXXXX for India).
 * Rejects incomplete, invalid, or repeated dummy numbers.
 */
export function validateAndNormalizePhone(rawPhone?: string | null): PhoneValidationResult {
  if (!rawPhone || typeof rawPhone !== 'string') {
    return { valid: false, error: 'Phone number is missing.' };
  }

  // Strip spaces, dashes, parentheses, dots
  let cleaned = rawPhone.trim().replace(/[\s\-().]/g, '');
  if (!cleaned) {
    return { valid: false, error: 'Phone number is empty.' };
  }

  // Handle 00 prefix -> +
  if (cleaned.startsWith('00')) {
    cleaned = `+${cleaned.slice(2)}`;
  }

  // Reject non-numeric characters (except leading +)
  if (!/^\+?\d+$/.test(cleaned)) {
    return { valid: false, error: 'Phone number contains invalid characters.' };
  }

  let e164 = '';

  if (cleaned.startsWith('+')) {
    // Already has country code
    if (cleaned.startsWith('+91')) {
      const national = cleaned.slice(3);
      if (!/^[6-9]\d{9}$/.test(national)) {
        return { valid: false, error: 'Invalid Indian mobile number (+91 must be followed by 10 digits starting with 6-9).' };
      }
      e164 = `+91${national}`;
    } else if (/^\+[1-9]\d{7,14}$/.test(cleaned)) {
      e164 = cleaned;
    } else {
      return { valid: false, error: 'Invalid international E.164 phone number.' };
    }
  } else {
    // No leading +
    if (/^0[6-9]\d{9}$/.test(cleaned)) {
      e164 = `+91${cleaned.slice(1)}`;
    } else if (/^[6-9]\d{9}$/.test(cleaned)) {
      e164 = `+91${cleaned}`;
    } else if (/^91[6-9]\d{9}$/.test(cleaned)) {
      e164 = `+${cleaned}`;
    } else {
      return { valid: false, error: 'Phone number must be a valid 10-digit Indian mobile number or E.164 number.' };
    }
  }

  // Reject obvious dummy/repeated digit numbers in production (e.g. +919999999999 or +910000000000)
  const digitsOnly = e164.slice(1);
  const nationalTen = digitsOnly.slice(-10);
  if (/^(\d)\1{9}$/.test(nationalTen)) {
    return { valid: false, error: 'Invalid repeated-digit placeholder phone number.' };
  }

  return {
    valid: true,
    e164,
    greentickTo: digitsOnly, // e.g. 919876543210 as expected by GreenTick POST /v1/messages
  };
}
