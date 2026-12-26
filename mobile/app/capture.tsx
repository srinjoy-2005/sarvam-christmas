import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioRecorder,
} from 'expo-audio';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Check,
  ChevronDown,
  Edit3,
  Globe,
  Mic,
  Send,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react-native';
import React, { ComponentRef, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton, HomeButton } from '../components/BackButton';
import { MonoBadge } from '../components/Badges';
import { LanguagePickerModal } from '../components/LanguagePicker';
import { ProfileButton } from '../components/ProfileButton';
import { Waveform } from '../components/Waveform';
import { deleteTempRecording, saveReplyAudioBase64 } from '../lib/audio';
import { useMarginStore } from '../lib/store';
import {
  defaultVoiceForLanguage,
  getLanguageOption,
  IntakeTurnResult,
} from '../lib/types';

const MAX_RECORDING_SEC = 45;
const WARN_RECORDING_SEC = 38;

interface ConversationTurn {
  id: string;
  inputMode: 'voice' | 'text';
  userText: string | null;
  result: IntakeTurnResult;
  replyAudioUri: string | null;
  followupAnswered?: boolean;
  followupSkipped?: boolean;
}

export default function CaptureScreen() {
  const router = useRouter();
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const {
    profile,
    activeBook,
    submitIntakeTurn,
    updateNoteText,
    answerNoteFollowup,
    updateProfile,
  } = useMarginStore();

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const replyPlayer = useAudioPlayer(null);

  const [isRecording, setIsRecording] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [textInput, setTextInput] = useState('');
  const [turns, setTurns] = useState<ConversationTurn[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);
  const [sessionLang, setSessionLang] = useState<string>(
    profile?.preferredLanguage ?? 'en-IN'
  );
  const [langPickerOpen, setLangPickerOpen] = useState(false);

  useEffect(() => {
    if (profile?.preferredLanguage) {
      setSessionLang(profile.preferredLanguage);
    }
  }, [profile?.preferredLanguage]);

  // Inline note edit & follow-up state per turn
  const [editingTurnId, setEditingTurnId] = useState<string | null>(null);
  const [editNoteDraft, setEditNoteDraft] = useState('');
  const [followupDrafts, setFollowupDrafts] = useState<Record<string, string>>({});
  const [savingTurnId, setSavingTurnId] = useState<string | null>(null);

  useEffect(() => {
    if (!isRecording) return;
    const timer = setInterval(() => {
      setElapsedSec((s) => {
        const next = s + 1;
        if (next >= MAX_RECORDING_SEC) {
          void stopAndSubmitAudio();
          return MAX_RECORDING_SEC;
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRecording]);

  const scrollToBottom = () => {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
  };

  const playReplyUri = async (uri: string | null) => {
    if (!uri) return;
    try {
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      });
      replyPlayer.replace({ uri });
      replyPlayer.play();
    } catch {
      // Non-fatal playback error
    }
  };

  const appendTurn = async (
    inputMode: 'voice' | 'text',
    fallbackUserText: string | null,
    res: IntakeTurnResult
  ) => {
    const turnId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    let replyAudioUri: string | null = null;
    if (res.replyAudioBase64) {
      try {
        replyAudioUri = await saveReplyAudioBase64(turnId, res.replyAudioBase64);
      } catch {
        replyAudioUri = null;
      }
    }

    const turn: ConversationTurn = {
      id: turnId,
      inputMode,
      userText: res.transcript ?? fallbackUserText,
      result: res,
      replyAudioUri,
    };
    setTurns((prev) => [...prev, turn]);
    scrollToBottom();

    if (replyAudioUri && (profile?.autoSpeakReplies ?? true)) {
      await playReplyUri(replyAudioUri);
    }
  };

  const startRecording = async () => {
    setLocalError(null);
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setLocalError('Microphone permission denied. You can type below instead.');
        return;
      }
      replyPlayer.pause();
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setElapsedSec(0);
      setIsRecording(true);
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Could not start recording'
      );
    }
  };

  useEffect(() => {
    if (mode !== 'text') {
      void startRecording();
    }
    return () => {
      if (recorder.isRecording) {
        void recorder.stop().catch(() => {});
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const buildTurnContext = () => {
    const history: { role: 'user' | 'assistant'; text: string }[] = [];
    for (const t of turns.slice(-3)) {
      if (t.userText) history.push({ role: 'user', text: t.userText });
      if (t.result.replyText) history.push({ role: 'assistant', text: t.result.replyText });
    }
    let turnsSinceLastFollowup = 99;
    for (let i = turns.length - 1; i >= 0; i--) {
      if (turns[i].result.optionalFollowupQuestion) {
        turnsSinceLastFollowup = turns.length - 1 - i;
        break;
      }
    }
    return { history, turnsSinceLastFollowup };
  };

  const stopAndSubmitAudio = async () => {
    if (!isRecording) return;
    setIsRecording(false);
    setIsSubmitting(true);
    setLocalError(null);
    let uri: string | null = null;
    try {
      await recorder.stop();
      uri = recorder.uri;
      if (!uri) {
        throw new Error('No audio file recorded.');
      }
      const { history, turnsSinceLastFollowup } = buildTurnContext();
      // Send explicit session language code so saaras:v4 locks accurately (e.g. bn-IN)
      const res = await submitIntakeTurn({
        audioUri: uri,
        fileName: Platform.OS === 'web' ? 'recording.webm' : 'recording.m4a',
        mimeType: Platform.OS === 'web' ? 'audio/webm' : 'audio/m4a',
        activeBookId: activeBook?.id,
        languageCode: sessionLang,
        history,
        turnsSinceLastFollowup,
      });
      await appendTurn('voice', null, res);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      deleteTempRecording(uri);
      setIsSubmitting(false);
    }
  };

  const submitText = async () => {
    const trimmed = textInput.trim();
    if (!trimmed || isSubmitting) return;
    setIsSubmitting(true);
    setLocalError(null);
    setTextInput('');
    try {
      const { history, turnsSinceLastFollowup } = buildTurnContext();
      const res = await submitIntakeTurn({
        text: trimmed,
        activeBookId: activeBook?.id,
        languageCode: sessionLang,
        speakReply: false,
        history,
        turnsSinceLastFollowup,
      });
      await appendTurn('text', trimmed, res);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const saveEditedNote = async (turn: ConversationTurn) => {
    const noteId = turn.result.createdNoteId;
    const trimmed = editNoteDraft.trim();
    if (!noteId || !trimmed) return;
    setSavingTurnId(turn.id);
    try {
      await updateNoteText(noteId, trimmed);
      setTurns((prev) =>
        prev.map((t) =>
          t.id === turn.id ? { ...t, userText: trimmed } : t
        )
      );
      setEditingTurnId(null);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not update note');
    } finally {
      setSavingTurnId(null);
    }
  };

  const saveFollowup = async (turn: ConversationTurn) => {
    const noteId = turn.result.createdNoteId;
    const answer = (followupDrafts[turn.id] ?? '').trim();
    if (!noteId || !answer) return;
    setSavingTurnId(turn.id);
    try {
      await answerNoteFollowup(noteId, answer);
      setTurns((prev) =>
        prev.map((t) =>
          t.id === turn.id ? { ...t, followupAnswered: true } : t
        )
      );
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not save answer');
    } finally {
      setSavingTurnId(null);
    }
  };

  const mins = Math.floor(elapsedSec / 60);
  const secs = String(elapsedSec % 60).padStart(2, '0');
  const nearLimit = elapsedSec >= WARN_RECORDING_SEC;
  const activeLangOpt = getLanguageOption(sessionLang);

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View className="flex-1 justify-between px-gutter-lg pt-gutter-sm pb-gutter-md gap-gutter-sm">
          {/* Top Bar */}
          <View className="flex-row items-center justify-between gap-gutter-xs">
            <BackButton size={38} label="Back to Home" />

            <Pressable
              onPress={() => router.push('/select-book')}
              accessibilityLabel="Change book or chapter"
              className="flex-1 flex-row items-center justify-center gap-gutter-xs px-gutter-sm py-1.5 rounded-full bg-surface border border-line mx-1"
            >
              <Text className="font-label text-label-md text-ink" numberOfLines={1}>
                {activeBook
                  ? `${activeBook.shortTitle ?? activeBook.title} · Ch. ${activeBook.currentChapter}`
                  : 'New session'}
              </Text>
              <ChevronDown size={14} color="#67635C" strokeWidth={2} />
            </Pressable>

            <View className="flex-row items-center gap-gutter-xs">
              <HomeButton size={36} />
              <ProfileButton size={36} />
            </View>
          </View>

          {/* Compact Language Lock Strip */}
          <View className="flex-row items-center justify-between">
            <Pressable
              onPress={() => setLangPickerOpen(true)}
              className="flex-row items-center gap-1.5 px-gutter-md py-1 rounded-full bg-primary-soft border border-primary/20 active:opacity-80"
            >
              <Globe size={12} color="#005552" />
              <Text className="font-mono-bold text-[10px] text-on-primary-soft">
                {activeLangOpt.native} · {activeLangOpt.short}
              </Text>
              <ChevronDown size={11} color="#004340" />
            </Pressable>
            <Text className="font-mono text-[10px] text-muted">
              Max 0:45 voice note
            </Text>
          </View>

          {/* Turn-Based Conversational Thread */}
          <ScrollView
            ref={scrollRef}
            className="flex-1"
            contentContainerClassName="gap-gutter-md py-gutter-sm pb-gutter-lg"
            showsVerticalScrollIndicator={false}
          >
            {turns.length === 0 && !isSubmitting && (
              <View className="bg-surface border border-line rounded-lg p-gutter-lg gap-gutter-sm">
                <View className="flex-row items-center gap-gutter-xs">
                  <Sparkles size={16} color="#005552" />
                  <Text className="font-title text-title-md text-ink">
                    {isRecording ? 'Listening…' : 'Ready when you are'}
                  </Text>
                </View>
                <Text className="font-body text-body-md text-ink-2">
                  Talk naturally — start a book, finish a chapter, or drop a quick thought. I’ll confirm what got updated right below each reply.
                </Text>
              </View>
            )}

            {turns.map((turn) => {
              const isEditing = editingTurnId === turn.id;
              const hasFollowup =
                Boolean(turn.result.optionalFollowupQuestion) &&
                !turn.followupSkipped &&
                !turn.followupAnswered;

              return (
                <View key={turn.id} className="gap-gutter-sm">
                  {/* User Utterance Bubble */}
                  {turn.userText ? (
                    <View className="self-end max-w-[88%] bg-primary-soft border border-primary/20 rounded-lg rounded-br-sm px-gutter-md py-gutter-sm gap-1">
                      <Text className="font-mono-bold text-[10px] text-on-primary-soft">
                        {turn.inputMode === 'voice' && turn.result.detectedLang
                          ? `YOU · ${turn.result.detectedLang.toUpperCase()}`
                          : 'YOU'}
                      </Text>
                      <Text className="font-body text-body-md text-ink">
                        {turn.userText}
                      </Text>
                    </View>
                  ) : null}

                  {/* Assistant Reply + Status Update Receipts */}
                  <View className="self-start w-[94%] bg-surface border border-line rounded-lg rounded-bl-sm p-gutter-md gap-gutter-sm">
                    <View className="flex-row items-start justify-between gap-gutter-sm">
                      <Text className="font-headline-regular text-body-lg text-ink flex-1">
                        {turn.result.replyText}
                      </Text>
                      {turn.replyAudioUri && (
                        <Pressable
                          onPress={() => void playReplyUri(turn.replyAudioUri)}
                          accessibilityLabel="Replay spoken reply"
                          className="w-8 h-8 rounded-full bg-terracotta-soft items-center justify-center shrink-0"
                        >
                          <Volume2 size={15} color="#B84E1E" />
                        </Pressable>
                      )}
                    </View>

                    {/* Clean Status Update Receipts (e.g., "CURRENTLY ON CH. 7") */}
                    {(turn.result.updates.length > 0 || turn.result.createdNoteId) && (
                      <View className="flex-row flex-wrap items-center gap-1.5 pt-1">
                        {turn.result.updates.map((u, idx) => (
                          <MonoBadge
                            key={`${turn.id}-upd-${idx}`}
                            label={u.label.toUpperCase()}
                            tone={
                              u.kind === 'thought_saved' ||
                              u.kind === 'book_created' ||
                              u.kind === 'chapter_changed'
                                ? 'success'
                                : u.kind === 'followup_asked'
                                ? 'terracotta'
                                : 'neutral'
                            }
                          />
                        ))}

                        {turn.result.createdNoteId && (
                          <Pressable
                            onPress={() => {
                              if (isEditing) {
                                setEditingTurnId(null);
                              } else {
                                setEditNoteDraft(turn.userText ?? '');
                                setEditingTurnId(turn.id);
                              }
                            }}
                            className="flex-row items-center gap-1 px-2 py-1 rounded-full bg-surface-2 border border-line"
                          >
                            <Edit3 size={11} color="#67635C" />
                            <Text className="font-mono-bold text-[10px] text-ink-2">
                              EDIT
                            </Text>
                          </Pressable>
                        )}
                      </View>
                    )}

                    {/* Inline Thought Editor */}
                    {isEditing && turn.result.createdNoteId && (
                      <View className="gap-gutter-xs pt-1">
                        <TextInput
                          value={editNoteDraft}
                          onChangeText={setEditNoteDraft}
                          multiline
                          className="font-body text-body-sm text-ink bg-background border border-line rounded-DEFAULT p-gutter-sm"
                        />
                        <View className="flex-row justify-end gap-gutter-sm">
                          <Pressable
                            onPress={() => setEditingTurnId(null)}
                            className="px-gutter-md py-1 rounded-DEFAULT bg-surface-2 border border-line"
                          >
                            <Text className="font-label text-[11px] text-ink-2">
                              Cancel
                            </Text>
                          </Pressable>
                          <Pressable
                            onPress={() => void saveEditedNote(turn)}
                            disabled={savingTurnId === turn.id}
                            className="px-gutter-md py-1 rounded-DEFAULT bg-primary"
                          >
                            <Text className="font-label text-[11px] text-on-primary">
                              Save
                            </Text>
                          </Pressable>
                        </View>
                      </View>
                    )}

                    {/* Optional Single Follow-Up Question (Prism Gate) */}
                    {hasFollowup && (
                      <View className="bg-surface-2 border border-line rounded-DEFAULT p-gutter-sm gap-gutter-sm mt-1">
                        <Text className="font-body text-body-sm text-ink">
                          {turn.result.optionalFollowupQuestion}
                        </Text>
                        <TextInput
                          value={followupDrafts[turn.id] ?? ''}
                          onChangeText={(txt) =>
                            setFollowupDrafts((prev) => ({
                              ...prev,
                              [turn.id]: txt,
                            }))
                          }
                          placeholder="Quick reply (optional)…"
                          placeholderTextColor="#757069"
                          className="font-body text-body-sm text-ink bg-surface border border-line rounded-DEFAULT px-gutter-sm py-1.5"
                        />
                        <View className="flex-row gap-gutter-sm">
                          <Pressable
                            onPress={() => void saveFollowup(turn)}
                            disabled={
                              savingTurnId === turn.id ||
                              !(followupDrafts[turn.id] ?? '').trim()
                            }
                            className="px-gutter-md py-1.5 rounded-DEFAULT bg-terracotta"
                          >
                            <Text className="font-label text-[11px] text-on-terracotta">
                              Answer
                            </Text>
                          </Pressable>
                          <Pressable
                            onPress={() =>
                              setTurns((prev) =>
                                prev.map((t) =>
                                  t.id === turn.id
                                    ? { ...t, followupSkipped: true }
                                    : t
                                )
                              )
                            }
                            className="px-gutter-md py-1.5 rounded-DEFAULT bg-surface border border-line"
                          >
                            <Text className="font-label text-[11px] text-ink-2">
                              Skip
                            </Text>
                          </Pressable>
                        </View>
                      </View>
                    )}

                    {turn.followupAnswered && (
                      <View className="flex-row items-center gap-1">
                        <Check size={13} color="#1B5E37" />
                        <Text className="font-body text-body-sm text-on-success-soft">
                          Follow-up saved
                        </Text>
                      </View>
                    )}
                  </View>
                </View>
              );
            })}

            {isSubmitting && (
              <View className="self-start bg-surface border border-line rounded-lg px-gutter-md py-gutter-sm flex-row items-center gap-gutter-sm">
                <ActivityIndicator color="#B84E1E" size="small" />
                <Text className="font-body text-body-sm text-ink-2">
                  Thinking…
                </Text>
              </View>
            )}

            {localError && (
              <Pressable
                onPress={() => setLocalError(null)}
                className="bg-terracotta-soft border border-terracotta/30 rounded-md p-gutter-md"
              >
                <Text className="font-body text-body-sm text-on-terracotta-soft">
                  {localError} (tap to dismiss)
                </Text>
              </Pressable>
            )}
          </ScrollView>

          {/* Bottom Composer: Type + Mic / Stop */}
          <View className="gap-gutter-sm border-t border-line pt-gutter-sm">
            {isRecording ? (
              <View
                className={`bg-surface rounded-full px-gutter-md py-2 flex-row items-center justify-between gap-gutter-sm border ${
                  nearLimit ? 'border-danger' : 'border-terracotta/40'
                }`}
              >
                <View className="flex-row items-center gap-gutter-sm">
                  <Waveform active />
                  <Text
                    className={`font-mono-bold text-mono-sm ${
                      nearLimit ? 'text-danger' : 'text-terracotta'
                    }`}
                  >
                    {mins}:{secs} / 0:45
                  </Text>
                </View>
                <Pressable
                  onPress={() => void stopAndSubmitAudio()}
                  className="flex-row items-center gap-1.5 px-gutter-md py-2 rounded-full bg-terracotta"
                >
                  <Square size={11} color="#FFFFFF" fill="#FFFFFF" />
                  <Text className="font-label text-label-md text-on-terracotta">
                    Send
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View className="flex-row items-center gap-gutter-sm">
                <View className="flex-1 flex-row items-center bg-surface border border-line rounded-full px-gutter-md py-2 gap-gutter-xs">
                  <TextInput
                    value={textInput}
                    onChangeText={setTextInput}
                    onSubmitEditing={() => void submitText()}
                    returnKeyType="send"
                    placeholder="Reply or log a thought…"
                    placeholderTextColor="#757069"
                    className="flex-1 font-body text-body-md text-ink p-0"
                  />
                  {textInput.trim() ? (
                    <Pressable
                      onPress={() => void submitText()}
                      disabled={isSubmitting}
                      className="w-8 h-8 rounded-full bg-primary items-center justify-center"
                    >
                      <Send size={14} color="#FFFCF6" />
                    </Pressable>
                  ) : null}
                </View>

                <Pressable
                  onPress={() => void startRecording()}
                  disabled={isSubmitting}
                  accessibilityLabel="Speak turn"
                  className="w-12 h-12 rounded-full bg-terracotta items-center justify-center active:opacity-90"
                >
                  <Mic size={20} color="#FFFFFF" strokeWidth={2.2} />
                </Pressable>
              </View>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>

      <LanguagePickerModal
        visible={langPickerOpen}
        selectedCode={sessionLang}
        onSelect={(opt) => {
          setSessionLang(opt.code);
          void updateProfile({
            preferred_language: opt.code,
            preferred_voice: defaultVoiceForLanguage(opt.code),
          }).catch(() => {});
        }}
        onClose={() => setLangPickerOpen(false)}
        title="Voice & Reply Language"
        subtitle="Locking your language (e.g. Bengali) prevents wrong-script transcription while keeping English code-mixing."
      />
    </SafeAreaView>
  );
}
