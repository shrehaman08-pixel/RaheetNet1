import crypto from 'node:crypto';
import type { IntakeAgentInput, IntakeAgentOutput } from '../types/agents';
import type {
  ReliefRequest,
  SeverityLevel,
  SupplyCategory,
  SupplyRequirement,
  SupportedLanguage,
  VulnerableGroup,
} from '../types/domain';
import type { AppConfig } from '../services/config';
import { KNOWN_LOCATIONS, SUPPLY_WEIGHTS_KG } from '../services/demoSeed';
import { inspectAndSanitizeSosText, parseSosWithGemini } from '../services/gemini';
import { logger } from '../services/logger';
import { computePriorityScore } from '../services/priority';

/** Detects English, Hindi (Devanagari/transliterated), or Telugu (script/transliterated). */
function detectLanguage(text: string): SupportedLanguage {
  if (/[\u0C00-\u0C7F]/.test(text)) return 'te';
  if (/[\u0900-\u097F]/.test(text)) return 'hi';

  const lower = text.toLowerCase();
  if (/\b(neeru|aahaaram|mandulu|mandi|chikkukunnaru|pampandi|varada)\b/.test(lower)) return 'te';
  if (/\b(baadh|paani|dawai|madad|khana|buzurg|fanse|log)\b/.test(lower)) return 'hi';
  return 'en';
}

function matchKnownLocation(text: string): {
  name: string;
  coordinates: { lat: number; lng: number };
} {
  const lower = text.toLowerCase();
  for (const loc of KNOWN_LOCATIONS) {
    for (const alias of loc.aliases) {
      if (lower.includes(alias.toLowerCase()) || text.includes(alias)) {
        return { name: loc.name, coordinates: { ...loc.coordinates } };
      }
    }
  }
  const fallback = KNOWN_LOCATIONS[1]!; // Kakinada coastal hub default
  return { name: fallback.name, coordinates: { ...fallback.coordinates } };
}

function extractPeopleAffected(text: string): number {
  const match =
    /(\d{1,5})\s*(?:people|persons|citizens|residents|families|villagers|log|लोग|मंदी|మంది|కుటుంబాలు)/i.exec(
      text,
    );
  if (match?.[1]) {
    const num = Number(match[1]);
    return Math.max(1, Math.min(100000, num));
  }
  const anyNum = /(\d{1,4})/.exec(text);
  if (anyNum?.[1]) {
    return Math.max(1, Math.min(100000, Number(anyNum[1])));
  }
  return 25;
}

function extractVulnerableGroups(text: string): VulnerableGroup[] {
  const lower = text.toLowerCase();
  const groups: VulnerableGroup[] = [];

  if (/(infant|baby|babies|child|children|kid|बच्च|शिशु|పిల్ల|శిశు)/i.test(lower)) {
    groups.push('infants');
  }
  if (/(elderly|senior|old\s*age|aged|बुजुर्ग|वृद्ध|వృద్ధ|పెద్ద)/i.test(lower)) {
    groups.push('elderly');
  }
  if (/(pregnant|maternity|गर्भवती|గర్భిణ)/i.test(lower)) {
    groups.push('pregnant');
  }
  if (/(disabled|handicap|wheelchair|दिव्यांग|వికలాంగ)/i.test(lower)) {
    groups.push('disabled');
  }
  if (/(injured|wound|trauma|bleed|घायल|जख्मी|గాయ)/i.test(lower)) {
    groups.push('injured');
  }

  return groups;
}

function extractSeverity(
  text: string,
  peopleAffected: number,
  vulnerable: VulnerableGroup[],
): SeverityLevel {
  const lower = text.toLowerCase();
  if (/(critical|trapped|dying|collapse|life-threatening|गंभीर|तुरंत|अत्यंत|అత్యవసర|చిక్కు)/i.test(lower)) {
    return peopleAffected >= 60 || vulnerable.length >= 2 ? 'critical' : 'high';
  }
  if (/(urgent|emergency|stranded|flood|cyclone|बाढ़|फंसे|तूफान|వరద|తుఫాను|తక్షణ)/i.test(lower)) {
    return 'high';
  }
  if (peopleAffected >= 50 || vulnerable.length > 0) {
    return 'medium';
  }
  return 'low';
}

function extractQuantityNear(text: string, patterns: RegExp, defaultQty: number): number {
  const regex = new RegExp(
    `(\\d{1,5})\\s*(?:liters|litres|ltr|packets|kits|boxes|units|लीटर|पैकेट|కిట్లు|లీటర్ల)?\\s*(?:of\\s*)?(?:${patterns.source})`,
    'i',
  );
  const match = regex.exec(text);
  if (match?.[1]) {
    return Math.max(1, Math.min(10000, Number(match[1])));
  }
  return defaultQty;
}

function extractSupplies(text: string, peopleAffected: number): SupplyRequirement[] {
  const supplies: SupplyRequirement[] = [];
  const lower = text.toLowerCase();

  const candidates: Array<{ item: SupplyCategory; pattern: RegExp; defaultQty: number }> = [
    {
      item: 'water_liters',
      pattern: /(?:water|paani|pani|నీరు|నీళ్ళు|నీళ్లు|నీటి|पानी|जल)/i,
      defaultQty: Math.max(50, peopleAffected * 3),
    },
    {
      item: 'food_kits',
      pattern: /(?:food|meal|ration|khana|खाने|राशन|भोजन|ఆహార|భోజన)/i,
      defaultQty: Math.max(15, Math.ceil(peopleAffected * 0.7)),
    },
    {
      item: 'medical_kits',
      pattern: /(?:medical|medicine|first\s*aid|doctor|dawai|दवा|मेडिकल|औषधि|మందు|మెడికల్)/i,
      defaultQty: Math.max(10, Math.ceil(peopleAffected * 0.25)),
    },
    {
      item: 'tarpaulins',
      pattern: /(?:tarpaulin|tarp|shelter|tent|तिरपाल|టార్పాలిన్)/i,
      defaultQty: Math.max(10, Math.ceil(peopleAffected * 0.25)),
    },
    {
      item: 'blankets',
      pattern: /(?:blanket|warm|कंबल|दुप्पट्ट|దుప్పట్|దుప్పటి)/i,
      defaultQty: Math.max(15, Math.ceil(peopleAffected * 0.5)),
    },
    {
      item: 'baby_formula',
      pattern: /(?:formula|baby\s*milk|infant\s*milk|शिशु\s*दूध|పాల\s*పొడి)/i,
      defaultQty: Math.max(10, Math.ceil(peopleAffected * 0.2)),
    },
  ];

  for (const c of candidates) {
    if (c.pattern.test(lower) || c.pattern.test(text)) {
      const qty = extractQuantityNear(text, c.pattern, c.defaultQty);
      supplies.push({
        item: c.item,
        quantity: qty,
        weightKgPerUnit: SUPPLY_WEIGHTS_KG[c.item],
      });
    }
  }

  if (supplies.length === 0) {
    supplies.push(
      {
        item: 'water_liters',
        quantity: Math.max(50, peopleAffected * 3),
        weightKgPerUnit: SUPPLY_WEIGHTS_KG.water_liters,
      },
      {
        item: 'food_kits',
        quantity: Math.max(15, Math.ceil(peopleAffected * 0.7)),
        weightKgPerUnit: SUPPLY_WEIGHTS_KG.food_kits,
      },
    );
  }

  return supplies;
}

export interface IntakeAgentDeps {
  config: AppConfig;
  fetchImpl?: typeof fetch;
}

/**
 * Intake Agent: Parses untrusted SOS messages in English, Hindi, or Telugu
 * into a structured ReliefRequest with Fair Priority Score breakdown.
 */
export async function runIntakeAgent(
  input: IntakeAgentInput,
  deps: IntakeAgentDeps,
): Promise<IntakeAgentOutput> {
  const { sanitizedText, promptInjectionDetected } = inspectAndSanitizeSosText(input.rawText);

  if (promptInjectionDetected) {
    logger.warn('Prompt injection pattern detected in untrusted SOS message; quarantined as data');
  }

  const geminiParsed = await parseSosWithGemini(sanitizedText, deps.config, {
    fetchImpl: deps.fetchImpl,
  });

  const waitingMinutes = input.waitingMinutes ?? 20;
  let language: SupportedLanguage;
  let locationName: string;
  let coordinates: { lat: number; lng: number };
  let severity: SeverityLevel;
  let peopleAffected: number;
  let vulnerableGroups: VulnerableGroup[];
  let supplies: SupplyRequirement[];
  let summary: string;
  let parserSource: 'gemini' | 'deterministic_fallback';

  if (geminiParsed) {
    parserSource = 'gemini';
    language = geminiParsed.language;
    const resolvedLoc = matchKnownLocation(geminiParsed.locationName);
    locationName = resolvedLoc.name;
    coordinates = resolvedLoc.coordinates;
    severity = geminiParsed.severity;
    peopleAffected = geminiParsed.peopleAffected;
    vulnerableGroups = Array.from(new Set(geminiParsed.vulnerableGroups));
    supplies = geminiParsed.supplies.map((s) => ({
      item: s.item,
      quantity: s.quantity,
      weightKgPerUnit: SUPPLY_WEIGHTS_KG[s.item],
    }));
    summary = geminiParsed.summary;
  } else {
    parserSource = 'deterministic_fallback';
    language = detectLanguage(sanitizedText);
    const resolvedLoc = matchKnownLocation(sanitizedText);
    locationName = resolvedLoc.name;
    coordinates = resolvedLoc.coordinates;
    peopleAffected = extractPeopleAffected(sanitizedText);
    vulnerableGroups = extractVulnerableGroups(sanitizedText);
    severity = extractSeverity(sanitizedText, peopleAffected, vulnerableGroups);
    supplies = extractSupplies(sanitizedText, peopleAffected);
    summary = `${severity.toUpperCase()} relief request at ${locationName} for ${peopleAffected} people (${supplies
      .map((s) => `${s.quantity} ${s.item.replace('_', ' ')}`)
      .join(', ')})`;
  }

  const totalWeightKg = Math.round(
    supplies.reduce((acc, s) => acc + s.quantity * s.weightKgPerUnit, 0),
  );
  const priority = computePriorityScore({
    severity,
    peopleAffected,
    vulnerableGroups,
    waitingMinutes,
  });

  const now = new Date().toISOString();
  const request: ReliefRequest = {
    id: input.requestId ?? `req-${crypto.randomUUID().slice(0, 8)}`,
    rawText: sanitizedText,
    language,
    locationName,
    coordinates,
    supplies,
    totalWeightKg,
    severity,
    peopleAffected,
    vulnerableGroups,
    waitingMinutes,
    summary,
    promptInjectionDetected,
    priority,
    status: 'PENDING',
    createdAt: now,
    updatedAt: now,
  };

  return {
    request,
    parserSource,
    parsedFields: {
      language,
      locationName,
      coordinates,
      severity,
      peopleAffected,
      vulnerableGroups,
      supplies,
      summary,
    },
  };
}
