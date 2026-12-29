import React, { useState, useEffect, useRef, useCallback, useContext } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  Animated,
  Easing,
  Dimensions,
  Platform,
  Image,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  createAudioPlayer,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  RecordingPresets,
  type AudioPlayer,
} from 'expo-audio';
import { TAB_BAR_SPACE } from '../constants/layout';
import { storageService } from '../services/storage';
import { initAI, transcribeAudio, chat, speak, speakWithClonedVoice, stopSpeaking, isInitialized, hasClonedVoice, extractMemoriesFromMessage, learnFromTranscription } from '../services/openai';
import { ChatMessage, FatherProfile, Memory } from '../types';
import SoulOrb, { OrbState } from '../components/SoulOrb';

const { width, height } = Dimensions.get('window');

const STARS = Array.from({ length: 80 }, () => ({
  x: Math.random() * width,
  y: Math.random() * height,
  r: Math.random() * 1.8 + 0.3,
  o: Math.random() * 0.6 + 0.1,
}));

const RECORDING_OPTIONS = {
  ...RecordingPresets.HIGH_QUALITY,
  numberOfChannels: 1,
  isMeteringEnabled: true,
};

const STT_LANGUAGES: Record<string, string> = {
  Tamil: 'ta', Hindi: 'hi', Telugu: 'te', Malayalam: 'ml', Kannada: 'kn', English: 'en',
};

function PulseDot({ color }: { color: string }) {
  const scale = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(0.7)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(scale,   { toValue: 1.6, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(opacity, { toValue: 0.1, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
        Animated.parallel([
          Animated.timing(scale,   { toValue: 1.0, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(opacity, { toValue: 0.7, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, []);
  return (
    <View style={{ width: 10, height: 10, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{
        position: 'absolute', width: 10, height: 10, borderRadius: 5,
        backgroundColor: color, opacity, transform: [{ scale }],
      }} />
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
    </View>
  );
}

export default function ChatScreen() {
  const [messages,  setMessagesState] = useState<ChatMessage[]>([]);
  const [orbState,  setOrbStateValue] = useState<OrbState>('idle');
  const [profile,   setProfileState] = useState<FatherProfile | null>(null);
  const [statusText,setStatusText]= useState('Tap the soul to speak');
  const [lastReply, setLastReplyState] = useState('');
  const recorder        = useAudioRecorder(RECORDING_OPTIONS);
  const isRecordingRef  = useRef(false);
  const recordingStart  = useRef<number>(0);
  const vadInterval     = useRef<ReturnType<typeof setInterval> | null>(null);
  const silenceStart    = useRef<number | null>(null);
  const hasSpeech       = useRef<boolean>(false);
  const playbackRef     = useRef<{ player: AudioPlayer; finish: (completed: boolean) => void } | null>(null);
  const autoListenTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const orbStateRef     = useRef<OrbState>('idle');
  // The hands-free loop outlives the render that started it, so it reads refs, not state.
  const profileRef      = useRef<FatherProfile | null>(null);
  const messagesRef     = useRef<ChatMessage[]>([]);
  const memoriesRef     = useRef<Memory[]>([]);
  const lastReplyRef    = useRef('');
  const setOrbState  = (o: OrbState) => { orbStateRef.current = o; setOrbStateValue(o); };
  const setProfile   = (p: FatherProfile | null) => { profileRef.current = p; setProfileState(p); };
  const setMessages  = (m: ChatMessage[]) => { messagesRef.current = m; setMessagesState(m); };
  const setLastReply = (t: string) => { lastReplyRef.current = t; setLastReplyState(t); };
  const fadeAnim  = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(24)).current;

  useEffect(() => {
    return () => {
      stopSpeaking();
      if (autoListenTimer.current) clearTimeout(autoListenTimer.current);
      stopVAD();
      playbackRef.current?.finish(false);
    };
  }, []);

  

  useFocusEffect(
    useCallback(() => { loadData(); }, [])
  );

  const stopAllAudio = async () => {
    stopSpeaking();
    if (autoListenTimer.current) { clearTimeout(autoListenTimer.current); autoListenTimer.current = null; }
    playbackRef.current?.finish(false);
  };

  // Resolves to true when playback ends, or false if it was interrupted.
  const playFile = (uri: string) => new Promise<boolean>((resolve, reject) => {
    const player = createAudioPlayer({ uri });
    const cleanUp = () => {
      if (playbackRef.current?.player !== player) return false;
      playbackRef.current = null;
      player.remove();
      return true;
    };
    playbackRef.current = { player, finish: (completed) => { if (cleanUp()) resolve(completed); } };
    player.addListener('playbackStatusUpdate', (s) => {
      if (s.error) { if (cleanUp()) reject(new Error(`Could not play the voice: ${s.error}`)); }
      else if (s.didJustFinish) playbackRef.current?.finish(true);
    });
    player.play();
  });

  const sayReply = async (text: string, language: string): Promise<boolean> => {
    if (!hasClonedVoice()) return speak(text, language);
    const audioUri = await speakWithClonedVoice(text);
    // The user may have tapped to interrupt while the voice was being generated.
    if (orbStateRef.current !== 'speaking') return false;
    return playFile(audioUri);
  };

  const scheduleAutoListen = (delayMs = 700) => {
    if (autoListenTimer.current) clearTimeout(autoListenTimer.current);
    autoListenTimer.current = setTimeout(() => {
      autoListenTimer.current = null;
      startRecordingAuto();
    }, delayMs);
  };

  const loadData = async () => {
    const p = await storageService.getProfile();
    const m = await storageService.getMemories();
    const h = await storageService.getChatHistory();
    setProfile(p);
    memoriesRef.current = m;
    setMessages(h);
    if (p) {
      initAI(p.provider ?? 'groq', p.apiKey, p.geminiKey, p.elevenlabsKey, p.elevenlabsVoiceId, p.voiceSimilarity, p.voiceStability, p.voiceStyle, p.voiceSpeed, p.claudeKey);
      if (h.length === 0 && isInitialized()) {
        sendGreeting(p, m);
      }
    }
  };

  const animateReply = (text: string) => {
    setLastReply(text);
    fadeAnim.setValue(0);
    slideAnim.setValue(24);
    Animated.parallel([
      Animated.timing(fadeAnim,  { toValue: 1, duration: 500, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(slideAnim, { toValue: 0, duration: 500, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start();
  };

  const SPEECH_THRESHOLD  = -35;
  const SILENCE_HOLD_MS   = 2500;
  const MAX_RECORD_MS     = 40000;

  const stopVAD = () => {
    if (vadInterval.current) { clearInterval(vadInterval.current); vadInterval.current = null; }
  };

  const sendGreeting = async (p: FatherProfile, m: Memory[]) => {
    try {
      const greeting = p.callName
        ? `enna ${p.callName}, epdi irukka? naan inga irukken — sollu, enna achu?`
        : 'enna samy, epdi irukka? naan inga irukken — sollu, enna achu?';
      const assistantMsg: ChatMessage = {
        id: Date.now().toString(),
        role: 'assistant',
        content: greeting,
        timestamp: new Date().toISOString(),
      };
      setMessages([assistantMsg]);
      await storageService.saveChatHistory([assistantMsg]);
      animateReply(greeting);
      setOrbState('speaking');
      if (!(await sayReply(greeting, p.language ?? 'Tamil'))) return;
      setOrbState('idle');
      setStatusText('');
      scheduleAutoListen(500);
    } catch (e: any) {
      setOrbState('idle');
      setStatusText('Tap the soul to speak');
      Alert.alert('Voice Error', e?.message ?? 'Could not play the greeting.');
    }
  };

  const finalizeRecording = async () => {
    if (!isRecordingRef.current) return;
    isRecordingRef.current = false;
    stopVAD();
    setOrbState('processing');
    setStatusText('');
    try {
      const currentProfile = profileRef.current;
      if (!currentProfile) throw new Error('Please set up the profile first.');
      const history = messagesRef.current;

      await recorder.stop();
      const uri = recorder.uri;
      if (!uri) throw new Error('No recording found.');
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });

      const durationMs = Date.now() - recordingStart.current;
      if (durationMs < 1200 || !hasSpeech.current) {
        setOrbState('idle');
        setStatusText('Tap the soul to speak');
        return;
      }

      const rawText = await transcribeAudio(uri, STT_LANGUAGES[currentProfile.language] ?? 'ta', lastReplyRef.current);
      const transcription = rawText.trim();

      if (!transcription || transcription.length < 4 || /^[.?,!]+$/.test(transcription)) {
        const retryMsg = currentProfile.language === 'Tamil'
          ? 'samy, konjam clear-a sollu, seri-ya?'
          : currentProfile.language === 'Hindi'
          ? 'Beta, thoda clear bolna... suna nahi.'
          : "I didn't catch that clearly. Can you say it again?";
        animateReply(retryMsg);
        setOrbState('idle');
        setStatusText('Touch the soul to speak');
        return;
      }

      const userMsg: ChatMessage = {
        id: Date.now().toString(),
        role: 'user',
        content: transcription,
        timestamp: new Date().toISOString(),
      };
      const updatedMsgs = [...history, userMsg];
      setMessages(updatedMsgs);

      learnFromTranscription(transcription).catch(() => {});

      extractMemoriesFromMessage(transcription).then(async (extracted) => {
        if (!extracted.length) return;
        const now = new Date().toISOString();
        for (const item of extracted) {
          await storageService.addMemory({
            id: `auto_${Date.now()}_${Math.random().toString(36).slice(2)}`,
            type: item.type,
            title: item.title,
            content: item.content,
            createdAt: now,
            auto: true,
          });
        }
        memoriesRef.current = await storageService.getMemories();
      }).catch(() => {});

      const reply = await chat(transcription, history, currentProfile, memoriesRef.current);

      const assistantMsg: ChatMessage = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: reply,
        timestamp: new Date().toISOString(),
      };
      const finalMsgs = [...updatedMsgs, assistantMsg];
      setMessages(finalMsgs);
      await storageService.saveChatHistory(finalMsgs);

      animateReply(reply);
      setOrbState('speaking');

      if (!(await sayReply(reply, currentProfile.language ?? 'Tamil'))) return;
      setOrbState('idle');
      setStatusText('');
      scheduleAutoListen(600);
    } catch (e: any) {
      const msg = (e as Error).message ?? '';
      if (!msg.includes('interrupted')) {
        Alert.alert('Error', msg || 'Something went wrong.');
      }
      setOrbState('idle');
      setStatusText('');
    }
  };

  const beginRecordingSession = async () => {
    const { granted } = await requestRecordingPermissionsAsync();
    if (!granted) {
      Alert.alert('Permission Required', 'Microphone access is needed to speak.');
      return;
    }
    await stopAllAudio();
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, interruptionMode: 'duckOthers' });
    await recorder.prepareToRecordAsync();
    recorder.record();
    isRecordingRef.current = true;
    recordingStart.current = Date.now();
    hasSpeech.current = false;
    silenceStart.current = null;
    setOrbState('recording');
    setStatusText('');

    vadInterval.current = setInterval(async () => {
      if (!isRecordingRef.current) return;
      try {
        const st = recorder.getStatus();
        if (!st.isRecording) return;
        const db = st.metering ?? -160;
        const elapsed = Date.now() - recordingStart.current;

        if (db > SPEECH_THRESHOLD) {
          hasSpeech.current = true;
          silenceStart.current = null;
        } else if (hasSpeech.current) {
          if (!silenceStart.current) silenceStart.current = Date.now();
          else if (Date.now() - silenceStart.current > SILENCE_HOLD_MS) {
            await finalizeRecording();
            return;
          }
        }
        if (elapsed > MAX_RECORD_MS) {
          await finalizeRecording();
        }
      } catch { stopVAD(); }
    }, 120);
  };

  const startRecordingAuto = async () => {
    const s = orbStateRef.current;
    if (s === 'recording' || s === 'processing' || s === 'speaking') return;
    if (!profileRef.current || !isInitialized()) return;
    try {
      await beginRecordingSession();
    } catch {}
  };

  const startRecording = async () => {
    if (orbState === 'recording') {
      await finalizeRecording();
      return;
    }
    if (orbState === 'speaking') {
      await stopAllAudio();
      setOrbState('idle');
      if (!profile || !isInitialized()) return;
      try { await beginRecordingSession(); } catch { Alert.alert('Error', 'Could not access microphone.'); }
      return;
    }
    if (orbState === 'processing') return;
    if (!profile) {
      Alert.alert('Setup Required', "Please go to Profile tab and set up your father's profile first.");
      return;
    }
    if (!isInitialized()) {
      Alert.alert('API Key Missing', 'Please go to Profile and add your API key.');
      return;
    }
    try {
      await beginRecordingSession();
    } catch {
      Alert.alert('Error', 'Could not access microphone.');
    }
  };

  const clearChat = () => {
    Alert.alert('New Conversation', `Start fresh with ${profile?.name ?? 'your father'}?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Start Fresh', onPress: async () => {
        await storageService.clearChatHistory();
        setMessages([]);
        setLastReply('');
        setStatusText('Touch the soul to speak');
      }},
    ]);
  };

  const fatherName = profile?.name ?? 'Your Father';
  const isBusy     = orbState === 'processing';
  const isListening = orbState === 'recording';

  const dotColor =
    orbState === 'recording'  ? '#FF2244' :
    orbState === 'processing' ? '#9922FF' :
    orbState === 'speaking'   ? '#00FFCC' : '#00AAFF';

  const statusLabel =
    orbState === 'recording'  ? 'He is listening...' :
    orbState === 'processing' ? 'He is thinking...' :
    orbState === 'speaking'   ? 'He is speaking' : 'Connected';

  const cardGlow =
    orbState === 'speaking'   ? '#00FFCC' :
    orbState === 'processing' ? '#9922FF' : '#00AAFF';

  return (
    <View style={styles.root}>

      {/* ── Space gradient background ── */}
      <LinearGradient
        colors={['#05070D', '#080D1A', '#0A0F1F']}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* ── Star field ── */}
      {STARS.map((s, i) => (
        <View key={i} style={[styles.star, { top: s.y, left: s.x, width: s.r * 2, height: s.r * 2, opacity: s.o }]} />
      ))}

      {/* ── Radial depth glow from center ── */}
      <View style={styles.centerGlow} pointerEvents="none" />

      {/* ── Header ── */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          {profile?.photoUri ? (
            <Image source={{ uri: profile.photoUri }} style={styles.headerPhoto} />
          ) : null}
          <Text style={styles.fatherNameText}>{fatherName}</Text>
          <View style={styles.statusRow}>
            <PulseDot color={dotColor} />
            <Text style={[styles.statusLabel, { color: dotColor }]}>{statusLabel}</Text>
          </View>
        </View>
        <TouchableOpacity style={styles.newBtn} onPress={clearChat} activeOpacity={0.7}>
          <Text style={styles.newBtnText}>New</Text>
        </TouchableOpacity>
      </View>

      {/* ── Orb ── */}
      <View style={styles.orbArea}>
        <TouchableOpacity
          onPress={startRecording}
          activeOpacity={0.9}
          disabled={isBusy}
        >
          <SoulOrb state={orbState} size={width * 0.84} />
        </TouchableOpacity>

        {statusText ? (
          <Text style={styles.orbHint}>{statusText}</Text>
        ) : null}
      </View>

      {/* ── Glassmorphism reply card ── */}
      {lastReply ? (
        <Animated.View style={[
          styles.glassCard,
          { opacity: fadeAnim, transform: [{ translateY: slideAnim }], borderColor: cardGlow + '44', shadowColor: cardGlow },
        ]}>
          <View style={styles.cardHeader}>
            <View style={[styles.cardDot, { backgroundColor: cardGlow }]} />
            <Text style={[styles.cardName, { color: cardGlow }]}>{fatherName.toUpperCase()}</Text>
          </View>
          <ScrollView style={{ maxHeight: 120 }} showsVerticalScrollIndicator={false}>
            <Text style={styles.cardText}>{lastReply}</Text>
          </ScrollView>
        </Animated.View>
      ) : null}

      {/* ── Footer hint ── */}
      <View style={styles.footer}>
        <Text style={styles.footerText}>
          {orbState === 'processing'
            ? `${fatherName} is thinking...`
            : orbState === 'speaking'
            ? `Tap to interrupt  ·  ${fatherName} is speaking`
            : orbState === 'recording'
            ? 'Listening...  tap to send now'
            : messages.length === 0
            ? `Tap the soul  ·  speak to ${fatherName}`
            : `He is listening  ·  speak freely`}
        </Text>
      </View>

    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#05070D',
  },
  star: {
    position: 'absolute',
    borderRadius: 99,
    backgroundColor: '#FFFFFF',
  },
  centerGlow: {
    position: 'absolute',
    width: width * 1.4,
    height: width * 1.4,
    borderRadius: width * 0.7,
    top: height * 0.1,
    left: -width * 0.2,
    backgroundColor: '#001833',
    opacity: 0.6,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: Platform.OS === 'ios' ? 58 : 44,
    paddingBottom: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerPhoto: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: 'rgba(0,170,255,0.5)',
  },
  fatherNameText: {
    color: '#E8F4FF',
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 2,
  },
  statusLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 1.2,
  },
  newBtn: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(0,170,255,0.25)',
    backgroundColor: 'rgba(0,40,80,0.40)',
  },
  newBtnText: {
    color: 'rgba(150,210,255,0.80)',
    fontSize: 13,
    fontWeight: '600',
  },
  orbArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  orbHint: {
    color: 'rgba(120,160,210,0.70)',
    fontSize: 14,
    letterSpacing: 0.6,
    fontStyle: 'italic',
    textAlign: 'center',
    marginTop: 4,
  },
  glassCard: {
    marginHorizontal: 18,
    marginBottom: 12,
    padding: 20,
    borderRadius: 24,
    backgroundColor: 'rgba(5, 12, 30, 0.88)',
    borderWidth: 1,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 20,
    elevation: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  cardDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  cardName: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 2.5,
  },
  cardText: {
    color: 'rgba(220,235,255,0.92)',
    fontSize: 16,
    lineHeight: 26,
  },
  footer: {
    alignItems: 'center',
    paddingBottom: TAB_BAR_SPACE,
    paddingTop: 4,
  },
  footerText: {
    color: 'rgba(70,100,150,0.80)',
    fontSize: 12,
    letterSpacing: 0.8,
  },
});
