import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  Modal,
  Alert,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { Colors } from '../constants/colors';
import { TAB_BAR_SPACE } from '../constants/layout';
import { storageService } from '../services/storage';
import { transcribeRecording } from '../services/openai';
import { Memory } from '../types';

const MEMORY_TYPES: Memory['type'][] = ['story', 'trait', 'saying', 'habit', 'value', 'other'];

const TYPE_EMOJIS: Record<Memory['type'], string> = {
  story: '📖',
  trait: '✨',
  saying: '💬',
  habit: '🔄',
  value: '❤️',
  audio: '🎙️',
  other: '📝',
};

const TYPE_COLORS: Record<Memory['type'], string> = {
  story: '#6E9EC9',
  trait: '#9EC96E',
  saying: '#C9C96E',
  habit: '#C96EC9',
  value: '#E05C5C',
  audio: '#5CE0C9',
  other: '#8A8AB0',
};

export default function MemoriesScreen() {
  const [memories, setMemories] = useState<Memory[]>([]);
  const [modalVisible, setModalVisible] = useState(false);
  const [editMemory, setEditMemory] = useState<Memory | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [type, setType] = useState<Memory['type']>('story');
  const [uploadModalVisible, setUploadModalVisible] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<'idle' | 'transcribing' | 'done' | 'error'>('idle');
  const [uploadFileName, setUploadFileName] = useState('');
  const [transcription, setTranscription] = useState('');
  const [uploadTitle, setUploadTitle] = useState('');

  useEffect(() => {
    loadMemories();
  }, []);

  const loadMemories = async () => {
    const m = await storageService.getMemories();
    setMemories(m);
  };

  const openUpload = () => {
    setUploadStatus('idle');
    setTranscription('');
    setUploadFileName('');
    setUploadTitle('');
    setUploadModalVisible(true);
  };

  const pickAndTranscribe = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['audio/*', 'video/*'],
        copyToCacheDirectory: true,
      });

      if (result.canceled || !result.assets?.length) return;

      const asset = result.assets[0];
      setUploadFileName(asset.name);
      setUploadTitle(asset.name.replace(/\.[^.]+$/, ''));
      setUploadStatus('transcribing');

      const text = await transcribeRecording(asset.uri);
      setTranscription(text);
      setUploadStatus('done');
    } catch (e: any) {
      console.error(e);
      setUploadStatus('error');
    }
  };

  const saveTranscription = async () => {
    if (!transcription.trim()) return;
    const newMemory: Memory = {
      id: Date.now().toString(),
      type: 'story',
      title: uploadTitle.trim() || 'Recording from father',
      content: transcription.trim(),
      createdAt: new Date().toISOString(),
    };
    await storageService.addMemory(newMemory);
    setUploadModalVisible(false);
    loadMemories();
  };

  const openAdd = () => {
    setEditMemory(null);
    setTitle('');
    setContent('');
    setType('story');
    setModalVisible(true);
  };

  const openEdit = (memory: Memory) => {
    setEditMemory(memory);
    setTitle(memory.title);
    setContent(memory.content);
    setType(memory.type);
    setModalVisible(true);
  };

  const save = async () => {
    if (!title.trim() || !content.trim()) {
      Alert.alert('Missing Info', 'Please fill in both title and memory.');
      return;
    }

    if (editMemory) {
      const updated: Memory = { ...editMemory, title: title.trim(), content: content.trim(), type };
      await storageService.updateMemory(updated);
    } else {
      const newMemory: Memory = {
        id: Date.now().toString(),
        type,
        title: title.trim(),
        content: content.trim(),
        createdAt: new Date().toISOString(),
      };
      await storageService.addMemory(newMemory);
    }

    setModalVisible(false);
    loadMemories();
  };

  const deleteMemory = useCallback((id: string) => {
    Alert.alert('Delete Memory', 'Are you sure you want to delete this memory?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await storageService.deleteMemory(id);
          loadMemories();
        },
      },
    ]);
  }, []);

  const renderMemory = ({ item }: { item: Memory }) => (
    <TouchableOpacity style={styles.card} onPress={() => openEdit(item)} activeOpacity={0.8}>
      <View style={[styles.typeTag, { backgroundColor: TYPE_COLORS[item.type] + '22', borderColor: TYPE_COLORS[item.type] + '55' }]}>
        <Text style={styles.typeEmoji}>{TYPE_EMOJIS[item.type]}</Text>
        <Text style={[styles.typeLabel, { color: TYPE_COLORS[item.type] }]}>{item.type}</Text>
      </View>
      <Text style={styles.cardTitle}>{item.title}</Text>
      <Text style={styles.cardContent} numberOfLines={2}>{item.content}</Text>
      <TouchableOpacity style={styles.deleteBtn} onPress={() => deleteMemory(item.id)}>
        <Text style={styles.deleteBtnText}>✕</Text>
      </TouchableOpacity>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Memory Bank</Text>
        <Text style={styles.headerSub}>{memories.length} memories preserved</Text>
      </View>

      {memories.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyEmoji}>📚</Text>
          <Text style={styles.emptyTitle}>Add Your First Memory</Text>
          <Text style={styles.emptyText}>
            Share stories, habits, sayings, values — anything that makes your father who he is. The more you add, the more real the conversations become.
          </Text>
        </View>
      ) : (
        <FlatList
          data={memories}
          keyExtractor={(item) => item.id}
          renderItem={renderMemory}
          contentContainerStyle={styles.list}
        />
      )}

      <View style={styles.fabRow}>
        <TouchableOpacity style={styles.fabSecondary} onPress={openUpload}>
          <Text style={styles.fabSecondaryText}>🎥 From Recording</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.fab} onPress={openAdd}>
          <Text style={styles.fabText}>+ Add Memory</Text>
        </TouchableOpacity>
      </View>

      <Modal visible={uploadModalVisible} animationType="slide" presentationStyle="pageSheet">
        <View style={styles.modal}>
          <View style={styles.modalHeader}>
            <TouchableOpacity onPress={() => setUploadModalVisible(false)}>
              <Text style={styles.modalCancel}>Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.modalTitle}>From Recording</Text>
            <TouchableOpacity onPress={saveTranscription} disabled={uploadStatus !== 'done'}>
              <Text style={[styles.modalSave, uploadStatus !== 'done' && { opacity: 0.3 }]}>Save</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.modalBody}>
            <View style={styles.uploadInfoBox}>
              <Text style={styles.uploadInfoTitle}>📼 Upload Father's Video or Audio</Text>
              <Text style={styles.uploadInfoText}>
                Select any video or audio recording of your father. His words will be automatically
                transcribed and saved as a memory — so the AI learns how he spoke and what he said.
              </Text>
            </View>

            {uploadStatus === 'idle' && (
              <TouchableOpacity style={styles.pickBtn} onPress={pickAndTranscribe}>
                <Text style={styles.pickBtnIcon}>📂</Text>
                <Text style={styles.pickBtnText}>Choose Video or Audio File</Text>
                <Text style={styles.pickBtnSub}>MP4, MOV, MP3, M4A, WAV supported</Text>
              </TouchableOpacity>
            )}

            {uploadStatus === 'transcribing' && (
              <View style={styles.transcribingBox}>
                <ActivityIndicator size="large" color={Colors.accent} />
                <Text style={styles.transcribingTitle}>Listening to your father...</Text>
                <Text style={styles.transcribingFile}>{uploadFileName}</Text>
                <Text style={styles.transcribingNote}>
                  This may take a minute depending on the length of the recording.
                </Text>
              </View>
            )}

            {uploadStatus === 'error' && (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>❌ Could not transcribe this file.</Text>
                <Text style={styles.errorSub}>
                  Make sure your API key is set in Profile and the file is under 25MB.
                </Text>
                <TouchableOpacity style={styles.retryBtn} onPress={pickAndTranscribe}>
                  <Text style={styles.retryBtnText}>Try Another File</Text>
                </TouchableOpacity>
              </View>
            )}

            {uploadStatus === 'done' && (
              <View style={styles.doneContainer}>
                <View style={styles.successBadge}>
                  <Text style={styles.successBadgeText}>✓ Transcribed Successfully</Text>
                </View>
                <Text style={styles.label}>Memory Title</Text>
                <TextInput
                  style={styles.input}
                  value={uploadTitle}
                  onChangeText={setUploadTitle}
                  placeholder="Give this memory a title..."
                  placeholderTextColor={Colors.textMuted}
                />
                <Text style={styles.label}>What he said (you can edit)</Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  value={transcription}
                  onChangeText={setTranscription}
                  multiline
                  textAlignVertical="top"
                  placeholderTextColor={Colors.textMuted}
                />
                <TouchableOpacity style={styles.pickAnotherBtn} onPress={pickAndTranscribe}>
                  <Text style={styles.pickAnotherText}>+ Add Another Recording</Text>
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={modalVisible} animationType="slide" presentationStyle="pageSheet">
        <KeyboardAvoidingView
          style={styles.modal}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalHeader}>
            <TouchableOpacity onPress={() => setModalVisible(false)}>
              <Text style={styles.modalCancel}>Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.modalTitle}>{editMemory ? 'Edit Memory' : 'Add Memory'}</Text>
            <TouchableOpacity onPress={save}>
              <Text style={styles.modalSave}>Save</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.modalBody}>
            <Text style={styles.label}>Memory Type</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.typeRow}>
              {MEMORY_TYPES.map((t) => (
                <TouchableOpacity
                  key={t}
                  style={[styles.typeChip, type === t && styles.typeChipActive]}
                  onPress={() => setType(t)}
                >
                  <Text style={styles.typeChipEmoji}>{TYPE_EMOJIS[t]}</Text>
                  <Text style={[styles.typeChipLabel, type === t && styles.typeChipLabelActive]}>
                    {t}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <Text style={styles.label}>Title</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. His morning prayer routine"
              placeholderTextColor={Colors.textMuted}
              value={title}
              onChangeText={setTitle}
            />

            <Text style={styles.label}>Memory</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder="Describe it in as much detail as possible. Include how he spoke, what he did, what he believed..."
              placeholderTextColor={Colors.textMuted}
              value={content}
              onChangeText={setContent}
              multiline
              numberOfLines={8}
              textAlignVertical="top"
            />

            <View style={styles.tipBox}>
              <Text style={styles.tipTitle}>💡 Tips for better conversations</Text>
              <Text style={styles.tipText}>• Include actual phrases or words he often used</Text>
              <Text style={styles.tipText}>• Describe his reaction to certain situations</Text>
              <Text style={styles.tipText}>• Share his beliefs, values, and life philosophy</Text>
              <Text style={styles.tipText}>• Add specific memories with vivid details</Text>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  headerTitle: {
    color: Colors.text,
    fontSize: 26,
    fontWeight: '700',
  },
  headerSub: {
    color: Colors.textMuted,
    fontSize: 13,
    marginTop: 2,
  },
  list: {
    padding: 16,
    gap: 12,
    paddingBottom: TAB_BAR_SPACE + 80,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
    gap: 12,
  },
  emptyEmoji: { fontSize: 48 },
  emptyTitle: { color: Colors.text, fontSize: 20, fontWeight: '700' },
  emptyText: {
    color: Colors.textMuted,
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
  },
  card: {
    backgroundColor: Colors.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 8,
  },
  typeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    borderWidth: 1,
    gap: 4,
  },
  typeEmoji: { fontSize: 12 },
  typeLabel: { fontSize: 11, fontWeight: '600', textTransform: 'capitalize' },
  cardTitle: {
    color: Colors.text,
    fontSize: 16,
    fontWeight: '600',
  },
  cardContent: {
    color: Colors.textMuted,
    fontSize: 14,
    lineHeight: 20,
  },
  deleteBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteBtnText: {
    color: Colors.textMuted,
    fontSize: 12,
  },
  fabRow: {
    position: 'absolute',
    bottom: TAB_BAR_SPACE,
    right: 20,
    left: 20,
    flexDirection: 'row',
    gap: 10,
  },
  fab: {
    flex: 1,
    backgroundColor: Colors.accent,
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
    shadowColor: Colors.accent,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
    elevation: 8,
  },
  fabText: {
    color: Colors.background,
    fontSize: 15,
    fontWeight: '700',
  },
  fabSecondary: {
    flex: 1,
    backgroundColor: Colors.card,
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  fabSecondaryText: {
    color: Colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  uploadInfoBox: {
    backgroundColor: Colors.card,
    borderRadius: 14,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 8,
  },
  uploadInfoTitle: {
    color: Colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  uploadInfoText: {
    color: Colors.textMuted,
    fontSize: 14,
    lineHeight: 20,
  },
  pickBtn: {
    backgroundColor: Colors.card,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: Colors.border,
    borderStyle: 'dashed',
    alignItems: 'center',
    paddingVertical: 40,
    gap: 10,
  },
  pickBtnIcon: { fontSize: 40 },
  pickBtnText: {
    color: Colors.text,
    fontSize: 16,
    fontWeight: '600',
  },
  pickBtnSub: {
    color: Colors.textMuted,
    fontSize: 13,
  },
  transcribingBox: {
    alignItems: 'center',
    paddingVertical: 48,
    gap: 14,
  },
  transcribingTitle: {
    color: Colors.text,
    fontSize: 18,
    fontWeight: '600',
  },
  transcribingFile: {
    color: Colors.textMuted,
    fontSize: 13,
  },
  transcribingNote: {
    color: Colors.textMuted,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
  errorBox: {
    alignItems: 'center',
    padding: 24,
    gap: 12,
  },
  errorText: {
    color: Colors.error,
    fontSize: 16,
    fontWeight: '600',
  },
  errorSub: {
    color: Colors.textMuted,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  retryBtn: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  retryBtnText: { color: Colors.text, fontSize: 14, fontWeight: '600' },
  doneContainer: { gap: 8 },
  successBadge: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.success + '22',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: Colors.success + '55',
    marginBottom: 8,
  },
  successBadgeText: { color: Colors.success, fontSize: 13, fontWeight: '600' },
  pickAnotherBtn: {
    alignItems: 'center',
    paddingVertical: 14,
    marginTop: 8,
    marginBottom: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  pickAnotherText: { color: Colors.textMuted, fontSize: 14 },
  modal: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  modalCancel: {
    color: Colors.textMuted,
    fontSize: 16,
  },
  modalTitle: {
    color: Colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  modalSave: {
    color: Colors.accent,
    fontSize: 16,
    fontWeight: '700',
  },
  modalBody: {
    flex: 1,
    padding: 20,
  },
  label: {
    color: Colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 8,
    marginTop: 20,
  },
  typeRow: {
    flexDirection: 'row',
  },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    marginRight: 8,
    backgroundColor: Colors.card,
  },
  typeChipActive: {
    borderColor: Colors.accent,
    backgroundColor: Colors.accent + '22',
  },
  typeChipEmoji: { fontSize: 14 },
  typeChipLabel: {
    color: Colors.textMuted,
    fontSize: 13,
    textTransform: 'capitalize',
  },
  typeChipLabelActive: {
    color: Colors.accent,
    fontWeight: '600',
  },
  input: {
    backgroundColor: Colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    color: Colors.text,
    fontSize: 15,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  textArea: {
    minHeight: 160,
    paddingTop: 14,
  },
  tipBox: {
    backgroundColor: Colors.card,
    borderRadius: 12,
    padding: 16,
    marginTop: 24,
    marginBottom: 40,
    gap: 6,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  tipTitle: {
    color: Colors.text,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 4,
  },
  tipText: {
    color: Colors.textMuted,
    fontSize: 13,
    lineHeight: 20,
  },
});
