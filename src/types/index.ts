export interface Memory {
  id: string;
  type: 'story' | 'trait' | 'saying' | 'habit' | 'value' | 'audio' | 'other';
  title: string;
  content: string;
  audioUri?: string;
  imageUri?: string;
  createdAt: string;
  auto?: boolean;
}

export type AIProvider = 'groq' | 'gemini' | 'openai' | 'claude';

export interface FatherProfile {
  name: string;
  nickname?: string;
  language: string;
  occupation?: string;
  hometown?: string;
  personality?: string;
  photoUri?: string;
  provider: AIProvider;
  apiKey: string;
  geminiKey?: string;
  claudeKey?: string;
  elevenlabsKey?: string;
  elevenlabsVoiceId?: string;
  voiceSimilarity?: number;
  voiceStability?: number;
  voiceStyle?: number;
  voiceSpeed?: number;
  reminderEnabled?: boolean;
  reminderHour?: number;
  reminderMinute?: number;
  callName?: string;
  speechInstructions?: string;
  speakingPrompt?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export type RootStackParamList = {
  Main: undefined;
  AddMemory: { memory?: Memory };
};

export type TabParamList = {
  Chat: undefined;
  Memories: undefined;
  Settings: undefined;
};
