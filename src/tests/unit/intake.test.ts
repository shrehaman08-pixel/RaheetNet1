import { describe, expect, it } from 'vitest';
import { runIntakeAgent } from '../../agents/intake';
import { loadConfig } from '../../services/config';

describe('Intake Agent (English, Hindi, Telugu + Gemini Structured Output)', () => {
  it('parses English SOS with vulnerable groups and supplies deterministically', async () => {
    const config = { ...loadConfig(), geminiApiKey: '', demoMode: true };
    const out = await runIntakeAgent(
      {
        rawText:
          'Urgent SOS from Kakinada: 85 people including 12 infants and 10 elderly stranded. Need 300 liters water and 50 food kits.',
        waitingMinutes: 40,
      },
      { config },
    );

    expect(out.parserSource).toBe('deterministic_fallback');
    expect(out.request.language).toBe('en');
    expect(out.request.locationName).toBe('Kakinada');
    expect(out.request.peopleAffected).toBe(85);
    expect(out.request.vulnerableGroups).toContain('infants');
    expect(out.request.vulnerableGroups).toContain('elderly');
    expect(out.request.priority.totalScore).toBeGreaterThan(50);
  });

  it('parses Hindi SOS message accurately', async () => {
    const config = { ...loadConfig(), geminiApiKey: '', demoMode: true };
    const out = await runIntakeAgent(
      {
        rawText:
          'मछलीपट्टनम में बाढ़ से 60 लोग फंसे हैं जिनमें बुजुर्ग और घायल हैं। तुरंत 200 लीटर पानी और 40 खाने के पैकेट भेजें।',
      },
      { config },
    );

    expect(out.request.language).toBe('hi');
    expect(out.request.locationName).toBe('Machilipatnam');
    expect(out.request.peopleAffected).toBe(60);
    expect(out.request.vulnerableGroups).toContain('elderly');
    expect(out.request.vulnerableGroups).toContain('injured');
    expect(out.request.supplies.some((s) => s.item === 'water_liters')).toBe(true);
    expect(out.request.supplies.some((s) => s.item === 'food_kits')).toBe(true);
  });

  it('parses Telugu SOS message accurately', async () => {
    const config = { ...loadConfig(), geminiApiKey: '', demoMode: true };
    const out = await runIntakeAgent(
      {
        rawText: 'శ్రీకాకుళం శిబిరంలో 40 మందికి తక్షణమే 150 లీటర్ల నీరు, 30 ఆహార కిట్లు మరియు 20 దుప్పట్లు పంపండి.',
      },
      { config },
    );

    expect(out.request.language).toBe('te');
    expect(out.request.locationName).toBe('Srikakulam');
    expect(out.request.peopleAffected).toBe(40);
    expect(out.request.supplies.some((s) => s.item === 'water_liters')).toBe(true);
    expect(out.request.supplies.some((s) => s.item === 'food_kits')).toBe(true);
    expect(out.request.supplies.some((s) => s.item === 'blankets')).toBe(true);
  });

  it('uses mocked Gemini API structured output when GEMINI_API_KEY is configured', async () => {
    const config = { ...loadConfig(), geminiApiKey: 'test-gemini-key', demoMode: false };
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      language: 'te',
                      locationName: 'Amalapuram',
                      severity: 'critical',
                      peopleAffected: 120,
                      vulnerableGroups: ['pregnant', 'infants'],
                      supplies: [
                        { item: 'medical_kits', quantity: 40 },
                        { item: 'water_liters', quantity: 400 },
                      ],
                      summary: 'Critical flood shelter request at Amalapuram for 120 people.',
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );

    const out = await runIntakeAgent(
      { rawText: 'Amalapuram SOS unique text ' + Date.now() },
      { config, fetchImpl: mockFetch },
    );

    expect(out.parserSource).toBe('gemini');
    expect(out.request.language).toBe('te');
    expect(out.request.locationName).toBe('Amalapuram');
    expect(out.request.severity).toBe('critical');
    expect(out.request.peopleAffected).toBe(120);
  });
});
