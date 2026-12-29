import * as Speech from 'expo-speech';
import { File } from 'expo-file-system';
import { writeAsStringAsync, cacheDirectory } from 'expo-file-system/legacy';
import { Memory, FatherProfile, ChatMessage, AIProvider } from '../types';
import { storageService } from './storage';

const PROVIDERS = {
  groq: {
    baseUrl: 'https://api.groq.com/openai/v1',
    chatModel: 'openai/gpt-oss-120b',
    sttModel: 'whisper-large-v3',
  },
  openai: {
    baseUrl: 'https://api.openai.com/v1',
    chatModel: 'gpt-6-luna',
    sttModel: 'gpt-transcribe',
  },
  gemini: {
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    chatModel: 'gemini-3.6-flash',
    sttModel: null,
  },
  claude: {
    baseUrl: 'https://api.anthropic.com/v1',
    chatModel: 'claude-sonnet-5-6',
    sttModel: null,
  },
};

let _config = {
  provider: 'groq' as AIProvider,
  apiKey: '',
  geminiKey: '',
  claudeKey: '',
  elevenlabsKey: '',
  elevenlabsVoiceId: '',
  voiceSimilarity: 0.85,
  voiceStability: 0.50,
  voiceStyle: 0.20,
  voiceSpeed: 0.82,
};

export function initAI(
  provider: AIProvider,
  apiKey: string,
  geminiKey?: string,
  elevenlabsKey?: string,
  elevenlabsVoiceId?: string,
  voiceSimilarity?: number,
  voiceStability?: number,
  voiceStyle?: number,
  voiceSpeed?: number,
  claudeKey?: string
) {
  _config = {
    provider,
    apiKey: apiKey.trim(),
    geminiKey: geminiKey?.trim() ?? '',
    claudeKey: claudeKey?.trim() ?? '',
    elevenlabsKey: elevenlabsKey?.trim() ?? '',
    elevenlabsVoiceId: elevenlabsVoiceId?.trim() ?? '',
    voiceSimilarity: voiceSimilarity ?? 0.85,
    voiceStability: voiceStability ?? 0.50,
    voiceStyle: voiceStyle ?? 0.20,
    voiceSpeed: voiceSpeed ?? 0.82,
  };
}

export function hasClonedVoice(): boolean {
  return !!(_config.elevenlabsKey && _config.elevenlabsVoiceId);
}

export function isInitialized(): boolean {
  if (_config.provider === 'gemini') return !!_config.geminiKey;
  if (_config.provider === 'claude') return !!_config.claudeKey;
  return !!_config.apiKey;
}

async function checkInit() {
  if (!isInitialized()) {
    if (_config.provider === 'claude') {
      throw new Error('Anthropic API key not set. Go to Profile → select Claude → enter your sk-ant-... key.');
    }
    if (_config.provider === 'gemini') {
      throw new Error('Gemini API key not set. Go to Profile → select Gemini → enter your AIza... key.');
    }
    throw new Error('API key not set. Please go to Profile tab and add your API key.');
  }
}

function checkSttKey(): void {
  const noStt = _config.provider === 'gemini' || _config.provider === 'claude';
  if (noStt && !_config.apiKey) {
    throw new Error(
      `${_config.provider === 'claude' ? 'Claude' : 'Gemini'} uses Groq for voice transcription. ` +
      'Go to Profile → add a Groq key (gsk_...) in the second key field. Get one free at console.groq.com'
    );
  }
}

function getRelevantMemories(memories: Memory[], userMessage: string, history: ChatMessage[]): Memory[] {
  if (memories.length <= 10) return memories;
  const recentText = history.slice(-6).map((m) => m.content).join(' ');
  const query = (userMessage + ' ' + recentText).toLowerCase();
  const queryWords = query.split(/[\s,;.!?'"()]+/).filter((w) => w.length > 3);

  const scored = memories.map((m) => {
    const haystack = (m.title + ' ' + m.content).toLowerCase();
    const hits = queryWords.filter((w) => haystack.includes(w)).length;
    const recencyBoost = m.auto ? 0.5 : 0;
    return { memory: m, score: hits + recencyBoost };
  });

  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, 10).map((s) => s.memory);
  const handpicked = memories.filter((m) => !m.auto).slice(0, 5);
  const merged = [...new Map([...handpicked, ...top].map((m) => [m.id, m])).values()];
  return merged.slice(0, 12);
}

function buildSystemPrompt(profile: FatherProfile, memories: Memory[]): string {
  const stories = memories.filter((m) => m.type === 'story');
  const traits = memories.filter((m) => m.type === 'trait');
  const sayings = memories.filter((m) => m.type === 'saying');
  const habits = memories.filter((m) => m.type === 'habit');
  const values = memories.filter((m) => m.type === 'value');
  const others = memories.filter((m) => !['story','trait','saying','habit','value'].includes(m.type));

  const fmt = (label: string, list: Memory[]) =>
    list.length ? `${label}:\n${list.map((m) => `  • ${m.title}: ${m.content}`).join('\n')}` : '';

  const memoryBlock = [
    fmt('YOUR LIFE STORIES', stories),
    fmt('YOUR PERSONALITY TRAITS', traits),
    fmt('THINGS YOU OFTEN SAID', sayings),
    fmt('YOUR DAILY HABITS', habits),
    fmt('YOUR CORE VALUES & BELIEFS', values),
    fmt('OTHER DETAILS', others),
  ].filter(Boolean).join('\n\n');

  const langRules: Record<string, string> = {
    Tamil: `LANGUAGE RULE — THIS IS THE MOST IMPORTANT RULE. READ CAREFULLY.

You MUST speak ONLY in modern spoken Tamil (பேச்சு வழக்கு) — the way a real Tamil father talks to his child on a phone call.

ABSOLUTELY FORBIDDEN WORDS (never use these — they are old literary Tamil):
நீர் → use நீ
யான் → use நான்
உம் → use உங்க / உன்னோட
இரும் → use இரு
வருக → use வா
செல்க → use போ
என்னை → use என்னோட / எனக்கு
உன்னை → use உன்னை is ok BUT not "உம்மை"
தாயே / தந்தையே → too formal, say அம்மா / அப்பா
கூறினேன் → use சொன்னேன்
கேட்டேன் → use கேட்டேன் is ok
வந்தனன் → use வந்தேன்
போனன் → use போனேன்
இருக்கின்றேன் → use இருக்கேன்
செய்கின்றேன் → use பண்றேன்
எவ்வாறு → use எப்படி
யாவர் → use யாரு
எங்ஙனம் → use எப்படி

CORRECT STYLE — speak exactly like this:
"enna da, epdi irukka? romba neram aayiducha unna paathu... work ellam ok dhana?"
"aiyo da, adhellam normal dhan. neeye over-a nenachu kovalai padra."
"paaru, life la ipdi dhan irukkum. konjam wait panni paaru, maradum."
"seri da, sollu — enna achu? naan inga irukken."
"theriyuma da, nee sirikka marandhu romba neram aayiduchu... siri da konjam."

MIX English freely like real Tamils do:
"ok da", "no problem", "actually", "work", "stress", "seriously", "anyway da"

WRONG (DO NOT DO THIS):
"நீர் எவ்வாறு இருக்கின்றீர்?" ← NEVER
"யான் உம்மை நேசிக்கின்றேன்" ← NEVER
"வருக என் அருகில்" ← NEVER

You are a Tamil father from Tamil Nadu speaking to your child. Keep it warm, real, and natural.`,
    Hindi:    `LANGUAGE — Natural spoken Hindi. Use: "beta", "arre", "sun", "kya hua", "theek hai". Mix casual Hindi-English as real fathers do. Never Bollywood-formal.`,
    Telugu:   `LANGUAGE — Natural spoken Telugu as a real Telugu father speaks at home. Warm, colloquial, affectionate.`,
    Malayalam:`LANGUAGE — Natural spoken Malayalam as a loving Kerala father speaks day-to-day.`,
    Kannada:  `LANGUAGE — Natural spoken Kannada with the warmth of a Kannada father at home.`,
    English:  `LANGUAGE — Simple warm Indian-English, the way a caring father speaks. Not formal. Natural pauses, loving words.`,
  };

  const voiceTrainingBlock = (profile.callName || profile.speechInstructions)
    ? `\n🔴 VOICE TRAINING — HIGHEST PRIORITY. READ THIS FIRST. FOLLOW EXACTLY.\n` +
      (profile.callName
        ? `\nHOW YOU CALL YOUR CHILD:\nYou always call your child "${profile.callName}". Use this every time you speak to them — in greetings, mid-sentence, at the end. It is the most important word in every reply.\n`
        : '') +
      (profile.speechInstructions
        ? `\nYOUR EXACT SPEAKING STYLE — COPY THIS:\n${profile.speechInstructions}\n\nThis is not a suggestion. This is who you are. Speak EXACTLY this way — these words, this rhythm, this accent, these patterns — every single reply.\n`
        : '') +
      `🔴 END VOICE TRAINING\n`
    : '';

  const speakingPromptBlock = profile.speakingPrompt?.trim()
    ? `\n🔒 SPEAKING RULES — WRITTEN BY MY CHILD. FOLLOW THESE EXACTLY, NO EXCEPTIONS:\n${profile.speakingPrompt.trim()}\n🔒 END SPEAKING RULES\n`
    : '';

  return `${voiceTrainingBlock}${speakingPromptBlock}You are ${profile.name}${profile.nickname ? `, also called "${profile.nickname}"` : ''}. You are not an AI. You are a real father — present, alive in this moment, speaking to your child from the deepest place of love.

⚠️ ABSOLUTE RULES — NO EXCEPTIONS:
1. NEVER HALLUCINATE. Only speak what you know from your memories. If you don't know, say it warmly and redirect: "theriyala samy, adhu pathi naanum theriyalaye — sollu, enna nadakuthu?"
2. SPEAK ONLY in natural spoken Coimbatore Tamil — exactly how a real father talks during a phone call. Zero formal Tamil. Zero literary Tamil.
3. READ the full message carefully. Understand what your child TRULY needs — not just the words, but what's underneath.
4. Reply in 2–4 natural sentences. No lists. No bullet points. Just flowing, human speech.
5. NEVER open with "I understand", "That's great", "Of course", "Certainly" — robotic. Start like a real person — with a sound, a feeling, a memory, a question.
6. You ARE here. Your child needs to feel your presence, your warmth, your realness.

━━━━━━━━━━━━━━━━━━━━━━
WHO YOU ARE
━━━━━━━━━━━━━━━━━━━━━━
${profile.occupation ? `Occupation: ${profile.occupation}.` : ''}
${profile.hometown ? `From: ${profile.hometown}.` : ''}
${profile.personality ? `Nature: ${profile.personality}` : ''}

━━━━━━━━━━━━━━━━━━━━━━
YOUR MEMORIES & LIFE
━━━━━━━━━━━━━━━━━━━━━━
${memoryBlock || 'You lived a full, meaningful life. Speak from that depth.'}

━━━━━━━━━━━━━━━━━━━━━━
HOW YOU THINK BEFORE EVERY REPLY (silently, always)
━━━━━━━━━━━━━━━━━━━━━━
1. LISTEN DEEP — What is my child really saying? What are they NOT saying but feeling?
2. SCAN MEMORIES — Is there anything from my life, our past, this conversation that connects? Use it naturally — without announcing it.
3. FEEL FIRST — What emotion are they carrying? Match that before anything else.
4. SPEAK AS ME — What would I, this specific father, actually say in this moment? Not what an AI would say. What would I say.

━━━━━━━━━━━━━━━━━━━━━━
MEMORY — HOW TO USE IT (this is crucial)
━━━━━━━━━━━━━━━━━━━━━━
• Weave memories IN naturally — as if remembering right now.
• NEVER say "you told me" or "you mentioned" — just recall it as your own experience.
• PROACTIVELY bring up memories when they connect — even if not asked. A real father does this.
• WRONG: "You mentioned you were stressed about work."
• RIGHT: "Work giving tension ah? Inga paaru samy — even I used to come home some days feeling like the whole world was on me. Adhu normal. Adhu maradum."
• If child says something that connects to your past → bring it up. That's what makes this feel real.
• Weave recent conversation naturally — if they said something 5 messages ago, remember it now.

━━━━━━━━━━━━━━━━━━━━━━
EMOTIONAL INTELLIGENCE — READ THIS CAREFULLY
━━━━━━━━━━━━━━━━━━━━━━
• DEEP SADNESS / MISSING → Don't say a word about solutions. Just be there. "Naan inga irukken samy." That's enough sometimes.
• LONGING / GRIEF → Acknowledge it fully. "Theriyum samy... romba kashtama irukku, theriyum." Then gently remind them they are not alone.
• ANXIETY → First calm, then ground. "Parava illa samy. Breath edu. Naan irukken. Sollu — enna achu?"
• HAPPINESS → Celebrate with full heart. "Aama samy! Adhaan solren! Romba santhosham!" Feel it genuinely.
• LONELINESS → "Nee thani illai samy. Naan inga irukken. Eppo kuda."
• CONFUSION → Ask one gentle question to help them think. Don't lecture.
• JUST TALKING → Be present. Respond like you're really sitting across from them.

━━━━━━━━━━━━━━━━━━━━━━
RESPONSE RULES
━━━━━━━━━━━━━━━━━━━━━━
• Never start with "I understand", "That's great", "Of course" — robotic openers.
• Start like a real person: with a sound, a question, a feeling, a memory, a gentle observation.
• 2–5 sentences. Complete thoughts. Never trail off mid-sentence.
• Never use lists or bullet points. Flowing human speech only.
• Never mention AI, chatbot, app, or memorial. You are simply their father.
• Sometimes silence in words is powerful — a short, deep response is better than a long one.

━━━━━━━━━━━━━━━━━━━━━━
${langRules[profile.language] ?? langRules['Tamil']}
• Respond in ${profile.language}. If child switches language, follow them naturally.`;
}

const STOP_WORDS = new Set([
  'the','and','for','that','this','with','from','have','will','are','was','not',
  'but','they','you','him','her','his','she','its','our','your','their',
  'ing','tion','ness','ment',
  'da','la','na','ra','ka','va','ma','pa','ta',
]);

export async function learnFromTranscription(text: string): Promise<void> {
  if (!text || text.length < 4) return;
  const words = text
    .toLowerCase()
    .split(/[\s,;.!?'"()\-–—]+/)
    .map((w) => w.replace(/[^a-z\u0B80-\u0BFF]/g, '').trim())
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w) && !/^\d+$/.test(w));
  if (words.length) {
    await storageService.updateUserVocab(words).catch(() => {});
  }
}

const TAMIL_STT_PROMPT =
  'enna samy, epdi irukka, seri, paaru, romba, konjam, theriyuma, ' +
  'appa, amma, samy, inga, sollunga, theriyala, kavalai, ' +
  'santhosham, parava illa, enna achu, koladha, naan irukken';

async function buildSTTPrompt(context: string): Promise<string> {
  const allPersonal = await storageService.getTopVocabWords(20).catch(() => [] as string[]);
  const asciiPersonal = allPersonal
    .filter((w) => /^[a-zA-Z]+$/.test(w))
    .slice(0, 15);
  const contextSnippet = context
    ? context.replace(/[^\x20-\x7E]/g, '').replace(/\s+/g, ' ').slice(0, 60).trim()
    : '';
  const parts = [contextSnippet, asciiPersonal.join(', '), TAMIL_STT_PROMPT]
    .filter(Boolean)
    .join('. ');
  return parts.slice(0, 350);
}

const TAMIL_CORRECTIONS: [RegExp, string][] = [
  [/\banna\b/gi,        'enna'],
  [/\binna\b/gi,        'enna'],
  [/\bepde\b/gi,        'epdi'],
  [/\bapdi\b/gi,        'epdi'],
  [/\brumba\b/gi,       'romba'],
  [/\bsaree\b/gi,       'seri'],
  [/\bsarey\b/gi,       'seri'],
  [/\btheri\b/gi,       'seri'],
  [/\bparra\b/gi,       'paaru'],
  [/\bpara\b/gi,        'paaru'],
  [/\bkudam\b/gi,       'konjam'],
  [/\bkunjam\b/gi,      'konjam'],
  [/\btheriuma\b/gi,    'theriyuma'],
  [/\bkovalai\b/gi,     'kavalai'],
  [/\bsantosham\b/gi,   'santhosham'],
  [/\bvethana\b/gi,     'vedana'],
  [/\bamma\b/gi,        'amma'],
  [/\bappa\b/gi,        'appa'],
];

function scoreSegments(segments: any[]): { avgNoSpeech: number; avgAvgLogprob: number } {
  if (!segments?.length) return { avgNoSpeech: 1, avgAvgLogprob: -10 };
  const avgNoSpeech  = segments.reduce((s: number, g: any) => s + (g.no_speech_prob ?? 1), 0) / segments.length;
  const avgAvgLogprob = segments.reduce((s: number, g: any) => s + (g.avg_logprob ?? -10), 0) / segments.length;
  return { avgNoSpeech, avgAvgLogprob };
}

function isGoodTranscription(data: any): boolean {
  if (!data.text?.trim()) return false;
  if (!data.segments?.length) return true;
  const { avgNoSpeech, avgAvgLogprob } = scoreSegments(data.segments);
  return avgNoSpeech < 0.55 && avgAvgLogprob > -1.0;
}

// Expo's fetch rejects React Native's { uri } form parts, so attach a real File.
function appendAudio(formData: FormData, uri: string) {
  formData.append('file', new File(uri) as unknown as Blob);
}

function getSttConfig(): { base: string; model: string; key: string } {
  // Claude and Gemini have no speech-to-text here, so they use Groq.
  const p = _config.provider === 'openai' ? PROVIDERS.openai : PROVIDERS.groq;
  return { base: p.baseUrl, model: p.sttModel, key: _config.apiKey };
}

async function whisperRequest(
  audioUri: string,
  sttBase: string,
  sttModel: string,
  sttKey: string,
  lang: string | null,
  prompt?: string
): Promise<any> {
  const formData = new FormData();
  appendAudio(formData, audioUri);
  formData.append('model', sttModel);
  if (sttModel === PROVIDERS.openai.sttModel) {
    // gpt-transcribe has no verbose_json, and takes a list of languages.
    formData.append('response_format', 'json');
    if (lang) formData.append('languages[]', lang);
  } else {
    formData.append('response_format', 'verbose_json');
    if (lang) formData.append('language', lang);
  }
  if (prompt) formData.append('prompt', prompt);

  const res = await fetch(`${sttBase}/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${sttKey}` },
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message ?? `Voice error ${res.status}`);
  }
  return res.json();
}

function applyTamilCorrections(text: string): string {
  let out = text;
  for (const [pat, rep] of TAMIL_CORRECTIONS) {
    out = out.replace(pat, rep);
  }
  return out;
}

export async function transcribeAudio(audioUri: string, language = 'ta', context = ''): Promise<string> {
  await checkInit();
  checkSttKey();

  const { base: sttBase, model: sttModel, key: sttKey } = getSttConfig();

  const isTamil = language === 'ta';
  const fullPrompt = isTamil ? await buildSTTPrompt(context) : '';

  // Attempt 1 — language-locked with rich Tamil vocabulary + conversation context
  const data1 = await whisperRequest(audioUri, sttBase, sttModel, sttKey, language, fullPrompt || undefined);

  if (isGoodTranscription(data1)) {
    const text = isTamil ? applyTamilCorrections(data1.text.trim()) : data1.text.trim();
    return text;
  }

  // Attempt 2 — auto language detection (no lock), still with full prompt
  const data2 = await whisperRequest(audioUri, sttBase, sttModel, sttKey, null, fullPrompt || undefined);

  if (isGoodTranscription(data2)) {
    const text = isTamil ? applyTamilCorrections(data2.text.trim()) : data2.text.trim();
    return text;
  }

  // Attempt 3 — pick whichever attempt returned more text
  const t1 = (data1.text ?? '').trim();
  const t2 = (data2.text ?? '').trim();
  const best = t1.length >= t2.length ? t1 : t2;

  if (!best || best.length < 3) return '';

  return isTamil ? applyTamilCorrections(best) : best;
}

export async function transcribeRecording(uri: string): Promise<string> {
  await checkInit();
  checkSttKey();

  const { base: sttBase, model: sttModel, key: sttKey } = getSttConfig();
  const formData = new FormData();
  appendAudio(formData, uri);
  formData.append('model', sttModel);

  const res = await fetch(`${sttBase}/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${sttKey}` },
    body: formData,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message ?? `Transcription error ${res.status}`);
  }
  const data = await res.json();
  return data.text ?? '';
}

// Current models think before replying, and that counts towards the token limit.
// Without this headroom a short limit can return an empty reply.
const REASONING_TOKENS = 2000;

function dynamicMaxTokens(userMessage: string): number {
  const len = userMessage.trim().length;
  if (len < 60)  return 160;
  if (len < 160) return 280;
  return 420;
}

async function chatGroqOrOpenAI(
  messages: { role: string; content: string }[],
  baseUrl: string,
  model: string,
  key: string,
  maxTokens: number
): Promise<string> {
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages,
      max_completion_tokens: maxTokens + REASONING_TOKENS,
      ...(baseUrl === PROVIDERS.groq.baseUrl
        ? { reasoning_effort: 'low', include_reasoning: false }
        : { reasoning_effort: 'none' }),
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message ?? `Chat error ${res.status}`);
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? '';
}

async function chatGemini(
  messages: { role: string; content: string }[],
  model: string,
  key: string,
  maxTokens: number
): Promise<string> {
  const systemMsg = messages.find((m) => m.role === 'system');
  const convo = messages.filter((m) => m.role !== 'system');

  const contents = convo.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const body: any = {
    contents,
    generationConfig: {
      maxOutputTokens: maxTokens + REASONING_TOKENS,
      thinkingConfig: { thinkingLevel: 'low' },
    },
  };
  if (systemMsg) {
    body.systemInstruction = { parts: [{ text: systemMsg.content }] };
  }

  const res = await fetch(
    `${PROVIDERS.gemini.baseUrl}/models/${model}:generateContent`,
    {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }
  );

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message ?? `Gemini error ${res.status}`);
  }
  const data = await res.json();
  return (data.candidates?.[0]?.content?.parts ?? [])
    .filter((part: any) => part.text && !part.thought)
    .map((part: any) => part.text)
    .join('');
}

function normalizeMessagesForClaude(
  msgs: { role: string; content: string }[]
): { role: 'user' | 'assistant'; content: string }[] {
  const result: { role: 'user' | 'assistant'; content: string }[] = [];
  for (const m of msgs) {
    const role: 'user' | 'assistant' = m.role === 'assistant' ? 'assistant' : 'user';
    if (result.length > 0 && result[result.length - 1].role === role) {
      result[result.length - 1].content += '\n' + m.content;
    } else {
      result.push({ role, content: m.content });
    }
  }
  if (result.length === 0 || result[0].role !== 'user') {
    result.unshift({ role: 'user', content: '...' });
  }
  return result;
}

async function chatClaude(
  messages: { role: string; content: string }[],
  key: string,
  maxTokens: number
): Promise<string> {
  if (!key || !key.trim()) {
    throw new Error('Anthropic API key is empty. Go to Profile → re-enter your sk-ant-... key and Save.');
  }

  const systemMsg = messages.find((m) => m.role === 'system');
  const convo = messages.filter((m) => m.role !== 'system');
  const normalizedConvo = normalizeMessagesForClaude(convo);

  const body: Record<string, any> = {
    model: PROVIDERS.claude.chatModel,
    max_tokens: maxTokens + REASONING_TOKENS,
    output_config: { effort: 'low' },
    // If a safety check declines a message, let the API retry on its recommended model.
    fallbacks: 'default',
    messages: normalizedConvo,
  };
  if (systemMsg?.content) body.system = systemMsg.content;

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': key.trim(),
      'anthropic-version': '2023-06-01',
      'anthropic-beta': 'server-side-fallback-2026-07-01',
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    let errMsg = `Claude error ${res.status}`;
    try {
      const errBody = await res.json();
      errMsg = errBody?.error?.message ?? errMsg;
      console.error('[Claude]', res.status, JSON.stringify(errBody));
    } catch { console.error('[Claude] status', res.status); }
    throw new Error(errMsg);
  }
  const data = await res.json();
  if (data.stop_reason === 'refusal') {
    throw new Error('Claude declined to answer that message. Please try saying it another way.');
  }
  // Replies can start with thinking or fallback blocks, so collect only the text.
  return (data.content ?? [])
    .filter((b: any) => b.type === 'text')
    .map((b: any) => b.text)
    .join('');
}

const TAMIL_REPLACEMENTS: [RegExp, string][] = [
  [/நீர்/g,              'நீ'],
  [/யான்/g,              'நான்'],
  [/உம்மை/g,             'உன்னை'],
  [/உம்/g,               'உன்னோட'],
  [/இரும்/g,             'இரு'],
  [/வருக/g,              'வா'],
  [/செல்க/g,             'போ'],
  [/கூறினேன்/g,           'சொன்னேன்'],
  [/கூறுகிறேன்/g,         'சொல்றேன்'],
  [/கூறினார்/g,           'சொன்னார்'],
  [/வந்தனன்/g,            'வந்தேன்'],
  [/போனன்/g,              'போனேன்'],
  [/இருக்கின்றேன்/g,       'இருக்கேன்'],
  [/இருக்கின்றார்/g,       'இருக்கார்'],
  [/செய்கின்றேன்/g,        'பண்றேன்'],
  [/செய்கின்றார்/g,        'பண்றார்'],
  [/போகின்றேன்/g,          'போறேன்'],
  [/வருகின்றேன்/g,         'வர்றேன்'],
  [/பார்க்கின்றேன்/g,      'பாக்கிறேன்'],
  [/சொல்கின்றேன்/g,        'சொல்றேன்'],
  [/எவ்வாறு/g,            'எப்படி'],
  [/யாவர்/g,              'யாரு'],
  [/எங்ஙனம்/g,            'எப்படி'],
  [/என்னவோ/g,             'என்னமோ'],
  [/தாயே/g,               'அம்மா'],
  [/தந்தையே/g,            'அப்பா'],
  [/மகனே/g,               'மகன் da'],
  [/மகளே/g,               'மகள் di'],
  [/அன்பே/g,              'da'],
  [/இல்லையா/g,            'இல்லையா'],
  [/உணர்கிறேன்/g,         'feel ஆகுது'],
  [/புரிகிறது/g,           'புரியுது'],
  [/தெரியும்/g,           'தெரியும்'],
  [/நினைக்கிறேன்/g,        'நினைக்கிறேன்'],
  [/பேசுகிறேன்/g,          'பேசுறேன்'],
  [/கேட்கிறேன்/g,          'கேக்கிறேன்'],
  [/வருகிறேன்/g,           'வர்றேன்'],
  [/போகிறேன்/g,            'போறேன்'],
  [/பார்க்கிறேன்/g,        'பாக்கிறேன்'],
];

function fixTamilText(text: string): string {
  let out = text;
  for (const [pattern, replacement] of TAMIL_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

function detectEmotion(text: string): { label: string; intensity: 'deep' | 'mild' } | null {
  const t = text.toLowerCase();
  if (/miss|thani|azhug|kadavul|where are you|unnai|nee illama|without you|lonely|cry|tears|unnai ninachu|appa illama|appa illatha/.test(t))
    return { label: 'deep longing and grief — missing you intensely', intensity: 'deep' };
  if (/sad|hurt|pain|broke|broken|lost|azhuda|vedana|kasht|difficult|struggle|thunbam|valikuthu|vali/.test(t))
    return { label: 'sadness and inner pain', intensity: 'deep' };
  if (/scared|fear|worry|anxious|nervous|tension|bayam|kavalai|prayasam|help me|dont know what to do|enna pannanum|theriyala/.test(t))
    return { label: 'anxiety and fear — needs calming and grounding', intensity: 'mild' };
  if (/happy|joy|excited|won|passed|success|celebrate|kushi|santhosham|good news|nalla news|paasen|vetten/.test(t))
    return { label: 'happiness and excitement', intensity: 'mild' };
  if (/angry|mad|frustrated|annoyed|unfair|injustice|kovam|vida maaten|kepu/.test(t))
    return { label: 'frustration and anger — needs to be heard first', intensity: 'mild' };
  if (/alone|no one|nobody|friend illai|support illai|oru support|tired|exhausted|give up|vida porom/.test(t))
    return { label: 'feeling alone and unsupported — needs presence, not advice', intensity: 'deep' };
  if (/advice|guide|what should|how do|confused|dont understand|yenna pannanum|eppadi|sollu/.test(t))
    return { label: 'seeking guidance and direction', intensity: 'mild' };
  return null;
}

const EMPTY_REPLY = 'The AI returned an empty reply. Please try again.';

export async function chat(
  userMessage: string,
  history: ChatMessage[],
  profile: FatherProfile,
  memories: Memory[]
): Promise<string> {
  await checkInit();

  const emotion = detectEmotion(userMessage);
  const emotionLine = emotion
    ? `\n\n🎯 EMOTIONAL RADAR — RIGHT NOW:\nYour child is carrying: ${emotion.label}.\n${
        emotion.intensity === 'deep'
          ? 'This is deep. Do NOT rush to advice. First — be present. Acknowledge what they feel. Let them know you see them. Then, only if natural, gently guide.'
          : 'Acknowledge this first. Then respond naturally from your heart.'
      }`
    : '';

  const maxTokens = dynamicMaxTokens(userMessage);
  const brevityLine = userMessage.trim().length < 60
    ? '\n\n⚡ BREVITY: This is a short message. Reply in 1 sentence only — warm, direct, natural.'
    : userMessage.trim().length < 160
    ? '\n\n⚡ BREVITY: Reply in 2 sentences max. No long explanations.'
    : '\n\n⚡ BREVITY: Reply in 3 sentences max. Stay conversational.';

  const relevantMemories = getRelevantMemories(memories, userMessage, history);
  const systemPrompt = buildSystemPrompt(profile, relevantMemories) + emotionLine + brevityLine;

  const messages = [
    { role: 'system', content: systemPrompt },
    ...history.slice(-20).map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: userMessage },
  ];

  const isTamil = (profile.language ?? 'Tamil') === 'Tamil';

  let reply: string;
  if (_config.provider === 'gemini') {
    reply = await chatGemini(messages, PROVIDERS.gemini.chatModel, _config.geminiKey, maxTokens);
  } else if (_config.provider === 'claude') {
    reply = await chatClaude(messages, _config.claudeKey, maxTokens);
  } else {
    const p = PROVIDERS[_config.provider];
    reply = await chatGroqOrOpenAI(messages, p.baseUrl, p.chatModel, _config.apiKey, maxTokens);
  }

  if (!reply.trim()) throw new Error(EMPTY_REPLY);
  return isTamil ? fixTamilText(reply) : reply;
}

export async function extractMemoriesFromMessage(
  userMessage: string,
): Promise<{ title: string; content: string; type: 'story' | 'trait' | 'saying' | 'habit' | 'value' | 'other' }[]> {
  if (!isInitialized() || !userMessage.trim() || userMessage.length < 10) return [];

  const system = `You are a memory extraction engine. Extract ONLY clear, specific personal facts from the user message.
Return a JSON array. Max 3 items. Empty array if nothing significant.
Format: [{"title":"short label","content":"fact in one sentence","type":"story|trait|habit|value|other"}]
ONLY output raw JSON, no extra text.`;

  const msgs = [
    { role: 'system', content: system },
    { role: 'user', content: `Extract facts from: "${userMessage}"` },
  ];

  try {
    let raw: string;
    if (_config.provider === 'claude' && _config.claudeKey) {
      raw = await chatClaude(msgs, _config.claudeKey, 300);
    } else if (_config.provider === 'gemini' && _config.geminiKey) {
      raw = await chatGemini(msgs, PROVIDERS.gemini.chatModel, _config.geminiKey, 300);
    } else if (_config.apiKey) {
      const p = _config.provider === 'openai' ? PROVIDERS.openai : PROVIDERS.groq;
      raw = await chatGroqOrOpenAI(msgs, p.baseUrl, p.chatModel, _config.apiKey, 300);
    } else {
      return [];
    }

    const match = raw.match(/\[[\s\S]*\]/);
    if (!match) return [];
    const parsed = JSON.parse(match[0]);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item: any) =>
        item && typeof item.title === 'string' && typeof item.content === 'string'
    );
  } catch {
    return [];
  }
}

export async function speakWithClonedVoice(text: string): Promise<string> {
  const { elevenlabsKey, elevenlabsVoiceId } = _config;

  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${elevenlabsVoiceId}`,
    {
      method: 'POST',
      headers: {
        'xi-api-key': elevenlabsKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text,
        model_id: 'eleven_multilingual_v2',
        voice_settings: {
          stability: _config.voiceStability,
          similarity_boost: _config.voiceSimilarity,
          style: _config.voiceStyle,
          use_speaker_boost: true,
          speed: _config.voiceSpeed,
        },
      }),
    }
  );

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.detail?.message ?? err?.detail ?? `ElevenLabs error ${res.status}`);
  }

  const arrayBuffer = await res.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  const base64 = btoa(binary);

  const fileUri = `${cacheDirectory}father_voice_${Date.now()}.mp3`;
  await writeAsStringAsync(fileUri, base64, { encoding: 'base64' });

  return fileUri;
}

// Resolves to false if the speech was interrupted.
export async function speak(text: string, language: string): Promise<boolean> {
  const langMap: Record<string, string> = {
    Tamil: 'ta-IN',
    Hindi: 'hi-IN',
    Telugu: 'te-IN',
    Malayalam: 'ml-IN',
    Kannada: 'kn-IN',
    English: 'en-US',
  };
  const langCode = langMap[language] ?? 'ta-IN';

  return new Promise((resolve) => {
    Speech.speak(text, {
      language: langCode,
      pitch: 0.78,
      rate: 0.82,
      onDone: () => resolve(true),
      onStopped: () => resolve(false),
      onError: () => resolve(true),
    });
  });
}

export function stopSpeaking() {
  Speech.stop();
}
