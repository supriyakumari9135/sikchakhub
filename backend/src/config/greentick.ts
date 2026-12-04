export interface GreenTickConfig {
  enabled: boolean;
  apiKey: string;
  apiBaseUrl: string;
  apiVersion: string;
  phoneNumberRef: string;
  webhookSecret: string;
  registrationTemplate: string;
  shortlistTemplate: string;
  templateLanguage: string;
  requestTimeoutMs: number;
  maxRetries: number;
}

export function redactSecret(value?: string | null): string {
  if (!value) return '[NOT_SET]';
  if (value.length <= 8) return '****';
  return `${value.slice(0, 6)}...${value.slice(-4)}`;
}

export function isValidHttpsApiUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    // Block localhost/private metadata IPs in production to prevent SSRF
    const host = parsed.hostname.toLowerCase();
    if (
      process.env.NODE_ENV === 'production' &&
      (host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '169.254.169.254' ||
        host.startsWith('10.') ||
        host.startsWith('192.168.'))
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function getGreenTickConfig(): GreenTickConfig {
  const enabled = String(process.env.GREENTICK_ENABLED || 'false').toLowerCase() === 'true';
  const apiBaseUrl = (process.env.GREENTICK_API_BASE_URL || 'https://api.greentick.ai/v1').replace(/\/+$/, '');
  return {
    enabled,
    apiKey: (process.env.GREENTICK_API_KEY || '').trim(),
    apiBaseUrl,
    apiVersion: (process.env.GREENTICK_API_VERSION || 'v1').trim(),
    phoneNumberRef: (process.env.GREENTICK_PHONE_NUMBER_REF || '').trim(),
    webhookSecret: (process.env.GREENTICK_WEBHOOK_SECRET || '').trim(),
    registrationTemplate: (process.env.GREENTICK_REGISTRATION_TEMPLATE || 'sikhahub_registration_success').trim(),
    shortlistTemplate: (process.env.GREENTICK_SHORTLIST_TEMPLATE || 'sikchahub_candidate_shortlisted').trim(),
    templateLanguage: (process.env.GREENTICK_TEMPLATE_LANGUAGE || 'en_US').trim(),
    requestTimeoutMs: Math.max(2000, Number(process.env.GREENTICK_REQUEST_TIMEOUT_MS) || 10000),
    maxRetries: Math.min(10, Math.max(1, Number(process.env.GREENTICK_MAX_RETRIES) || 4)),
  };
}

export function validateGreenTickConfig(): { valid: boolean; errors: string[] } {
  const cfg = getGreenTickConfig();
  if (!cfg.enabled) {
    return { valid: true, errors: [] };
  }

  const errors: string[] = [];
  if (!cfg.apiKey || cfg.apiKey.includes('REPLACE_WITH')) {
    errors.push('GREENTICK_API_KEY is missing or contains a placeholder.');
  }
  if (!cfg.apiBaseUrl || !isValidHttpsApiUrl(cfg.apiBaseUrl)) {
    errors.push('GREENTICK_API_BASE_URL is missing or invalid.');
  }
  if (!cfg.registrationTemplate || cfg.registrationTemplate.includes('REPLACE_WITH')) {
    errors.push('GREENTICK_REGISTRATION_TEMPLATE is missing or contains a placeholder.');
  }
  if (!cfg.shortlistTemplate || cfg.shortlistTemplate.includes('REPLACE_WITH')) {
    errors.push('GREENTICK_SHORTLIST_TEMPLATE is missing or contains a placeholder.');
  }

  if (errors.length > 0) {
    console.error('[GreenTick] Configuration validation failed:', errors.join(' | '));
  } else {
    console.log(
      `[GreenTick] WhatsApp integration enabled (base=${cfg.apiBaseUrl}, key=${redactSecret(cfg.apiKey)})`
    );
  }

  return { valid: errors.length === 0, errors };
}
