import AsyncStorage from '@react-native-async-storage/async-storage';
import { Memory, FatherProfile, ChatMessage } from '../types';

const KEYS = {
  MEMORIES: '@memorial_memories',
  PROFILE: '@memorial_profile',
  CHAT_HISTORY: '@memorial_chat_history',
  USER_VOCAB: '@memorial_user_vocab',
};

export interface BackupData {
  version: number;
  exportedAt: string;
  profile: FatherProfile | null;
  memories: Memory[];
}

export const storageService = {
  async getProfile(): Promise<FatherProfile | null> {
    const raw = await AsyncStorage.getItem(KEYS.PROFILE);
    return raw ? JSON.parse(raw) : null;
  },

  async saveProfile(profile: FatherProfile): Promise<void> {
    await AsyncStorage.setItem(KEYS.PROFILE, JSON.stringify(profile));
  },

  async getMemories(): Promise<Memory[]> {
    const raw = await AsyncStorage.getItem(KEYS.MEMORIES);
    return raw ? JSON.parse(raw) : [];
  },

  async addMemory(memory: Memory): Promise<void> {
    const memories = await this.getMemories();
    memories.unshift(memory);
    await AsyncStorage.setItem(KEYS.MEMORIES, JSON.stringify(memories));
  },

  async updateMemory(updated: Memory): Promise<void> {
    const memories = await this.getMemories();
    const idx = memories.findIndex((m) => m.id === updated.id);
    if (idx !== -1) {
      memories[idx] = updated;
      await AsyncStorage.setItem(KEYS.MEMORIES, JSON.stringify(memories));
    }
  },

  async deleteMemory(id: string): Promise<void> {
    const memories = await this.getMemories();
    const filtered = memories.filter((m) => m.id !== id);
    await AsyncStorage.setItem(KEYS.MEMORIES, JSON.stringify(filtered));
  },

  async getChatHistory(): Promise<ChatMessage[]> {
    const raw = await AsyncStorage.getItem(KEYS.CHAT_HISTORY);
    return raw ? JSON.parse(raw) : [];
  },

  async saveChatHistory(messages: ChatMessage[]): Promise<void> {
    const trimmed = messages.slice(-50);
    await AsyncStorage.setItem(KEYS.CHAT_HISTORY, JSON.stringify(trimmed));
  },

  async clearChatHistory(): Promise<void> {
    await AsyncStorage.removeItem(KEYS.CHAT_HISTORY);
  },

  async exportBackup(): Promise<BackupData> {
    const [profile, memories] = await Promise.all([
      this.getProfile(),
      this.getMemories(),
    ]);
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      profile,
      memories,
    };
  },

  async importBackup(data: BackupData): Promise<void> {
    if (data.profile) {
      await AsyncStorage.setItem(KEYS.PROFILE, JSON.stringify(data.profile));
    }
    if (Array.isArray(data.memories)) {
      await AsyncStorage.setItem(KEYS.MEMORIES, JSON.stringify(data.memories));
    }
  },

  async getUserVocab(): Promise<Record<string, number>> {
    const raw = await AsyncStorage.getItem(KEYS.USER_VOCAB);
    return raw ? JSON.parse(raw) : {};
  },

  async updateUserVocab(words: string[]): Promise<void> {
    const vocab = await this.getUserVocab();
    for (const w of words) {
      vocab[w] = (vocab[w] ?? 0) + 1;
    }
    const entries = Object.entries(vocab);
    if (entries.length > 600) {
      entries.sort((a, b) => b[1] - a[1]);
      const trimmed = Object.fromEntries(entries.slice(0, 500));
      await AsyncStorage.setItem(KEYS.USER_VOCAB, JSON.stringify(trimmed));
    } else {
      await AsyncStorage.setItem(KEYS.USER_VOCAB, JSON.stringify(vocab));
    }
  },

  async getTopVocabWords(n = 40): Promise<string[]> {
    const vocab = await this.getUserVocab();
    return Object.entries(vocab)
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(([w]) => w);
  },
};
