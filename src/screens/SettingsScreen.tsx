import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Linking,
  Image,
  Switch,
} from 'react-native';
import { TAB_BAR_SPACE } from '../constants/layout';
import * as ImagePicker from 'expo-image-picker';
import * as Notifications from 'expo-notifications';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { documentDirectory, writeAsStringAsync, readAsStringAsync, EncodingType } from 'expo-file-system/legacy';
import { storageService, BackupData } from '../services/storage';
import { initAI } from '../services/openai';
import { FatherProfile, AIProvider } from '../types';

const LANGUAGES = ['Tamil', 'English', 'Hindi', 'Telugu', 'Malayalam', 'Kannada'];

function VoiceKnob({ label, hint, value, onChange, color, inverted }: {
  label: string; hint: string; value: number;
  onChange: (v: number) => void; color: string; inverted?: boolean;
}) {
  const pct = Math.round(value * 100);
  const step = 0.05;

  const dec = () => onChange(Math.max(0, parseFloat((value - step).toFixed(2))));
  const inc = () => onChange(Math.min(1, parseFloat((value + step).toFixed(2))));

  const qualityLabel = inverted
    ? pct <= 35 ? 'Natural' : pct <= 65 ? 'Balanced' : 'Controlled'
    : pct <= 40 ? 'Low' : pct <= 70 ? 'Medium' : 'High';

  return (
    <View style={{ marginTop: 12, gap: 4 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ color: '#D0D0F0', fontSize: 13, fontWeight: '600' }}>{label}</Text>
        <Text style={{ color, fontSize: 12, fontWeight: '700' }}>{qualityLabel} ({pct}%)</Text>
      </View>
      <Text style={{ color: '#5A5A8A', fontSize: 11, marginBottom: 6 }}>{hint}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <TouchableOpacity onPress={dec} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: '#0A0A1E', borderWidth: 1, borderColor: '#1E1E4A', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#D0D0F0', fontSize: 18, lineHeight: 22 }}>−</Text>
        </TouchableOpacity>
        <View style={{ flex: 1, height: 6, backgroundColor: '#1E1E4A', borderRadius: 3, overflow: 'hidden' }}>
          <View style={{ width: `${pct}%`, height: '100%', backgroundColor: color, borderRadius: 3 }} />
        </View>
        <TouchableOpacity onPress={inc} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: '#0A0A1E', borderWidth: 1, borderColor: '#1E1E4A', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#D0D0F0', fontSize: 18, lineHeight: 22 }}>+</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const PROVIDERS: { id: AIProvider; label: string; badge: string; color: string; note: string; keyLabel: string; keyPrefix: string; url: string }[] = [
  {
    id: 'claude',
    label: 'Claude (Anthropic)',
    badge: 'SMART',
    color: '#CC785C',
    note: 'Most human-like AI. Claude Sonnet 5.6. Best for emotional Tamil conversations. Also add a Groq key below for voice. Get key at console.anthropic.com',
    keyLabel: 'Anthropic API Key',
    keyPrefix: 'sk-ant-',
    url: 'https://console.anthropic.com/settings/keys',
  },
  {
    id: 'groq',
    label: 'Groq',
    badge: 'FREE',
    color: '#F05033',
    note: 'Fastest. Free tier. Handles voice + chat. Get key at console.groq.com',
    keyLabel: 'Groq API Key',
    keyPrefix: 'gsk_',
    url: 'https://console.groq.com/keys',
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    badge: 'FREE',
    color: '#4285F4',
    note: 'Google AI. Free tier. Chat only — also add Groq key below for voice.',
    keyLabel: 'Gemini API Key',
    keyPrefix: 'AIza',
    url: 'https://aistudio.google.com/apikey',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    badge: 'PAID',
    color: '#10A37F',
    note: 'GPT-6 Luna. Requires a paid API key from platform.openai.com',
    keyLabel: 'OpenAI API Key',
    keyPrefix: 'sk-',
    url: 'https://platform.openai.com/api-keys',
  },
];

const DEFAULT_SPEECH_STYLE =
  'Warm and gentle, like a phone call at home.\n' +
  'Replace this with how your father really spoke: his greetings, his accent and his favourite phrases.';

const DEFAULT_SPEAKING_RULES =
  'If you don\'t know something, say so warmly.\n' +
  'Never invent family names, events or stories you were not told.\n' +
  'If a name is mentioned that you don\'t know, gently ask who it is.';

export default function SettingsScreen() {
  const [name, setName] = useState('');
  const [nickname, setNickname] = useState('');
  const [occupation, setOccupation] = useState('');
  const [hometown, setHometown] = useState('');
  const [personality, setPersonality] = useState('');
  const [language, setLanguage] = useState('Tamil');
  const [provider, setProvider] = useState<AIProvider>('groq');
  const [apiKey, setApiKey] = useState('');
  const [geminiKey, setGeminiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [claudeKey, setClaudeKey] = useState('');
  const [showClaudeKey, setShowClaudeKey] = useState(false);
  const [elevenlabsKey, setElevenlabsKey] = useState('');
  const [elevenlabsVoiceId, setElevenlabsVoiceId] = useState('');
  const [showElevenKey, setShowElevenKey] = useState(false);
  const [voiceSimilarity, setVoiceSimilarity] = useState(0.85);
  const [voiceStability, setVoiceStability] = useState(0.50);
  const [voiceStyle, setVoiceStyle] = useState(0.20);
  const [voiceSpeed, setVoiceSpeed] = useState(0.82);
  const [callName, setCallName] = useState('samy');
  const [speechInstructions, setSpeechInstructions] = useState(
    DEFAULT_SPEECH_STYLE
  );
  const [speakingPrompt, setSpeakingPrompt] = useState(
    DEFAULT_SPEAKING_RULES
  );
  const [photoUri, setPhotoUri] = useState('');
  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [reminderHour, setReminderHour] = useState(9);
  const [reminderMinute, setReminderMinute] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => { loadProfile(); }, []);

  const loadProfile = async () => {
    const p = await storageService.getProfile();
    if (p) {
      setName(p.name || '');
      setNickname(p.nickname || '');
      setOccupation(p.occupation || '');
      setHometown(p.hometown || '');
      setPersonality(p.personality || '');
      setLanguage(p.language || 'Tamil');
      setProvider(p.provider || 'groq');
      setApiKey(p.apiKey || '');
      setGeminiKey(p.geminiKey || '');
      setClaudeKey(p.claudeKey || '');
      setElevenlabsKey(p.elevenlabsKey || '');
      setElevenlabsVoiceId(p.elevenlabsVoiceId || '');
      setVoiceSimilarity(p.voiceSimilarity ?? 0.85);
      setVoiceStability(p.voiceStability ?? 0.50);
      setVoiceStyle(p.voiceStyle ?? 0.20);
      setVoiceSpeed(p.voiceSpeed ?? 0.82);
      setCallName(p.callName || 'samy');
      setSpeechInstructions(p.speechInstructions ||
        DEFAULT_SPEECH_STYLE
      );
      setSpeakingPrompt(p.speakingPrompt ||
        DEFAULT_SPEAKING_RULES
      );
      setPhotoUri(p.photoUri || '');
      setReminderEnabled(p.reminderEnabled ?? false);
      setReminderHour(p.reminderHour ?? 9);
      setReminderMinute(p.reminderMinute ?? 0);
    }
  };

  const pickPhoto = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow photo access to set a profile picture.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (!result.canceled && result.assets[0]) {
      setPhotoUri(result.assets[0].uri);
    }
  };

  const scheduleReminder = async (enabled: boolean, hour: number, minute: number) => {
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (!enabled) return;
    const { status } = await Notifications.requestPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow notifications to enable daily reminders.');
      return;
    }
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `${name || 'Your Father'} is waiting`,
        body: 'Come say hello. He misses you. 🕯️',
        sound: true,
      },
      trigger: {
        hour,
        minute,
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
      },
    });
  };

  const exportBackup = async () => {
    try {
      const data = await storageService.exportBackup();
      const json = JSON.stringify(data, null, 2);
      const fileUri = `${documentDirectory}memorial_backup_${Date.now()}.json`;
      await writeAsStringAsync(fileUri, json, { encoding: EncodingType.UTF8 });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, { mimeType: 'application/json', dialogTitle: 'Save Backup' });
      } else {
        Alert.alert('Saved', `Backup saved to:\n${fileUri}`);
      }
    } catch (e: any) {
      Alert.alert('Export Failed', e.message ?? 'Could not export backup.');
    }
  };

  const importBackup = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: 'application/json' });
      if (result.canceled || !result.assets?.[0]) return;
      const json = await readAsStringAsync(result.assets[0].uri, { encoding: EncodingType.UTF8 });
      const data: BackupData = JSON.parse(json);
      if (!data.version || !data.exportedAt) {
        Alert.alert('Invalid File', 'This does not look like a valid backup file.');
        return;
      }
      Alert.alert(
        'Import Backup',
        `This will replace your current profile and ${data.memories?.length ?? 0} memories. Continue?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Import', style: 'destructive', onPress: async () => {
            await storageService.importBackup(data);
            await loadProfile();
            Alert.alert('✓ Imported', 'Your memories have been restored.');
          }},
        ]
      );
    } catch (e: any) {
      Alert.alert('Import Failed', e.message ?? 'Could not read backup file.');
    }
  };

  const selectedProvider = PROVIDERS.find((p) => p.id === provider)!;

  const testConnection = async () => {
    const trimmedKey = apiKey.trim();
    const trimmedGemini = geminiKey.trim();
    const trimmedClaude = claudeKey.trim();

    const keyToTest =
      provider === 'gemini' ? trimmedGemini :
      provider === 'claude' ? trimmedClaude : trimmedKey;
    if (!keyToTest) {
      Alert.alert('No Key', 'Please enter an API key first.');
      return;
    }

    setTesting(true);
    try {
      initAI(provider, trimmedKey, trimmedGemini, undefined, undefined, undefined, undefined, undefined, undefined, trimmedClaude);
      const { chat } = await import('../services/openai');
      const testProfile: FatherProfile = {
        name: name.trim() || 'Father',
        language: language,
        provider,
        apiKey: trimmedKey,
        geminiKey: trimmedGemini || undefined,
        claudeKey: trimmedClaude || undefined,
      };
      const reply = await chat('Say hello in one sentence.', [], testProfile, []);
      Alert.alert('✓ Connected!', `API key works.\n\nResponse: "${reply.slice(0, 120)}"`);
    } catch (e: any) {
      Alert.alert('Connection Failed', e.message ?? 'Could not connect. Check your API key and internet.');
    } finally {
      setTesting(false);
    }
  };

  const save = async () => {
    const trimmedKey = apiKey.trim();
    const trimmedGemini = geminiKey.trim();
    const trimmedClaude = claudeKey.trim();

    if (provider === 'gemini' && !trimmedGemini) {
      Alert.alert('Required', 'Please enter your Gemini API key.');
      return;
    }
    if (provider === 'claude' && !trimmedClaude) {
      Alert.alert('Required', 'Please enter your Anthropic API key.');
      return;
    }
    if (provider !== 'gemini' && provider !== 'claude' && !trimmedKey) {
      Alert.alert('Required', `Please enter your ${selectedProvider.label} API key.`);
      return;
    }

    setSaving(true);
    try {
      const profile: FatherProfile = {
        name: name.trim() || 'Father',
        nickname: nickname.trim() || undefined,
        occupation: occupation.trim() || undefined,
        hometown: hometown.trim() || undefined,
        personality: personality.trim() || undefined,
        photoUri: photoUri || undefined,
        language,
        provider,
        apiKey: trimmedKey,
        geminiKey: trimmedGemini || undefined,
        claudeKey: trimmedClaude || undefined,
        callName: callName.trim() || undefined,
        speechInstructions: speechInstructions.trim() || undefined,
        speakingPrompt: speakingPrompt.trim() || undefined,
        elevenlabsKey: elevenlabsKey.trim() || undefined,
        elevenlabsVoiceId: elevenlabsVoiceId.trim() || undefined,
        voiceSimilarity,
        voiceStability,
        voiceStyle,
        voiceSpeed,
        reminderEnabled,
        reminderHour,
        reminderMinute,
      };
      await storageService.saveProfile(profile);
      await scheduleReminder(reminderEnabled, reminderHour, reminderMinute);
      initAI(provider, trimmedKey, trimmedGemini, elevenlabsKey.trim(), elevenlabsVoiceId.trim(), voiceSimilarity, voiceStability, voiceStyle, voiceSpeed, trimmedClaude);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (e: any) {
      Alert.alert('Save Failed', e.message ?? 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Father's Profile</Text>
          <Text style={styles.headerSub}>
            The more details you add, the more authentic the conversations will be.
          </Text>
        </View>

        {/* Father's Photo */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>📸 Father's Photo</Text>
          <TouchableOpacity style={styles.photoRow} onPress={pickPhoto} activeOpacity={0.7}>
            {photoUri ? (
              <Image source={{ uri: photoUri }} style={styles.photoCircle} />
            ) : (
              <View style={styles.photoPlaceholder}>
                <Text style={styles.photoPlaceholderText}>+</Text>
              </View>
            )}
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={styles.photoLabel}>
                {photoUri ? 'Tap to change photo' : 'Add his photo'}
              </Text>
              <Text style={styles.photoHint}>Shown on the call screen while you talk to him</Text>
            </View>
          </TouchableOpacity>
        </View>

        {/* Basic Info */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>👤 Basic Information</Text>
          <Text style={styles.label}>Father's Name *</Text>
          <TextInput style={styles.input} placeholder="e.g. Murugan, Arjun, Ravi..." placeholderTextColor="#5A5A8A" value={name} onChangeText={setName} />
          <Text style={styles.label}>What you called him</Text>
          <TextInput style={styles.input} placeholder="Appa, Nanna, Papa, Daddy..." placeholderTextColor="#5A5A8A" value={nickname} onChangeText={setNickname} />
          <Text style={styles.label}>Occupation</Text>
          <TextInput style={styles.input} placeholder="Farmer, Teacher, Engineer..." placeholderTextColor="#5A5A8A" value={occupation} onChangeText={setOccupation} />
          <Text style={styles.label}>Hometown</Text>
          <TextInput style={styles.input} placeholder="Madurai, Chennai, Coimbatore..." placeholderTextColor="#5A5A8A" value={hometown} onChangeText={setHometown} />
        </View>

        {/* Voice Training */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>🎙️ How He Spoke — Voice Training</Text>
          <Text style={[styles.voiceInactiveText, { marginBottom: 4 }]}>
            Write exactly how he talked. The AI will copy his words, rhythm, accent, and style precisely.
          </Text>

          <Text style={styles.label}>What he called you</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g.  da, kanna, ma, tambi, thambi, kutti, paiyan..."
            placeholderTextColor="#5A5A8A"
            value={callName}
            onChangeText={setCallName}
          />

          <Text style={styles.label}>His speaking style — write like he actually talked</Text>
          <View style={[styles.input, styles.textArea, { padding: 0, overflow: 'hidden' }]}>
            <TextInput
              style={{ color: C.text, fontSize: 14, lineHeight: 22, padding: 14, flex: 1 }}
              placeholder={
                'Write exactly how he spoke. The more detail, the more real he sounds.\n\n' +
                'Examples:\n' +
                '• He always started with "enna da, epdi irukka?" — gentle, warm\n' +
                '• He said "paaru da" before giving advice\n' +
                '• He mixed Tamil and English: "seriously da, work stress ellam normal"\n' +
                '• When worried he said "aiyo, unakku enna achu da" softly\n' +
                '• He ended calls with "seri da, take care — naan irukken"\n' +
                '• His accent was Madurai Tamil — he said "inga" not "inge"\n' +
                '• He laughed softly before serious advice\n' +
                '• He never raised his voice, always calm'
              }
              placeholderTextColor="#3A3A6A"
              value={speechInstructions}
              onChangeText={setSpeechInstructions}
              multiline
              numberOfLines={12}
              textAlignVertical="top"
            />
          </View>
          <Text style={[styles.voiceInactiveText, { marginTop: 6 }]}>
            Tip: Write his actual phrases, how he reacted to good/bad news, what words he used for love or worry.
          </Text>
        </View>

        {/* Speaking Prompt / Anti-Hallucination Rules */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>🔒 Speaking Rules — Stop Hallucination</Text>
          <Text style={[styles.voiceInactiveText, { marginBottom: 4 }]}>
            Write rules for what the AI must never say, must always do, or how to respond when it doesn't know something. This is sent directly to Claude as your instruction.
          </Text>
          <View style={[styles.input, styles.textArea, { padding: 0, overflow: 'hidden' }]}>
            <TextInput
              style={{ color: C.text, fontSize: 14, lineHeight: 22, padding: 14, flex: 1 }}
              placeholder={
                'Examples of rules you can write:\n\n' +
                '• If you don\'t know something, say "theriyala da, adhu pathi naanum theriyalaye" and move on\n' +
                '• Never talk about events or news I haven\'t told you about\n' +
                '• Never mention politics, sports, celebrities unless I bring it up\n' +
                '• Never invent stories about my family members\n' +
                '• If I ask about someone you don\'t know, say "sollu da, yaar adhu?" and let me tell you\n' +
                '• Never give medical advice or financial advice\n' +
                '• If confused, ask one simple question instead of guessing\n' +
                '• Never say things like "as an AI" or "I was trained"'
              }
              placeholderTextColor="#3A3A6A"
              value={speakingPrompt}
              onChangeText={setSpeakingPrompt}
              multiline
              numberOfLines={10}
              textAlignVertical="top"
            />
          </View>
          <Text style={[styles.voiceInactiveText, { marginTop: 6 }]}>
            These rules are locked above everything else in every conversation — Claude must follow them exactly.
          </Text>
        </View>

        {/* Language */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>🌐 Language</Text>
          <View style={styles.chipRow}>
            {LANGUAGES.map((lang) => (
              <TouchableOpacity
                key={lang}
                style={[styles.chip, language === lang && styles.chipActive]}
                onPress={() => setLanguage(lang)}
              >
                <Text style={[styles.chipText, language === lang && styles.chipTextActive]}>{lang}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Personality */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>✨ His Personality</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            placeholder="How he spoke, his nature, his values, his sense of humour, how he showed love..."
            placeholderTextColor="#5A5A8A"
            value={personality}
            onChangeText={setPersonality}
            multiline
            numberOfLines={5}
            textAlignVertical="top"
          />
        </View>

        {/* AI Provider */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>🤖 AI Provider</Text>
          {PROVIDERS.map((p) => (
            <TouchableOpacity
              key={p.id}
              style={[styles.providerCard, provider === p.id && { borderColor: p.color + '88', backgroundColor: p.color + '11' }]}
              onPress={() => setProvider(p.id)}
              activeOpacity={0.8}
            >
              <View style={styles.providerTop}>
                <View style={[styles.radio, provider === p.id && { borderColor: p.color }]}>
                  {provider === p.id && <View style={[styles.radioDot, { backgroundColor: p.color }]} />}
                </View>
                <Text style={styles.providerName}>{p.label}</Text>
                <View style={[styles.badge, { backgroundColor: p.badge === 'FREE' ? '#1A3A1A' : '#3A1A1A', borderColor: p.badge === 'FREE' ? '#3CE03C40' : '#E03C3C40' }]}>
                  <Text style={[styles.badgeText, { color: p.badge === 'FREE' ? '#5CE05C' : '#E05C5C' }]}>{p.badge}</Text>
                </View>
              </View>
              <Text style={styles.providerNote}>{p.note}</Text>
              <TouchableOpacity onPress={() => Linking.openURL(p.url)}>
                <Text style={[styles.providerLink, { color: p.color }]}>Get free key →</Text>
              </TouchableOpacity>
            </TouchableOpacity>
          ))}
        </View>

        {/* API Keys */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>🔑 API Keys</Text>
          <Text style={styles.keyNote}>Stored only on your device. Never shared.</Text>

          {provider === 'claude' && (
            <>
              <Text style={styles.label}>Anthropic API Key</Text>
              <View style={styles.keyRow}>
                <TextInput
                  style={[styles.input, styles.keyInput]}
                  placeholder="sk-ant-..."
                  placeholderTextColor="#5A5A8A"
                  value={claudeKey}
                  onChangeText={setClaudeKey}
                  secureTextEntry={!showClaudeKey}
                  autoCapitalize="none"
                  autoCorrect={false}
                  spellCheck={false}
                />
                <TouchableOpacity style={styles.showBtn} onPress={() => setShowClaudeKey((v) => !v)}>
                  <Text style={styles.showBtnText}>{showClaudeKey ? 'Hide' : 'Show'}</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.label}>Groq Key (for voice transcription)</Text>
              <View style={styles.keyRow}>
                <TextInput
                  style={[styles.input, styles.keyInput]}
                  placeholder="gsk_..."
                  placeholderTextColor="#5A5A8A"
                  value={apiKey}
                  onChangeText={setApiKey}
                  secureTextEntry={!showKey}
                  autoCapitalize="none"
                  autoCorrect={false}
                  spellCheck={false}
                />
                <TouchableOpacity style={styles.showBtn} onPress={() => setShowKey((v) => !v)}>
                  <Text style={styles.showBtnText}>{showKey ? 'Hide' : 'Show'}</Text>
                </TouchableOpacity>
              </View>
            </>
          )}

          {provider !== 'gemini' && provider !== 'claude' && (
            <>
              <Text style={styles.label}>{selectedProvider.keyLabel}</Text>
              <View style={styles.keyRow}>
                <TextInput
                  style={[styles.input, styles.keyInput]}
                  placeholder={`${selectedProvider.keyPrefix}...`}
                  placeholderTextColor="#5A5A8A"
                  value={apiKey}
                  onChangeText={setApiKey}
                  secureTextEntry={!showKey}
                  autoCapitalize="none"
                  autoCorrect={false}
                  spellCheck={false}
                />
                <TouchableOpacity style={styles.showBtn} onPress={() => setShowKey((v) => !v)}>
                  <Text style={styles.showBtnText}>{showKey ? 'Hide' : 'Show'}</Text>
                </TouchableOpacity>
              </View>
            </>
          )}

          {provider === 'gemini' && (
            <>
              <Text style={styles.label}>Gemini API Key</Text>
              <View style={styles.keyRow}>
                <TextInput
                  style={[styles.input, styles.keyInput]}
                  placeholder="AIza..."
                  placeholderTextColor="#5A5A8A"
                  value={geminiKey}
                  onChangeText={setGeminiKey}
                  secureTextEntry={!showGeminiKey}
                  autoCapitalize="none"
                  autoCorrect={false}
                  spellCheck={false}
                />
                <TouchableOpacity style={styles.showBtn} onPress={() => setShowGeminiKey((v) => !v)}>
                  <Text style={styles.showBtnText}>{showGeminiKey ? 'Hide' : 'Show'}</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.label}>Groq Key (for voice transcription)</Text>
              <View style={styles.keyRow}>
                <TextInput
                  style={[styles.input, styles.keyInput]}
                  placeholder="gsk_..."
                  placeholderTextColor="#5A5A8A"
                  value={apiKey}
                  onChangeText={setApiKey}
                  secureTextEntry={!showKey}
                  autoCapitalize="none"
                  autoCorrect={false}
                  spellCheck={false}
                />
                <TouchableOpacity style={styles.showBtn} onPress={() => setShowKey((v) => !v)}>
                  <Text style={styles.showBtnText}>{showKey ? 'Hide' : 'Show'}</Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>

        {/* Father's Voice Clone */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>🎙️ Father's Real Voice</Text>
          <View style={styles.voiceBanner}>
            <Text style={styles.voiceBannerTitle}>Speak in his actual voice</Text>
            <Text style={styles.voiceBannerText}>
              Upload recordings of your father to ElevenLabs, clone his voice, then paste the Voice ID here. The AI will respond using his real voice — not a generic one.
            </Text>
            <TouchableOpacity onPress={() => Linking.openURL('https://elevenlabs.io/voice-lab')}>
              <Text style={styles.voiceBannerLink}>→ Open ElevenLabs Voice Lab (free tier available)</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.stepsBox}>
            <Text style={styles.stepText}>1. Go to elevenlabs.io → Voice Lab → Add Voice</Text>
            <Text style={styles.stepText}>2. Upload audio/video recordings of your father</Text>
            <Text style={styles.stepText}>3. Name the voice and click Create</Text>
            <Text style={styles.stepText}>4. Copy the Voice ID from the voice page</Text>
            <Text style={styles.stepText}>5. Paste your ElevenLabs API key and Voice ID below</Text>
          </View>

          <Text style={styles.label}>ElevenLabs API Key</Text>
          <View style={styles.keyRow}>
            <TextInput
              style={[styles.input, styles.keyInput]}
              placeholder="sk_..."
              placeholderTextColor="#5A5A8A"
              value={elevenlabsKey}
              onChangeText={setElevenlabsKey}
              secureTextEntry={!showElevenKey}
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
            />
            <TouchableOpacity style={styles.showBtn} onPress={() => setShowElevenKey((v) => !v)}>
              <Text style={styles.showBtnText}>{showElevenKey ? 'Hide' : 'Show'}</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.label}>Voice ID (from ElevenLabs)</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. pNInz6obpgDQGcFmaJgB"
            placeholderTextColor="#5A5A8A"
            value={elevenlabsVoiceId}
            onChangeText={setElevenlabsVoiceId}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
          />

          {elevenlabsKey && elevenlabsVoiceId && (
            <>
              <View style={styles.voiceActiveBox}>
                <Text style={styles.voiceActiveText}>✓ His voice is configured — the AI will speak as him</Text>
              </View>

              <Text style={[styles.sectionTitle, { marginTop: 16 }]}>🎛️ Accent Tuning</Text>
              <Text style={styles.voiceInactiveText}>
                Adjust these to make the voice sound more like your father's natural Tamil accent.
              </Text>

              <VoiceKnob
                label="Accent Similarity"
                hint="Higher = more like original recordings"
                value={voiceSimilarity}
                onChange={setVoiceSimilarity}
                color="#9E6EC9"
              />
              <VoiceKnob
                label="Expressiveness"
                hint="Lower = more natural, Higher = more controlled"
                value={voiceStability}
                onChange={setVoiceStability}
                color="#6EC9C9"
                inverted
              />
              <VoiceKnob
                label="Accent Style"
                hint="Higher = stronger regional accent"
                value={voiceStyle}
                onChange={setVoiceStyle}
                color="#C9A96E"
              />
              <VoiceKnob
                label="Speaking Speed"
                hint="Lower = slower & clearer. 82% is best for Tamil."
                value={voiceSpeed}
                onChange={setVoiceSpeed}
                color="#6EC96E"
              />
            </>
          )}

          {!(elevenlabsKey && elevenlabsVoiceId) && (
            <Text style={styles.voiceInactiveText}>
              Leave empty to use device voice instead
            </Text>
          )}
        </View>

        {/* Daily Reminder */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>🕯️ Daily Reminder</Text>
          <View style={styles.reminderRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.reminderLabel}>Remind me to talk to him</Text>
              <Text style={styles.reminderHint}>A gentle notification each day</Text>
            </View>
            <Switch
              value={reminderEnabled}
              onValueChange={(v) => setReminderEnabled(v)}
              trackColor={{ false: C.border, true: '#C9A96E44' }}
              thumbColor={reminderEnabled ? C.accent : C.muted}
            />
          </View>
          {reminderEnabled && (
            <View style={styles.timeRow}>
              <Text style={styles.timeLabel}>Time:</Text>
              <TouchableOpacity style={styles.timeBtn} onPress={() => setReminderHour(h => (h - 1 + 24) % 24)}>
                <Text style={styles.timeBtnText}>−</Text>
              </TouchableOpacity>
              <Text style={styles.timeValue}>{String(reminderHour).padStart(2, '0')}:{String(reminderMinute).padStart(2, '0')}</Text>
              <TouchableOpacity style={styles.timeBtn} onPress={() => setReminderHour(h => (h + 1) % 24)}>
                <Text style={styles.timeBtnText}>+</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Backup & Restore */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>💾 Backup & Restore</Text>
          <Text style={styles.voiceInactiveText}>Keep a safe copy of his memories. Never lose them.</Text>
          <View style={styles.backupRow}>
            <TouchableOpacity style={styles.backupBtn} onPress={exportBackup}>
              <Text style={styles.backupBtnText}>⬆ Export Backup</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.backupBtn, styles.backupBtnImport]} onPress={importBackup}>
              <Text style={[styles.backupBtnText, { color: '#6EC9C9' }]}>⬇ Import Backup</Text>
            </TouchableOpacity>
          </View>
        </View>

        <TouchableOpacity
          style={styles.testBtn}
          onPress={testConnection}
          disabled={testing || saving}
        >
          {testing
            ? <ActivityIndicator color="#6EC9C9" />
            : <Text style={styles.testBtnText}>🔌 Test API Connection</Text>
          }
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.saveBtn, saved && styles.saveBtnSuccess]}
          onPress={save}
          disabled={saving}
        >
          {saving
            ? <ActivityIndicator color="#04040F" />
            : <Text style={styles.saveBtnText}>{saved ? '✓ Profile Saved!' : 'Save Profile'}</Text>
          }
        </TouchableOpacity>

        <Text style={styles.footer}>🕯️ Built with love, to keep memories alive forever.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const C = {
  bg: '#04040F',
  surface: '#0A0A1E',
  card: '#0F0F28',
  border: '#1E1E4A',
  text: '#D0D0F0',
  muted: '#5A5A8A',
  accent: '#C9A96E',
  success: '#5CE05C',
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  container: { padding: 20, paddingBottom: TAB_BAR_SPACE + 20 },
  header: { paddingTop: 60, paddingBottom: 24, gap: 8 },
  headerTitle: { color: '#E8D5A3', fontSize: 26, fontWeight: '700' },
  headerSub: { color: C.muted, fontSize: 14, lineHeight: 20 },
  section: {
    marginBottom: 20,
    backgroundColor: C.card,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: C.border,
    gap: 8,
  },
  sectionTitle: { color: C.text, fontSize: 16, fontWeight: '700', marginBottom: 4 },
  label: { color: C.muted, fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1, marginTop: 8 },
  input: {
    backgroundColor: C.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    color: C.text,
    fontSize: 15,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 4,
  },
  textArea: { minHeight: 110, paddingTop: 12 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
  chipActive: { borderColor: C.accent, backgroundColor: C.accent + '22' },
  chipText: { color: C.muted, fontSize: 13 },
  chipTextActive: { color: C.accent, fontWeight: '700' },
  providerCard: {
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: C.border,
    backgroundColor: C.surface,
    padding: 14,
    gap: 6,
    marginTop: 8,
  },
  providerTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: C.muted, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  providerName: { color: C.text, fontSize: 15, fontWeight: '700', flex: 1 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, borderWidth: 1 },
  badgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  providerNote: { color: C.muted, fontSize: 13, lineHeight: 18 },
  providerLink: { fontSize: 13, fontWeight: '600', marginTop: 2 },
  keyNote: { color: C.muted, fontSize: 13 },
  keyRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  keyInput: { flex: 1, marginTop: 0 },
  showBtn: { paddingHorizontal: 14, paddingVertical: 12, backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.border },
  showBtnText: { color: C.accent, fontSize: 13, fontWeight: '600' },
  saveBtn: {
    backgroundColor: C.accent,
    paddingVertical: 18,
    borderRadius: 18,
    alignItems: 'center',
    marginTop: 8,
    shadowColor: C.accent,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 8,
  },
  saveBtnSuccess: { backgroundColor: C.success, shadowColor: C.success },
  saveBtnText: { color: '#04040F', fontSize: 16, fontWeight: '800' },
  testBtn: {
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    borderWidth: 1.5,
    borderColor: '#6EC9C9',
    backgroundColor: '#0A1E1E',
  },
  testBtnText: { color: '#6EC9C9', fontSize: 15, fontWeight: '700' },
  footer: { color: C.muted, fontSize: 13, textAlign: 'center', marginTop: 28 },
  voiceBanner: {
    backgroundColor: '#1A0A2E',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#9E6EC940',
    gap: 6,
  },
  voiceBannerTitle: { color: '#C9A0FF', fontSize: 15, fontWeight: '700' },
  voiceBannerText: { color: C.muted, fontSize: 13, lineHeight: 19 },
  voiceBannerLink: { color: '#9E6EC9', fontSize: 13, fontWeight: '600', marginTop: 4 },
  stepsBox: {
    backgroundColor: C.surface,
    borderRadius: 12,
    padding: 12,
    gap: 5,
    borderWidth: 1,
    borderColor: C.border,
  },
  stepText: { color: C.muted, fontSize: 13, lineHeight: 20 },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 4 },
  photoCircle: { width: 72, height: 72, borderRadius: 36, borderWidth: 2, borderColor: C.accent },
  photoPlaceholder: { width: 72, height: 72, borderRadius: 36, borderWidth: 2, borderColor: C.border, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' },
  photoPlaceholderText: { color: C.muted, fontSize: 32, lineHeight: 36 },
  photoLabel: { color: C.text, fontSize: 14, fontWeight: '600' },
  photoHint: { color: C.muted, fontSize: 12 },
  reminderRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 },
  reminderLabel: { color: C.text, fontSize: 14, fontWeight: '600' },
  reminderHint: { color: C.muted, fontSize: 12, marginTop: 2 },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 12 },
  timeLabel: { color: C.muted, fontSize: 13 },
  timeBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  timeBtnText: { color: C.text, fontSize: 20, lineHeight: 24 },
  timeValue: { color: C.accent, fontSize: 22, fontWeight: '700', minWidth: 70, textAlign: 'center' },
  backupRow: { flexDirection: 'row', gap: 12, marginTop: 10 },
  backupBtn: { flex: 1, paddingVertical: 14, borderRadius: 14, borderWidth: 1.5, borderColor: C.accent + '66', backgroundColor: C.accent + '11', alignItems: 'center' },
  backupBtnImport: { borderColor: '#6EC9C966', backgroundColor: '#6EC9C911' },
  backupBtnText: { color: C.accent, fontSize: 14, fontWeight: '700' },
  voiceActiveBox: {
    backgroundColor: '#0A2A0A',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#3CE03C40',
    marginTop: 4,
  },
  voiceActiveText: { color: '#5CE05C', fontSize: 13, fontWeight: '600' },
  voiceInactiveText: { color: C.muted, fontSize: 12, marginTop: 4, fontStyle: 'italic' },
});
