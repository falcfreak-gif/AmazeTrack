// Comprehensive utility for country codes, flag emojis, country detection, and athlete nations

export interface CountryInfo {
  code: string;
  name: string;
  flag: string;
}

// Top running nations and global countries
export const ALL_COUNTRIES: CountryInfo[] = [
  { code: 'US', name: 'United States', flag: '🇺🇸' },
  { code: 'IN', name: 'India', flag: '🇮🇳' },
  { code: 'KE', name: 'Kenya', flag: '🇰🇪' },
  { code: 'ET', name: 'Ethiopia', flag: '🇪🇹' },
  { code: 'GB', name: 'United Kingdom', flag: '🇬🇧' },
  { code: 'JP', name: 'Japan', flag: '🇯🇵' },
  { code: 'DE', name: 'Germany', flag: '🇩🇪' },
  { code: 'FR', name: 'France', flag: '🇫🇷' },
  { code: 'CA', name: 'Canada', flag: '🇨🇦' },
  { code: 'AU', name: 'Australia', flag: '🇦🇺' },
  { code: 'BR', name: 'Brazil', flag: '🇧🇷' },
  { code: 'ES', name: 'Spain', flag: '🇪🇸' },
  { code: 'IT', name: 'Italy', flag: '🇮🇹' },
  { code: 'NL', name: 'Netherlands', flag: '🇳🇱' },
  { code: 'MX', name: 'Mexico', flag: '🇲🇽' },
  { code: 'ZA', name: 'South Africa', flag: '🇿🇦' },
  { code: 'NZ', name: 'New Zealand', flag: '🇳🇿' },
  { code: 'NO', name: 'Norway', flag: '🇳🇴' },
  { code: 'SE', name: 'Sweden', flag: '🇸🇪' },
  { code: 'CH', name: 'Switzerland', flag: '🇨🇭' },
  { code: 'PL', name: 'Poland', flag: '🇵🇱' },
  { code: 'KR', name: 'South Korea', flag: '🇰🇷' },
  { code: 'IE', name: 'Ireland', flag: '🇮🇪' },
  { code: 'UG', name: 'Uganda', flag: '🇺🇬' },
  { code: 'MA', name: 'Morocco', flag: '🇲🇦' },
  { code: 'JM', name: 'Jamaica', flag: '🇯🇲' },
  { code: 'CO', name: 'Colombia', flag: '🇨🇴' },
  { code: 'AR', name: 'Argentina', flag: '🇦🇷' },
  { code: 'DK', name: 'Denmark', flag: '🇩🇰' },
  { code: 'FI', name: 'Finland', flag: '🇫🇮' },
  { code: 'BE', name: 'Belgium', flag: '🇧🇪' },
  { code: 'PT', name: 'Portugal', flag: '🇵🇹' },
  { code: 'AT', name: 'Austria', flag: '🇦🇹' },
  { code: 'SG', name: 'Singapore', flag: '🇸🇬' },
  { code: 'AE', name: 'United Arab Emirates', flag: '🇦🇪' },
  { code: 'NG', name: 'Nigeria', flag: '🇳🇬' },
  { code: 'PH', name: 'Philippines', flag: '🇵🇭' },
  { code: 'ID', name: 'Indonesia', flag: '🇮🇩' },
  { code: 'MY', name: 'Malaysia', flag: '🇲🇾' },
  { code: 'TH', name: 'Thailand', flag: '🇹🇭' },
  { code: 'VN', name: 'Vietnam', flag: '🇻🇳' },
  { code: 'TR', name: 'Turkey', flag: '🇹🇷' },
  { code: 'EG', name: 'Egypt', flag: '🇪🇬' },
  { code: 'CL', name: 'Chile', flag: '🇨🇱' },
];

const countryMap = new Map<string, CountryInfo>(
  ALL_COUNTRIES.map(c => [c.code.toUpperCase(), c])
);

/**
 * Converts a 2-letter ISO country code (e.g. "US", "IN", "KE") to its Unicode flag emoji
 */
export function getCountryFlag(code?: string): string {
  if (!code || code.length !== 2) return '🌐';
  const cleanCode = code.toUpperCase();
  const found = countryMap.get(cleanCode);
  if (found) return found.flag;

  // Fallback direct unicode regional indicator conversion
  try {
    const codePoints = [...cleanCode].map(c => 127397 + c.charCodeAt(0));
    return String.fromCodePoint(...codePoints);
  } catch {
    return '🏁';
  }
}

/**
 * Returns country full name
 */
export function getCountryName(code?: string): string {
  if (!code) return 'Global Athlete';
  const cleanCode = code.toUpperCase();
  return countryMap.get(cleanCode)?.name || cleanCode;
}

/**
 * Auto-detect user country from browser locale or timezone
 */
export function detectUserCountry(): string {
  try {
    // 1. Check navigator.language (e.g., 'en-IN', 'en-US', 'de-DE')
    if (typeof navigator !== 'undefined') {
      const languages = navigator.languages || [navigator.language];
      for (const lang of languages) {
        if (lang && lang.includes('-')) {
          const parts = lang.split('-');
          const region = parts[parts.length - 1].toUpperCase();
          if (region.length === 2 && countryMap.has(region)) {
            return region;
          }
        }
      }
    }

    // 2. Check TimeZone
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (timeZone) {
      if (timeZone.includes('Calcutta') || timeZone.includes('Kolkata') || timeZone.includes('India')) return 'IN';
      if (timeZone.includes('Nairobi')) return 'KE';
      if (timeZone.includes('Addis_Ababa')) return 'ET';
      if (timeZone.includes('London')) return 'GB';
      if (timeZone.includes('Tokyo')) return 'JP';
      if (timeZone.includes('Berlin') || timeZone.includes('Frankfurt')) return 'DE';
      if (timeZone.includes('Paris')) return 'FR';
      if (timeZone.includes('Toronto') || timeZone.includes('Vancouver')) return 'CA';
      if (timeZone.includes('Sydney') || timeZone.includes('Melbourne')) return 'AU';
      if (timeZone.includes('Madrid')) return 'ES';
      if (timeZone.includes('Rome')) return 'IT';
      if (timeZone.includes('Amsterdam')) return 'NL';
      if (timeZone.includes('Sao_Paulo')) return 'BR';
      if (timeZone.includes('Mexico')) return 'MX';
      if (timeZone.includes('New_York') || timeZone.includes('Los_Angeles') || timeZone.includes('Chicago') || timeZone.includes('Denver')) return 'US';
    }
  } catch {
    // Fallback
  }

  return 'US';
}

/**
 * Generates a consistent, deterministic national flag for other community athletes
 * based on their user ID or document ID
 */
export function getAthleteDeterministicCountry(userId: string): string {
  if (!userId) return 'US';
  const pool = ['US', 'KE', 'ET', 'IN', 'GB', 'JP', 'DE', 'FR', 'CA', 'AU', 'BR', 'ES', 'NO', 'NL', 'ZA', 'UG', 'MA', 'JM'];
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) & 0xffffffff;
  }
  const index = Math.abs(hash) % pool.length;
  return pool[index];
}
