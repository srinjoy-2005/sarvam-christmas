import { useFocusEffect, useRouter } from 'expo-router';
import {
  BookMarked,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Globe,
  Headphones,
  Home,
  Keyboard,
  List,
  Mic,
  Plus,
  Sparkles,
  User,
  X,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MonoBadge } from '../components/Badges';
import { BookCover } from '../components/BookCover';
import { LanguagePickerModal } from '../components/LanguagePicker';
import { MicToSpecsOverlay } from '../components/MicToSpecsMorph';
import { useMarginStore } from '../lib/store';
import { Book, defaultVoiceForLanguage, getLanguageOption } from '../lib/types';

export default function AgentHomeScreen() {
  const router = useRouter();
  const {
    authReady,
    isAuthenticated,
    isLoading,
    error,
    clearError,
    signIn,
    register,
    refreshBootstrap,
    books,
    activeBook,
    setActiveBookId,
    submitIntakeTurn,
    profile,
    getNotesForBook,
  } = useMarginStore();

  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [selectedLang, setSelectedLang] = useState('en-IN');
  const [langModalVisible, setLangModalVisible] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [isMorphing, setIsMorphing] = useState(false);

  // Create New Book modal (uses intake tool-calling + Open Library metadata)
  const [newBookOpen, setNewBookOpen] = useState(false);
  const [newBookTitle, setNewBookTitle] = useState('');
  const [newBookAuthor, setNewBookAuthor] = useState('');
  const [newBookChapter, setNewBookChapter] = useState('1');
  const [creatingBook, setCreatingBook] = useState(false);
  const [createBookError, setCreateBookError] = useState<string | null>(null);

  // Reset overlay cleanly whenever returning to Home from Capture
  useFocusEffect(
    useCallback(() => {
      setIsMorphing(false);
    }, [])
  );

  const handleMicPress = () => {
    if (isMorphing) return;
    setIsMorphing(true);
  };

  const handleMorphComplete = useCallback(() => {
    router.push('/capture');
  }, [router]);

  const bookNotes = activeBook ? getNotesForBook(activeBook.id) : [];
  const recentNotes = bookNotes.slice(0, 2);

  const pulseScale = useSharedValue(1);
  const bounceY = useSharedValue(0);
  useEffect(() => {
    pulseScale.value = withRepeat(
      withSequence(
        withTiming(1.06, { duration: 900, easing: Easing.inOut(Easing.ease) }),
        withTiming(1, { duration: 900, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );
    bounceY.value = withRepeat(
      withSequence(
        withTiming(-8, { duration: 520, easing: Easing.out(Easing.quad) }),
        withTiming(0, { duration: 520, easing: Easing.in(Easing.bounce) }),
        withTiming(0, { duration: 1400 })
      ),
      -1,
      false
    );
  }, [pulseScale, bounceY]);

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: bounceY.value }, { scale: pulseScale.value }],
  }));

  const handleAuthSubmit = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) return;
    setSigningIn(true);
    clearError();
    try {
      if (authMode === 'register') {
        await register({
          email: trimmedEmail,
          password,
          displayName: displayName.trim() || undefined,
          preferredLanguage: selectedLang,
          preferredVoice: defaultVoiceForLanguage(selectedLang),
        });
      } else {
        await signIn(trimmedEmail, password);
      }
    } catch {
      // Error surfaced via store.error
    } finally {
      setSigningIn(false);
    }
  };

  if (!authReady) {
    return (
      <SafeAreaView className="flex-1 bg-background items-center justify-center">
        <ActivityIndicator color="#005552" size="large" />
      </SafeAreaView>
    );
  }

  if (!isAuthenticated) {
    const chosenLang = getLanguageOption(selectedLang);
    const canSubmit =
      !signingIn &&
      email.trim().length > 0 &&
      password.length >= (authMode === 'register' ? 6 : 1);

    return (
      <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
        <ScrollView
          className="flex-1"
          contentContainerClassName="flex-grow justify-center px-gutter-lg py-gutter-xl gap-gutter-lg"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Editorial Brand Header */}
          <View className="gap-gutter-md">
            <View className="flex-row items-center gap-gutter-sm">
              <View className="w-11 h-11 rounded-full border border-ink bg-surface items-center justify-center">
                <Text className="font-title-italic text-headline-sm text-ink">T</Text>
              </View>
              <View>
                <Text className="font-headline text-headline-md text-ink">Theia</Text>
                <Text className="font-mono text-[10px] tracking-[1px] text-muted uppercase">
                  Reading Companion
                </Text>
              </View>
            </View>

            <Text className="font-headline text-display-lg-mobile text-ink leading-[34px]">
              Remember every chapter in your own voice.
            </Text>
            <Text className="font-body text-body-md text-ink-2">
              Capture thoughts in English, Bengali, Hindi, or any Indian language—no forms, no spoilers, and reviews grounded strictly in your notes.
            </Text>
          </View>

          {/* Segmented Auth Card */}
          <View
            className="bg-surface border border-line rounded-xl p-gutter-lg gap-gutter-md"
            style={{
              shadowColor: '#172726',
              shadowOpacity: 0.05,
              shadowRadius: 12,
              shadowOffset: { width: 0, height: 4 },
              elevation: 2,
            }}
          >
            <View className="flex-row bg-surface-2 rounded-lg p-1 border border-line">
              <Pressable
                onPress={() => {
                  setAuthMode('login');
                  clearError();
                }}
                className={`flex-1 py-2 rounded-md items-center ${
                  authMode === 'login' ? 'bg-surface border border-line' : ''
                }`}
              >
                <Text
                  className={`font-label text-label-md ${
                    authMode === 'login' ? 'text-ink' : 'text-ink-2'
                  }`}
                >
                  Sign In
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setAuthMode('register');
                  clearError();
                }}
                className={`flex-1 py-2 rounded-md items-center ${
                  authMode === 'register' ? 'bg-surface border border-line' : ''
                }`}
              >
                <Text
                  className={`font-label text-label-md ${
                    authMode === 'register' ? 'text-ink' : 'text-ink-2'
                  }`}
                >
                  Create Account
                </Text>
              </Pressable>
            </View>

            {authMode === 'register' && (
              <View className="gap-1">
                <Text className="font-mono-bold text-[10px] tracking-[0.8px] text-muted uppercase">
                  Name
                </Text>
                <TextInput
                  value={displayName}
                  onChangeText={setDisplayName}
                  placeholder="Your name"
                  placeholderTextColor="#757069"
                  autoCapitalize="words"
                  className="font-body text-body-md text-ink bg-background border border-line rounded-md px-gutter-md py-3"
                />
              </View>
            )}

            <View className="gap-1">
              <Text className="font-mono-bold text-[10px] tracking-[0.8px] text-muted uppercase">
                Email
              </Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor="#757069"
                autoCapitalize="none"
                keyboardType="email-address"
                className="font-body text-body-md text-ink bg-background border border-line rounded-md px-gutter-md py-3"
              />
            </View>

            <View className="gap-1">
              <Text className="font-mono-bold text-[10px] tracking-[0.8px] text-muted uppercase">
                Password
              </Text>
              <View className="flex-row items-center bg-background border border-line rounded-md px-gutter-md">
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder={authMode === 'register' ? 'At least 6 characters' : 'Enter password'}
                  placeholderTextColor="#757069"
                  secureTextEntry={!showPassword}
                  onSubmitEditing={() => void handleAuthSubmit()}
                  className="flex-1 font-body text-body-md text-ink py-3"
                />
                <Pressable onPress={() => setShowPassword((v) => !v)} className="pl-2 py-2">
                  {showPassword ? (
                    <EyeOff size={17} color="#67635C" />
                  ) : (
                    <Eye size={17} color="#67635C" />
                  )}
                </Pressable>
              </View>
            </View>

            {authMode === 'register' && (
              <View className="gap-1">
                <Text className="font-mono-bold text-[10px] tracking-[0.8px] text-muted uppercase">
                  AI Conversation &amp; Voice Language
                </Text>
                <Pressable
                  onPress={() => setLangModalVisible(true)}
                  className="flex-row items-center justify-between bg-background border border-line rounded-md px-gutter-md py-3 active:bg-surface-2"
                >
                  <View className="flex-row items-center gap-gutter-sm flex-1">
                    <Globe size={16} color="#005552" />
                    <View className="flex-1">
                      <Text className="font-label text-label-md text-ink">
                        {chosenLang.label}
                      </Text>
                      <Text className="font-mono text-[10px] text-muted">
                        {chosenLang.native} · {chosenLang.code}
                      </Text>
                    </View>
                  </View>
                  <ChevronDown size={16} color="#67635C" />
                </Pressable>
              </View>
            )}

            {error && (
              <View className="bg-terracotta-soft border border-terracotta/30 rounded-md px-gutter-md py-2.5">
                <Text className="font-body text-body-sm text-on-terracotta-soft">
                  {error}
                </Text>
              </View>
            )}

            <Pressable
              onPress={() => void handleAuthSubmit()}
              disabled={!canSubmit}
              className={`py-3.5 rounded-md items-center ${
                canSubmit ? 'bg-primary active:opacity-90' : 'bg-line'
              }`}
            >
              {signingIn ? (
                <ActivityIndicator color="#FFFCF6" />
              ) : (
                <Text className="font-label text-label-lg text-on-primary">
                  {authMode === 'register' ? 'Create Account' : 'Sign In'}
                </Text>
              )}
            </Pressable>
          </View>

          <View className="flex-row items-center justify-center gap-1.5">
            <Sparkles size={13} color="#B84E1E" />
            <Text className="font-body text-body-sm text-muted">
              Supports all 22 Indian languages + English
            </Text>
          </View>
        </ScrollView>

        <LanguagePickerModal
          visible={langModalVisible}
          selectedCode={selectedLang}
          onSelect={(opt) => setSelectedLang(opt.code)}
          onClose={() => setLangModalVisible(false)}
          title="Preferred AI Language"
          subtitle="Choose the language Theia listens for and replies in. You can mix English anytime."
        />
      </SafeAreaView>
    );
  }

  const readingBooks = books.filter((b) => b.status === 'reading');
  const openBookToCapture = (book: Book, mode: 'voice' | 'text' = 'text') => {
    setActiveBookId(book.id);
    router.push({ pathname: '/capture', params: { mode } });
  };

  const handleCreateBook = async () => {
    const title = newBookTitle.trim();
    if (!title || creatingBook) return;
    const ch = Math.max(1, parseInt(newBookChapter, 10) || 1);
    const authorPart = newBookAuthor.trim() ? ` by ${newBookAuthor.trim()}` : '';
    setCreatingBook(true);
    setCreateBookError(null);
    try {
      const res = await submitIntakeTurn({
        text: `Start a new book: "${title}"${authorPart}, starting at chapter ${ch}.`,
        languageCode: 'en-IN',
        speakReply: false,
      });
      setNewBookTitle('');
      setNewBookAuthor('');
      setNewBookChapter('1');
      setNewBookOpen(false);
      if (res.activeBook) {
        setActiveBookId(res.activeBook.id);
      }
      router.push({ pathname: '/capture', params: { mode: 'text' } });
    } catch (err) {
      setCreateBookError(
        err instanceof Error ? err.message : 'Could not add book'
      );
    } finally {
      setCreatingBook(false);
    }
  };

  const activeLang = getLanguageOption(profile?.preferredLanguage);
  const greetingName = profile?.displayName?.trim().split(' ')[0];

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <View className="flex-1 justify-between">
        <ScrollView
          className="flex-1"
          contentContainerClassName="px-gutter-lg pt-gutter-sm pb-gutter-xl gap-gutter-lg"
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isLoading}
              onRefresh={() => void refreshBootstrap()}
              tintColor="#005552"
            />
          }
        >
          {/* Editorial Top Header */}
          <View className="flex-row items-center justify-between pt-1">
            <View className="flex-row items-center gap-gutter-sm">
              <View className="w-9 h-9 rounded-full border border-ink bg-surface items-center justify-center">
                <Text className="font-title-italic text-title-md text-ink">T</Text>
              </View>
              <View>
                <Text className="font-headline text-headline-sm text-ink leading-[20px]">
                  Theia
                </Text>
                <Text className="font-mono text-[10px] text-muted">
                  {activeLang.native} · {activeLang.short}
                </Text>
              </View>
            </View>

            <Pressable
              onPress={() => {
                setCreateBookError(null);
                setNewBookOpen(true);
              }}
              accessibilityLabel="Create new book"
              className="flex-row items-center gap-1 px-gutter-md py-2 rounded-full bg-primary active:opacity-90"
            >
              <Plus size={15} color="#FFFCF6" strokeWidth={2.5} />
              <Text className="font-label text-label-md text-on-primary">
                New Book
              </Text>
            </Pressable>
          </View>

          {/* Editorial Greeting */}
          <View className="gap-1">
            <Text className="font-headline text-display-lg-mobile text-ink leading-[34px]">
              {greetingName
                ? `Welcome back, ${greetingName}.`
                : 'Your reading desk.'}
            </Text>
            <Text className="font-body text-body-md text-ink-2">
              Tap a book to open it and log a thought, or tap the mic to talk naturally.
            </Text>
          </View>

          {error && (
            <Pressable
              onPress={clearError}
              className="bg-terracotta-soft border border-terracotta/30 rounded-md px-gutter-md py-gutter-sm"
            >
              <Text className="font-body text-body-sm text-on-terracotta-soft">
                {error} (tap to dismiss)
              </Text>
            </Pressable>
          )}

          {/* Currently Reading Section (Primary Focus) */}
          <View className="gap-gutter-md">
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-1.5">
                <BookOpen size={16} color="#005552" strokeWidth={2} />
                <Text className="font-mono-bold text-[11px] tracking-[0.8px] text-ink uppercase">
                  Currently Reading ({readingBooks.length})
                </Text>
              </View>
              {books.length > readingBooks.length && (
                <Pressable onPress={() => router.push('/shelf')}>
                  <Text className="font-label text-label-sm text-primary">
                    View all →
                  </Text>
                </Pressable>
              )}
            </View>

            {readingBooks.length > 0 ? (
              <View className="gap-gutter-md">
                {readingBooks.map((book) => {
                  const isActive = activeBook?.id === book.id;
                  return (
                    <Pressable
                      key={book.id}
                      onPress={() => openBookToCapture(book, 'text')}
                      className={`bg-surface rounded-xl p-gutter-md gap-gutter-md border ${
                        isActive ? 'border-primary/50' : 'border-line'
                      } active:bg-surface-2`}
                      style={{
                        shadowColor: '#172726',
                        shadowOpacity: isActive ? 0.08 : 0.04,
                        shadowRadius: 10,
                        shadowOffset: { width: 0, height: 3 },
                        elevation: isActive ? 3 : 1,
                      }}
                    >
                      <View className="flex-row items-center gap-gutter-md">
                        <BookCover book={book} width={60} height={84} />
                        <View className="flex-1 gap-1.5">
                          <View className="flex-row items-center justify-between gap-2">
                            <View className="flex-row items-center gap-1.5">
                              <MonoBadge label={`CH. ${book.currentChapter}`} />
                              {isActive && (
                                <View className="px-2 py-0.5 rounded-full bg-primary-soft">
                                  <Text className="font-mono-bold text-[9px] text-on-primary-soft uppercase">
                                    Active
                                  </Text>
                                </View>
                              )}
                            </View>
                            <ChevronRight size={16} color="#757069" />
                          </View>

                          <Text
                            className="font-headline text-title-md text-ink leading-[22px]"
                            numberOfLines={2}
                          >
                            {book.title}
                          </Text>

                          <Text
                            className="font-body text-body-sm text-ink-2"
                            numberOfLines={1}
                          >
                            {book.author || 'Author pending'}
                          </Text>

                          <Text className="font-mono text-[10px] text-muted">
                            {book.thoughtCount} {book.thoughtCount === 1 ? 'thought' : 'thoughts'} saved
                          </Text>
                        </View>
                      </View>

                      {/* Book Quick Actions */}
                      <View className="flex-row items-center gap-gutter-sm pt-gutter-sm border-t border-line">
                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            openBookToCapture(book, 'text');
                          }}
                          className="flex-1 flex-row items-center justify-center gap-1.5 py-2 rounded-lg bg-primary-soft active:opacity-80"
                        >
                          <Keyboard size={13} color="#004340" strokeWidth={2} />
                          <Text className="font-label text-label-sm text-on-primary-soft">
                            Write Thought
                          </Text>
                        </Pressable>

                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            setActiveBookId(book.id);
                            router.push('/recap-sheet');
                          }}
                          className="flex-row items-center justify-center gap-1.5 px-gutter-md py-2 rounded-lg bg-terracotta-soft active:opacity-80"
                        >
                          <Headphones size={13} color="#B84E1E" strokeWidth={2} />
                          <Text className="font-label text-label-sm text-on-terracotta-soft">
                            Recap
                          </Text>
                        </Pressable>

                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            setActiveBookId(book.id);
                            router.push(`/stage/${book.id}`);
                          }}
                          className="flex-row items-center justify-center gap-1 px-gutter-md py-2 rounded-lg bg-surface-2 border border-line active:opacity-80"
                        >
                          <List size={13} color="#67635C" strokeWidth={2} />
                          <Text className="font-label text-label-sm text-ink">
                            {book.thoughtCount}
                          </Text>
                        </Pressable>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <View className="bg-surface border border-line rounded-xl p-gutter-lg items-center gap-gutter-md">
                <View className="w-12 h-12 rounded-full bg-surface-2 border border-line items-center justify-center">
                  <BookOpen size={22} color="#005552" />
                </View>
                <View className="items-center gap-1">
                  <Text className="font-headline text-headline-sm text-ink text-center">
                    No books on your desk yet
                  </Text>
                  <Text className="font-body text-body-sm text-ink-2 text-center">
                    Add a book manually or tap the mic and say what you&apos;re reading.
                  </Text>
                </View>
                <View className="flex-row gap-gutter-sm">
                  <Pressable
                    onPress={() => setNewBookOpen(true)}
                    className="px-gutter-md py-2.5 rounded-full bg-primary"
                  >
                    <Text className="font-label text-label-md text-on-primary">
                      + Add Book
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={handleMicPress}
                    className="px-gutter-md py-2.5 rounded-full bg-terracotta-soft border border-terracotta/30"
                  >
                    <Text className="font-label text-label-md text-on-terracotta-soft">
                      Talk to Theia
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}
          </View>

          {/* Compact Recent Thoughts */}
          {recentNotes.length > 0 && activeBook && (
            <View className="gap-gutter-sm">
              <View className="flex-row items-center justify-between">
                <Text className="font-mono-bold text-[11px] tracking-[0.8px] text-muted uppercase">
                  Recent · {activeBook.shortTitle ?? activeBook.title}
                </Text>
                <Pressable onPress={() => router.push(`/stage/${activeBook.id}`)}>
                  <Text className="font-label text-label-sm text-primary">
                    Stage Review →
                  </Text>
                </Pressable>
              </View>

              {recentNotes.map((note, idx) => (
                <Pressable
                  key={note.id}
                  onPress={() => router.push(`/stage/${activeBook.id}`)}
                  className="bg-surface border border-line rounded-lg p-gutter-md gap-1.5 active:bg-surface-2"
                >
                  <View className="flex-row items-center justify-between">
                    <View className="flex-row items-center gap-gutter-sm">
                      <Text className="font-title-italic text-label-lg text-primary">
                        {`0${idx + 1}`}
                      </Text>
                      <MonoBadge label={`CH. ${note.chapter}`} />
                      {note.tags[0] && (
                        <MonoBadge label={note.tags[0]} tone="surface" />
                      )}
                    </View>
                    <Text className="font-mono text-[10px] text-muted">
                      {note.timestampLabel}
                    </Text>
                  </View>
                  <Text className="font-body text-body-sm text-ink" numberOfLines={3}>
                    {note.cleanedNote}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </ScrollView>

        {/* Dedicated Bottom Navigation Footer (with Voice + Profile tab) */}
        <View
          className="bg-surface border-t border-line px-gutter-md pt-2 pb-gutter-sm flex-row items-end justify-between"
          style={{
            shadowColor: '#172726',
            shadowOpacity: 0.05,
            shadowRadius: 10,
            shadowOffset: { width: 0, height: -2 },
            elevation: 6,
          }}
        >
          <Pressable
            onPress={() => {}}
            className="flex-1 items-center gap-1 py-1"
          >
            <Home size={20} color="#005552" strokeWidth={2.2} />
            <Text className="font-label text-[10px] text-primary">Home</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/shelf')}
            className="flex-1 items-center gap-1 py-1"
          >
            <BookMarked size={20} color="#67635C" strokeWidth={1.8} />
            <Text className="font-label text-[10px] text-ink-2">Shelf</Text>
          </Pressable>

          <View className="items-center -mt-7 px-2">
            <Animated.View style={pulseStyle}>
              <Pressable
                onPress={handleMicPress}
                disabled={isMorphing}
                accessibilityLabel="Start voice turn"
                className="w-16 h-16 rounded-full bg-terracotta border-4 border-background items-center justify-center active:opacity-90"
                style={{
                  shadowColor: '#172726',
                  shadowOpacity: 0.18,
                  shadowRadius: 10,
                  shadowOffset: { width: 0, height: 4 },
                  elevation: 5,
                }}
              >
                <Mic size={25} color="#FFFFFF" strokeWidth={2.2} />
              </Pressable>
            </Animated.View>
          </View>

          <Pressable
            onPress={() =>
              router.push({ pathname: '/capture', params: { mode: 'text' } })
            }
            className="flex-1 items-center gap-1 py-1"
          >
            <Keyboard size={20} color="#67635C" strokeWidth={1.8} />
            <Text className="font-label text-[10px] text-ink-2">Write</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/profile')}
            className="flex-1 items-center gap-1 py-1"
          >
            <User size={20} color="#67635C" strokeWidth={1.8} />
            <Text className="font-label text-[10px] text-ink-2">Profile</Text>
          </Pressable>
        </View>
      </View>

      {/* Create New Book Modal (runs via tool-calling + Open Library) */}
      <Modal
        visible={newBookOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setNewBookOpen(false)}
      >
        <View
          className="flex-1 justify-end bg-ink/40"
          style={Platform.OS === 'web' ? { alignItems: 'center' } : undefined}
        >
          <Pressable className="flex-1 w-full" onPress={() => setNewBookOpen(false)} />
          <View
            className="bg-background border-t border-line rounded-t-2xl px-gutter-lg pt-gutter-lg pb-gutter-xl gap-gutter-md"
            style={{ width: '100%', maxWidth: Platform.OS === 'web' ? 440 : undefined }}
          >
            <View className="flex-row items-center justify-between">
              <Text className="font-headline text-headline-sm text-ink">
                Add a New Book
              </Text>
              <Pressable
                onPress={() => setNewBookOpen(false)}
                className="w-8 h-8 rounded-full bg-surface border border-line items-center justify-center"
              >
                <X size={16} color="#172726" />
              </Pressable>
            </View>

            <View className="gap-1">
              <Text className="font-mono-bold text-[10px] tracking-[0.8px] text-muted uppercase">
                Book Title
              </Text>
              <TextInput
                value={newBookTitle}
                onChangeText={setNewBookTitle}
                placeholder="e.g. Pather Panchali, Piranesi, Dune"
                placeholderTextColor="#757069"
                className="font-body text-body-md text-ink bg-surface border border-line rounded-md px-gutter-md py-3"
              />
            </View>

            <View className="flex-row gap-gutter-sm">
              <View className="flex-1 gap-1">
                <Text className="font-mono-bold text-[10px] tracking-[0.8px] text-muted uppercase">
                  Author (optional)
                </Text>
                <TextInput
                  value={newBookAuthor}
                  onChangeText={setNewBookAuthor}
                  placeholder="Auto-fetched if blank"
                  placeholderTextColor="#757069"
                  className="font-body text-body-md text-ink bg-surface border border-line rounded-md px-gutter-md py-3"
                />
              </View>
              <View className="w-24 gap-1">
                <Text className="font-mono-bold text-[10px] tracking-[0.8px] text-muted uppercase">
                  Chapter
                </Text>
                <TextInput
                  value={newBookChapter}
                  onChangeText={setNewBookChapter}
                  keyboardType="number-pad"
                  placeholder="1"
                  placeholderTextColor="#757069"
                  className="font-body text-body-md text-ink bg-surface border border-line rounded-md px-gutter-md py-3 text-center"
                />
              </View>
            </View>

            {createBookError && (
              <Text className="font-body text-body-sm text-danger">
                {createBookError}
              </Text>
            )}

            <Pressable
              onPress={() => void handleCreateBook()}
              disabled={creatingBook || !newBookTitle.trim()}
              className={`py-3.5 rounded-md items-center ${
                creatingBook || !newBookTitle.trim() ? 'bg-line' : 'bg-primary'
              }`}
            >
              {creatingBook ? (
                <ActivityIndicator color="#FFFCF6" />
              ) : (
                <Text className="font-label text-label-lg text-on-primary">
                  Add Book &amp; Open →
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </Modal>

      <MicToSpecsOverlay
        visible={isMorphing}
        onComplete={handleMorphComplete}
      />
    </SafeAreaView>
  );
}
