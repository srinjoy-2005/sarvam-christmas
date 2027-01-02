import { useRouter } from 'expo-router';
import { Check, ChevronDown, Globe, LogOut, MapPin, Mic, User, Volume2 } from 'lucide-react-native';
import React, { ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AppShell } from '../components/AppShell';
import { LanguagePickerModal } from '../components/LanguagePicker';
import {
  AnimatedCounter,
  AnimatedSwitch,
  EditorialPress,
  StaggeredEntrance,
} from '../components/Motion';
import { useResponsive } from '../lib/responsive';
import { useTheiaStore } from '../lib/store';
import {
  BULBUL_VOICES,
  LANGUAGE_OPTIONS,
  defaultVoiceForLanguage,
  getLanguageOption,
} from '../lib/types';

export default function ProfileScreen() {
  const router = useRouter();
  const { isDesktopWeb } = useResponsive();
  const { isGuest, profile, userEmail, books, notes, updateProfile, signOut } = useTheiaStore();

  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatarUrl ?? '');
  const [location, setLocation] = useState(profile?.location ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [preferredLanguage, setPreferredLanguage] = useState(
    profile?.preferredLanguage ?? 'en-IN'
  );
  const [preferredVoice, setPreferredVoice] = useState(
    profile?.preferredVoice ?? 'ishita_enhi_companion'
  );
  const [autoSpeak, setAutoSpeak] = useState(profile?.autoSpeakReplies ?? true);

  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [langModalVisible, setLangModalVisible] = useState(false);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const identityCardYRef = useRef(0);
  const fieldOffsetsRef = useRef<Record<string, number>>({});
  const focusedFieldRef = useRef<string | null>(null);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const performScrollToField = useCallback((fieldKey: string) => {
    const fieldY = fieldOffsetsRef.current[fieldKey] ?? 0;
    const targetY = Math.max(0, identityCardYRef.current + fieldY - 24);
    scrollRef.current?.scrollTo({ y: targetY, animated: true });
  }, []);

  const scrollToIdentityField = (fieldKey: string) => {
    focusedFieldRef.current = fieldKey;
    if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = setTimeout(() => {
      if (focusedFieldRef.current === fieldKey) {
        performScrollToField(fieldKey);
      }
    }, 300);
  };

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', () => {
      const key = focusedFieldRef.current;
      if (!key) return;
      requestAnimationFrame(() => {
        if (focusedFieldRef.current === key) {
          performScrollToField(key);
        }
      });
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      focusedFieldRef.current = null;
    });
    return () => {
      showSub.remove();
      hideSub.remove();
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    };
  }, [performScrollToField]);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName);
    setAvatarUrl(profile.avatarUrl ?? '');
    setLocation(profile.location);
    setBio(profile.bio);
    setPreferredLanguage(profile.preferredLanguage);
    setPreferredVoice(profile.preferredVoice);
    setAutoSpeak(profile.autoSpeakReplies);
  }, [profile]);

  const booksRead = profile?.booksRead ?? books.filter((b) => b.status === 'finished').length;
  const booksReading =
    profile?.booksReading ?? books.filter((b) => b.status === 'reading').length;
  const notesCount = profile?.notesCount ?? notes.length;

  const initials = (displayName.trim() || userEmail || '?')
    .split(/[\s.@]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSavedToast(false);
    try {
      await updateProfile({
        display_name: displayName.trim() || null,
        avatar_url: avatarUrl.trim() || null,
        location: location.trim() || null,
        bio: bio.trim() || null,
        preferred_language: preferredLanguage,
        preferred_voice: preferredVoice,
        auto_speak_replies: autoSpeak,
      });
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  const identityCard = (
    <View
      className="web-spotlight web-card-hover bg-surface border border-line rounded-2xl p-6 items-center gap-4"
      style={
        isDesktopWeb
          ? ({ position: 'sticky', top: 24, width: 280 } as object)
          : undefined
      }
    >
      <View className="w-20 h-20 rounded-full bg-primary-soft border border-line items-center justify-center overflow-hidden">
        {avatarUrl.trim() ? (
          <Image
            source={{ uri: avatarUrl.trim() }}
            style={{ width: 80, height: 80 }}
            resizeMode="cover"
          />
        ) : initials ? (
          <Text className="font-headline text-headline-lg text-primary">
            {initials}
          </Text>
        ) : (
          <User size={28} color="#005552" />
        )}
      </View>

      <View className="items-center gap-1">
        <Text className="font-headline text-headline-sm text-ink text-center">
          {displayName.trim() || 'Reader'}
        </Text>
        <Text className="font-mono text-[11px] text-muted text-center">
          {isGuest ? 'Guest Session' : userEmail ?? profile?.email ?? ''}
        </Text>
        {location.trim() ? (
          <View className="flex-row items-center gap-1 mt-0.5">
            <MapPin size={12} color="#67635C" />
            <Text className="font-body text-body-sm text-ink-2">
              {location.trim()}
            </Text>
          </View>
        ) : null}
      </View>

      <View className="flex-row w-full border-t border-b border-line py-3 justify-around">
        <View className="items-center">
          <AnimatedCounter
            value={booksRead}
            className="font-headline text-headline-md text-ink"
          />
          <Text className="font-mono-bold text-[10px] text-muted">READ</Text>
        </View>
        <View className="items-center">
          <AnimatedCounter
            value={booksReading}
            className="font-headline text-headline-md text-ink"
          />
          <Text className="font-mono-bold text-[10px] text-muted">READING</Text>
        </View>
        <View className="items-center">
          <AnimatedCounter
            value={notesCount}
            className="font-headline text-headline-md text-ink"
          />
          <Text className="font-mono-bold text-[10px] text-muted">THOUGHTS</Text>
        </View>
      </View>

      <View className="w-full bg-background border border-line rounded-xl p-3">
        <Text className="font-body text-[11.5px] leading-[17px] text-ink-2">
          <Text className="font-label text-ink">Privacy &amp; Data: </Text>
          {isGuest
            ? 'Guest session preferences stay in memory until you sign in or refresh.'
            : 'Your voice notes stay tied to your account and are never used to train models.'}
        </Text>
      </View>

      <Pressable
        onPress={async () => {
          await signOut();
          router.replace('/');
        }}
        className={`w-full flex-row items-center justify-center gap-2 py-2.5 rounded-xl border ${
          isGuest ? 'bg-primary border-primary' : 'bg-background border-line'
        }`}
      >
        <LogOut size={14} color={isGuest ? '#FFFCF6' : '#67635C'} strokeWidth={2} />
        <Text
          className={`font-label text-label-sm ${
            isGuest ? 'text-on-primary' : 'text-ink-2'
          }`}
        >
          {isGuest ? 'Sign In / Create Account' : 'Sign out'}
        </Text>
      </Pressable>
    </View>
  );

  const settingsCards = (
    <View className="flex-1 min-w-0 gap-5">
      {/* Identity Fields Card */}
      <StaggeredEntrance delay={40} offsetY={10}>
        <View
          className="bg-surface border border-line rounded-2xl p-6 gap-4"
          onLayout={(e) => {
            identityCardYRef.current = e.nativeEvent.layout.y;
          }}
        >
          <View className="flex-row items-center justify-between">
            <Text className="font-headline text-title-lg text-ink">About You</Text>
            {savedToast && (
              <View className="flex-row items-center gap-1 px-3 py-1 rounded-full bg-success-soft">
                <Check size={12} color="#1B5E37" strokeWidth={2.3} />
                <Text className="font-label text-[11px] text-on-success-soft">Saved</Text>
              </View>
            )}
          </View>

          <View className={isDesktopWeb ? 'flex-row gap-3.5' : 'gap-4'}>
            <View
              className={isDesktopWeb ? 'flex-1 gap-1.5' : 'gap-1.5'}
              onLayout={(e) => {
                fieldOffsetsRef.current.displayName = e.nativeEvent.layout.y;
              }}
            >
              <Text className="font-mono-bold text-[10px] tracking-[0.8px] text-muted">
                NAME
              </Text>
              <TextInput
                value={displayName}
                onChangeText={setDisplayName}
                onFocus={() => scrollToIdentityField('displayName')}
                onBlur={() => {
                  if (focusedFieldRef.current === 'displayName') {
                    focusedFieldRef.current = null;
                  }
                }}
                placeholder="Your name"
                placeholderTextColor="#757069"
                className="font-body text-body-md text-ink bg-background border border-line rounded-xl px-3.5 py-2.5"
              />
            </View>

            <View
              className={isDesktopWeb ? 'flex-1 gap-1.5' : 'gap-1.5'}
              onLayout={(e) => {
                fieldOffsetsRef.current.location = e.nativeEvent.layout.y;
              }}
            >
              <Text className="font-mono-bold text-[10px] tracking-[0.8px] text-muted">
                LOCATION
              </Text>
              <TextInput
                value={location}
                onChangeText={setLocation}
                onFocus={() => scrollToIdentityField('location')}
                onBlur={() => {
                  if (focusedFieldRef.current === 'location') {
                    focusedFieldRef.current = null;
                  }
                }}
                placeholder="City, Country"
                placeholderTextColor="#757069"
                className="font-body text-body-md text-ink bg-background border border-line rounded-xl px-3.5 py-2.5"
              />
            </View>
          </View>

          <View
            className="gap-1.5"
            onLayout={(e) => {
              fieldOffsetsRef.current.avatarUrl = e.nativeEvent.layout.y;
            }}
          >
            <Text className="font-mono-bold text-[10px] tracking-[0.8px] text-muted">
              PHOTO URL (OPTIONAL)
            </Text>
            <TextInput
              value={avatarUrl}
              onChangeText={setAvatarUrl}
              onFocus={() => scrollToIdentityField('avatarUrl')}
              onBlur={() => {
                if (focusedFieldRef.current === 'avatarUrl') {
                  focusedFieldRef.current = null;
                }
              }}
              placeholder="https://..."
              placeholderTextColor="#757069"
              autoCapitalize="none"
              className="font-body text-body-sm text-ink bg-background border border-line rounded-xl px-3.5 py-2.5"
            />
          </View>

          <View
            className="gap-1.5"
            onLayout={(e) => {
              fieldOffsetsRef.current.bio = e.nativeEvent.layout.y;
            }}
          >
            <Text className="font-mono-bold text-[10px] tracking-[0.8px] text-muted">
              BIO
            </Text>
            <TextInput
              value={bio}
              onChangeText={setBio}
              onFocus={() => scrollToIdentityField('bio')}
              onBlur={() => {
                if (focusedFieldRef.current === 'bio') {
                  focusedFieldRef.current = null;
                }
              }}
              placeholder="What genres or authors keep you up reading?"
              placeholderTextColor="#757069"
              multiline
              style={{ minHeight: 74, textAlignVertical: 'top' }}
              className="font-body text-body-md text-ink bg-background border border-line rounded-xl px-3.5 py-2.5"
            />
          </View>
        </View>
      </StaggeredEntrance>

      {/* Language & Voice Card (All 24 Languages + All 16 Bulbul Voices) */}
      <StaggeredEntrance delay={90} offsetY={10}>
        <View className="bg-surface border border-line rounded-2xl p-6 gap-4">
          <View className="flex-row items-center gap-2">
            <Mic size={16} color="#B84E1E" strokeWidth={2} />
            <Text className="font-headline text-title-lg text-ink">
              Language &amp; Voice
            </Text>
          </View>

          <View className="gap-2">
            <View className="flex-row items-center justify-between">
              <Text className="font-mono-bold text-[10px] tracking-[0.8px] text-muted">
                SPEECH &amp; RESPONSE LANGUAGE (SAARAS:V4)
              </Text>
              <View className="px-2 py-0.5 rounded-full bg-primary-soft">
                <Text className="font-mono-bold text-[9px] text-on-primary-soft">
                  {LANGUAGE_OPTIONS.length} MODES
                </Text>
              </View>
            </View>
            <Pressable
              onPress={() => setLangModalVisible(true)}
              accessibilityLabel="Choose speech and response language"
              className="flex-row items-center justify-between gap-2 bg-background border border-line rounded-xl px-3.5 py-3 active:bg-surface-2"
            >
              <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
                <Globe size={16} color="#005552" />
                <View className="flex-1 min-w-0">
                  <Text
                    className="font-label text-label-md text-ink"
                    numberOfLines={1}
                  >
                    {getLanguageOption(preferredLanguage).label}
                  </Text>
                  <Text
                    className="font-mono text-[10px] text-muted"
                    numberOfLines={1}
                  >
                    {getLanguageOption(preferredLanguage).native} · {preferredLanguage}
                  </Text>
                </View>
              </View>
              <ChevronDown size={16} color="#67635C" className="shrink-0" />
            </Pressable>
          </View>

          <View className="gap-2">
            <View className="flex-row items-center justify-between">
              <Text className="font-mono-bold text-[10px] tracking-[0.8px] text-muted">
                ASSISTANT &amp; RECAP VOICE (BULBUL:V4-FLASH)
              </Text>
              <View className="px-2 py-0.5 rounded-full bg-primary-soft">
                <Text className="font-mono-bold text-[9px] text-on-primary-soft">
                  {BULBUL_VOICES.length} VOICES
                </Text>
              </View>
            </View>
            <View className="flex-row flex-wrap gap-2">
              {BULBUL_VOICES.map((voice) => {
                const active = preferredVoice === voice.id;
                return (
                  <Pressable
                    key={voice.id}
                    onPress={() => setPreferredVoice(voice.id)}
                    style={
                      isDesktopWeb
                        ? { width: '31.8%', minWidth: 140 }
                        : { minWidth: '47%', flexGrow: 1 }
                    }
                    className={`px-3 py-2.5 rounded-xl border ${
                      active
                        ? 'bg-terracotta-soft border-terracotta'
                        : 'bg-background border-line'
                    }`}
                  >
                    <Text
                      numberOfLines={1}
                      className={`font-label text-label-sm ${
                        active ? 'text-on-terracotta-soft' : 'text-ink'
                      }`}
                    >
                      {voice.label}
                    </Text>
                    <Text
                      numberOfLines={1}
                      className="font-mono text-[10px] text-muted mt-0.5"
                    >
                      {voice.vibe}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View className="flex-row items-center justify-between gap-3 pt-3.5 border-t border-line">
            <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
              <Volume2 size={18} color="#005552" strokeWidth={1.9} />
              <View className="flex-1 min-w-0">
                <Text className="font-label text-label-md text-ink">
                  Speak replies automatically
                </Text>
                <Text className="font-body text-body-sm text-ink-2">
                  Play short Bulbul audio replies during voice turns
                </Text>
              </View>
            </View>
            <AnimatedSwitch
              value={autoSpeak}
              onValueChange={() => setAutoSpeak((v) => !v)}
              accessibilityLabel="Speak replies automatically"
            />
          </View>
        </View>
      </StaggeredEntrance>

      {error && (
        <View className="bg-terracotta-soft border border-terracotta/30 rounded-xl p-3.5">
          <Text className="font-body text-body-sm text-on-terracotta-soft">
            {error}
          </Text>
        </View>
      )}

      <View className={isDesktopWeb ? 'items-end' : 'w-full'}>
        <EditorialPress
          onPress={handleSave}
          disabled={saving}
          className={`px-6 py-3 rounded-xl items-center ${
            isDesktopWeb ? '' : 'w-full'
          } ${saving ? 'bg-line' : 'bg-primary web-magnetic web-cta-shimmer'}`}
        >
          {saving ? (
            <ActivityIndicator color="#FFFDF9" />
          ) : (
            <Text className="font-label text-label-lg text-on-primary">
              Save Profile &amp; Voice
            </Text>
          )}
        </EditorialPress>
      </View>
    </View>
  );

  return (
    <AppShell activeTab="profile">
      <KeyboardAvoidingView
        className="flex-1"
        behavior={
          Platform.OS === 'ios'
            ? 'padding'
            : Platform.OS === 'android'
            ? 'height'
            : undefined
        }
      >
        <ScrollView
          ref={scrollRef}
          className="flex-1"
          contentContainerStyle={{
            paddingHorizontal: isDesktopWeb ? 24 : 18,
            paddingTop: 24,
            paddingBottom: 64,
            width: '100%',
            maxWidth: 960,
            alignSelf: 'center',
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
        >
          {/* Header */}
          <View className="mb-6 gap-1">
            <Text className="font-mono text-[10px] tracking-[0.9px] uppercase text-muted">
              Settings · Reader Profile
            </Text>
            <Text className="font-headline text-headline-md text-ink">
              Profile &amp; Voice
            </Text>
            <Text className="font-body text-body-sm text-ink-2">
              Customize your reading identity, language, and spoken companion voice.
            </Text>
          </View>

          {/* Compact Centered 2-Column Bento Card View on Desktop Web, 1-Col on Mobile */}
          <View
            className={isDesktopWeb ? 'flex-row items-start gap-5' : 'gap-5'}
          >
            <StaggeredEntrance delay={0} offsetY={10}>
              {identityCard}
            </StaggeredEntrance>
            {settingsCards}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <LanguagePickerModal
        visible={langModalVisible}
        selectedCode={preferredLanguage}
        onSelect={(opt) => {
          setPreferredLanguage(opt.code);
          setPreferredVoice(defaultVoiceForLanguage(opt.code));
        }}
        onClose={() => setLangModalVisible(false)}
      />
    </AppShell>
  );
}
