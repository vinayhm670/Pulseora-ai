/**
 * Speech Normalization Engine for PULSEORA AI Companion.
 * Keeps original written response intact and produces a clean, natural spoken version
 * without reading underscores, slashes, Markdown syntax, or raw code symbols aloud.
 */

export type DetectedLang = 'en' | 'kn' | 'hi';

export function detectLanguageFromText(text: string): DetectedLang {
  if (!text || !text.trim()) return 'en';
  // Kannada Unicode block: U+0C80 - U+0CFF
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kn';
  // Devanagari Unicode block (Hindi): U+0900 - U+097F
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  return 'en';
}

const ROUTE_PHRASE_MAP: Record<string, Record<DetectedLang, string>> = {
  '/settings/profile': {
    en: 'Open your profile settings.',
    kn: 'ನಿಮ್ಮ ಪ್ರೊಫೈಲ್ ಸೆಟ್ಟಿಂಗ್‌ಗಳನ್ನು ತೆರೆಯಿರಿ.',
    hi: 'अपनी प्रोफ़ाइल सेटिंग्स खोलें।',
  },
  '/settings': {
    en: 'Open settings.',
    kn: 'ಸೆಟ್ಟಿಂಗ್‌ಗಳನ್ನು ತೆರೆಯಿರಿ.',
    hi: 'सेटिंग्स खोलें।',
  },
  '/shakti': {
    en: 'Open SHAKTI emergency safety.',
    kn: 'ಶಕ್ತಿ ತುರ್ತು ಸುರಕ್ಷತೆಯನ್ನು ತೆರೆಯಿರಿ.',
    hi: 'शक्ति इमरजेंसी सेफ्टी खोलें।',
  },
  '/watch': {
    en: 'Open PULSEORA Watch.',
    kn: 'ಪಲ್ಸಿಯೋರಾ ವಾಚ್ ತೆರೆಯಿರಿ.',
    hi: 'पल्सियोरा वॉच खोलें।',
  },
  '/eldercare': {
    en: 'Open ElderCare.',
    kn: 'ಎಲ್ಡರ್‌ಕೇರ್ ತೆರೆಯಿರಿ.',
    hi: 'एल्डरकेयर खोलें।',
  },
  '/cyclesense': {
    en: 'Open CycleSense.',
    kn: 'ಸೈಕಲ್‌ಸೆನ್ಸ್ ತೆರೆಯಿರಿ.',
    hi: 'साइकलसेंस खोलें।',
  },
};

export interface SpeechNormalizeOptions {
  language?: DetectedLang;
  spellMode?: boolean;
}

export function normalizeForSpeech(
  writtenText: string,
  options: SpeechNormalizeOptions = {}
): string {
  if (!writtenText || !writtenText.trim()) return '';

  const lang = options.language ?? detectLanguageFromText(writtenText);

  // Only spell out technical identifiers character-by-character if explicitly requested
  if (options.spellMode) {
    return writtenText.trim();
  }

  let out = writtenText;

  // 1. Replace fenced code blocks with a brief spoken description or clean inline words
  out = out.replace(/```[\s\S]*?```/g, (block) => {
    const inner = block.replace(/```[a-zA-Z]*\n?/g, '').replace(/```/g, '').trim();
    if (!inner) return '';
    return inner.replace(/[_/\\{}[\];]/g, ' ');
  });

  // 2. Replace markdown links [label](url) with just label
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)/g, '$1');

  // 3. Replace bare URLs with natural spoken cue
  out = out.replace(/https?:\/\/www\.google\.com\/maps\?q=[^\s]+/gi, 'Google Maps location link');
  out = out.replace(/https?:\/\/[^\s]+/gi, 'the web link');

  // 4. Replace known app routes naturally
  for (const [route, phrases] of Object.entries(ROUTE_PHRASE_MAP)) {
    const escaped = route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`(?:^|\\s)\`?${escaped}\`?(?=\\s|$|[.,!?])`, 'gi'), ` ${phrases[lang]}`);
  }

  // Generic slash-prefixed paths like /reports/weekly -> reports weekly
  out = out.replace(/(?:^|\s)\/([a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*)/g, (_m, p1: string) => {
    return ' ' + p1.replace(/[_/-]+/g, ' ');
  });

  // 5. Clinical measurements & abbreviations -> natural spoken phrasing
  out = out.replace(/\bSpO2\s*[:\-]?\s*(\d{2,3})\s*%/gi, (_m, val: string) => {
    if (lang === 'kn') return `ನಿಮ್ಮ ರಕ್ತದ ಆಮ್ಲಜನಕದ ಮಟ್ಟ ಶೇಕಡಾ ${val} ಇದೆ`;
    if (lang === 'hi') return `आपका ब्लड ऑक्सीजन स्तर ${val} प्रतिशत है`;
    return `Your blood oxygen level is ${val} percent`;
  });

  out = out.replace(/\bHeart\s*rate\s*[:\-]?\s*(\d{2,3})\s*BPM\b/gi, (_m, val: string) => {
    if (lang === 'kn') return `ನಿಮ್ಮ ಹೃದಯ ಬಡಿತ ಪ್ರತಿ ನಿಮಿಷಕ್ಕೆ ${val} ಬಾರಿ ಇದೆ`;
    if (lang === 'hi') return `आपकी हृदय गति ${val} बीट प्रति मिनट है`;
    return `Your heart rate is ${val} beats per minute`;
  });

  out = out.replace(/(\d{2,3})\s*BPM\b/gi, (_m, val: string) => {
    if (lang === 'kn') return `ಪ್ರತಿ ನಿಮಿಷಕ್ಕೆ ${val} ಬಡಿತಗಳು`;
    if (lang === 'hi') return `${val} बीट प्रति मिनट`;
    return `${val} beats per minute`;
  });

  out = out.replace(/(\d{2,3})\s*\/\s*(\d{2,3})\s*mmHg\b/gi, '$1 over $2 millimeters of mercury');
  out = out.replace(/(\d+(?:\.\d+)?)\s*°\s*F\b/gi, '$1 degrees Fahrenheit');
  out = out.replace(/(\d+(?:\.\d+)?)\s*°\s*C\b/gi, '$1 degrees Celsius');
  out = out.replace(/(\d+(?:\.\d+)?)\s*%/g, (_m, val: string) => {
    if (lang === 'kn') return `ಶೇಕಡಾ ${val}`;
    if (lang === 'hi') return `${val} प्रतिशत`;
    return `${val} percent`;
  });
  out = out.replace(/\bSpO2\b/gi, 'blood oxygen level');
  out = out.replace(/\bBPM\b/g, 'beats per minute');
  out = out.replace(/\bmg\b/g, 'milligrams');
  out = out.replace(/\bmL\b/g, 'milliliters');

  // 6. Common technical identifiers like API_KEY, user_profile_data
  out = out.replace(/\bAPI_KEY\b/g, 'API key');
  out = out.replace(/\b([a-zA-Z0-9]+)_([a-zA-Z0-9_]+)\b/g, (_m, first: string, rest: string) => {
    return `${first} ${rest.replace(/_/g, ' ')}`;
  });

  // 7. Strip Markdown symbols (*, **, #, >, `, ~) and bullet dashes at line starts
  out = out.replace(/`([^`]+)`/g, '$1');
  out = out.replace(/\*\*([^*]+)\*\*/g, '$1');
  out = out.replace(/\*([^*]+)\*/g, '$1');
  out = out.replace(/__([^_]+)__/g, '$1');
  out = out.replace(/^#{1,6}\s+/gm, '');
  out = out.replace(/^\s*[-*+•]\s+/gm, '');
  out = out.replace(/^\s*>\s+/gm, '');
  out = out.replace(/[*_~#|]/g, ' ');

  // 8. Replace remaining technical slashes between words (e.g., SMS/WhatsApp -> SMS or WhatsApp)
  out = out.replace(/([a-zA-Z]+)\/([a-zA-Z]+)/g, '$1 or $2');

  // 9. Collapse excessive whitespace and newlines into smooth pauses
  out = out.replace(/\n{2,}/g, '. ');
  out = out.replace(/\n/g, ', ');
  out = out.replace(/\s{2,}/g, ' ');
  out = out.replace(/\s+([.,!?])/g, '$1');
  out = out.replace(/,\s*\./g, '.');

  return out.trim();
}
