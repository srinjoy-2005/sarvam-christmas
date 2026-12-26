import { useRouter } from 'expo-router';
import { Check, ChevronDown, Globe, LogOut, MapPin, Mic, User, Volume2 } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton, HomeButton } from '../components/BackButton';
import { LanguagePickerModal } from '../components/LanguagePicker';
import { useMarginStore } from '../lib/store';
import {
  BULBUL_VOICES,
  defaultVoiceForLanguage,
  getLanguageOption,
} from '../lib/types';

export default function ProfileScreen() {
  const router = useRouter();
  const { profile, userEmail, books, notes, updateProfile, signOut } = useMarginStore();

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

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <ScrollView
        className="flex-1"
        contentContainerClassName="px-gutter-lg py-gutter-md gap-gutter-lg pb-gutter-xl"
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View className="flex-row items-center justify-between gap-gutter-sm">
          <View className="flex-row items-center gap-gutter-md flex-1">
            <BackButton size={38} label="Back" />
            <Text className="font-headline text-headline-sm text-ink" numberOfLines={1}>
              Profile &amp; Voice
            </Text>
          </View>

          <View className="flex-row items-center gap-gutter-sm">
            {savedToast && (
              <View className="flex-row items-center gap-1 px-gutter-md py-1 rounded-full bg-success-soft">
                <Check size={13} color="#1B5E37" strokeWidth={2.3} />
                <Text className="font-label text-[11px] text-on-success-soft">
                  Saved
                </Text>
              </View>
            )}
            <HomeButton size={36} />
          </View>
        </View>

        {/* Avatar + Live Reading Stats */}
        <View className="bg-surface border border-line rounded-lg p-gutter-lg items-center gap-gutter-md">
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

          <View className="items-center gap-gutter-xs">
            <Text className="font-headline text-headline-sm text-ink">
              {displayName.trim() || 'Reader'}
            </Text>
            <Text className="font-mono text-[11px] text-muted">
              {userEmail ?? profile?.email ?? ''}
            </Text>
            {location.trim() ? (
              <View className="flex-row items-center gap-1">
                <MapPin size={12} color="#67635C" />
                <Text className="font-body text-body-sm text-ink-2">
                  {location.trim()}
                </Text>
              </View>
            ) : null}
          </View>

          <View className="flex-row w-full border-t border-line pt-gutter-md justify-around">
            <View className="items-center">
              <Text className="font-headline text-headline-md text-ink">
                {booksRead}
              </Text>
              <Text className="font-mono-bold text-[10px] text-muted">
                READ
              </Text>
            </View>
            <View className="items-center">
              <Text className="font-headline text-headline-md text-ink">
                {booksReading}
              </Text>
              <Text className="font-mono-bold text-[10px] text-muted">
                READING
              </Text>
            </View>
            <View className="items-center">
              <Text className="font-headline text-headline-md text-ink">
                {notesCount}
              </Text>
              <Text className="font-mono-bold text-[10px] text-muted">
                THOUGHTS
              </Text>
            </View>
          </View>
        </View>

        {/* Identity Fields */}
        <View className="bg-surface border border-line rounded-lg p-gutter-lg gap-gutter-md">
          <Text className="font-title text-title-md text-ink">About You</Text>

          <View className="gap-1">
            <Text className="font-mono-bold text-[11px] text-muted">NAME</Text>
            <TextInput
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="Your name"
              placeholderTextColor="#757069"
              className="font-body text-body-md text-ink bg-background border border-line rounded-DEFAULT px-gutter-md py-gutter-sm"
            />
          </View>

          <View className="gap-1">
            <Text className="font-mono-bold text-[11px] text-muted">
              PHOTO URL (OPTIONAL)
            </Text>
            <TextInput
              value={avatarUrl}
              onChangeText={setAvatarUrl}
              placeholder="https://..."
              placeholderTextColor="#757069"
              autoCapitalize="none"
              className="font-body text-body-sm text-ink bg-background border border-line rounded-DEFAULT px-gutter-md py-gutter-sm"
            />
          </View>

          <View className="gap-1">
            <Text className="font-mono-bold text-[11px] text-muted">
              LOCATION
            </Text>
            <TextInput
              value={location}
              onChangeText={setLocation}
              placeholder="City, Country"
              placeholderTextColor="#757069"
              className="font-body text-body-md text-ink bg-background border border-line rounded-DEFAULT px-gutter-md py-gutter-sm"
            />
          </View>

          <View className="gap-1">
            <Text className="font-mono-bold text-[11px] text-muted">BIO</Text>
            <TextInput
              value={bio}
              onChangeText={setBio}
              placeholder="What genres or authors keep you up reading?"
              placeholderTextColor="#757069"
              multiline
              className="font-body text-body-md text-ink bg-background border border-line rounded-DEFAULT px-gutter-md py-gutter-sm"
            />
          </View>
        </View>

        {/* Language & Voice Preferences */}
        <View className="bg-surface border border-line rounded-lg p-gutter-lg gap-gutter-md">
          <View className="flex-row items-center gap-gutter-xs">
            <Mic size={16} color="#B84E1E" strokeWidth={2} />
            <Text className="font-title text-title-md text-ink">
              Language &amp; Voice
            </Text>
          </View>

          <View className="gap-gutter-sm">
            <Text className="font-mono-bold text-[11px] text-muted">
              SPEECH &amp; RESPONSE LANGUAGE (SAARAS:V4)
            </Text>
            <Pressable
              onPress={() => setLangModalVisible(true)}
              className="flex-row items-center justify-between bg-background border border-line rounded-md px-gutter-md py-3 active:bg-surface-2"
            >
              <View className="flex-row items-center gap-gutter-sm flex-1">
                <Globe size={16} color="#005552" />
                <View className="flex-1">
                  <Text className="font-label text-label-md text-ink">
                    {getLanguageOption(preferredLanguage).label}
                  </Text>
                  <Text className="font-mono text-[10px] text-muted">
                    {getLanguageOption(preferredLanguage).native} · {preferredLanguage}
                  </Text>
                </View>
              </View>
              <ChevronDown size={16} color="#67635C" />
            </Pressable>
          </View>

          <View className="gap-gutter-sm">
            <Text className="font-mono-bold text-[11px] text-muted">
              ASSISTANT &amp; RECAP VOICE (BULBUL:V4-FLASH)
            </Text>
            <View className="flex-row flex-wrap gap-gutter-sm">
              {BULBUL_VOICES.map((voice) => {
                const active = preferredVoice === voice.id;
                return (
                  <Pressable
                    key={voice.id}
                    onPress={() => setPreferredVoice(voice.id)}
                    className={`px-gutter-md py-2 rounded-md border ${
                      active
                        ? 'bg-terracotta-soft border-terracotta'
                        : 'bg-background border-line'
                    }`}
                  >
                    <Text
                      className={`font-label text-label-sm ${
                        active ? 'text-on-terracotta-soft' : 'text-ink'
                      }`}
                    >
                      {voice.label}
                    </Text>
                    <Text className="font-mono text-[10px] text-muted">
                      {voice.vibe}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Pressable
            onPress={() => setAutoSpeak((v) => !v)}
            className="flex-row items-center justify-between pt-gutter-sm border-t border-line"
          >
            <View className="flex-row items-center gap-gutter-sm flex-1">
              <Volume2 size={18} color="#005552" strokeWidth={1.9} />
              <View className="flex-1">
                <Text className="font-label text-label-md text-ink">
                  Speak replies automatically
                </Text>
                <Text className="font-body text-body-sm text-ink-2">
                  Play short Bulbul audio replies during voice turns
                </Text>
              </View>
            </View>
            <View
              className={`w-9 h-5 rounded-full p-0.5 justify-center ${
                autoSpeak ? 'bg-primary items-end' : 'bg-line items-start'
              }`}
            >
              <View className="w-4 h-4 rounded-full bg-surface" />
            </View>
          </Pressable>
        </View>

        {error && (
          <View className="bg-terracotta-soft border border-terracotta/30 rounded-md p-gutter-md">
            <Text className="font-body text-body-sm text-on-terracotta-soft">
              {error}
            </Text>
          </View>
        )}

        <Pressable
          onPress={handleSave}
          disabled={saving}
          className={`py-gutter-md rounded-md items-center ${
            saving ? 'bg-line' : 'bg-primary'
          }`}
        >
          {saving ? (
            <ActivityIndicator color="#FFFCF6" />
          ) : (
            <Text className="font-label text-label-lg text-on-primary">
              Save Profile &amp; Voice
            </Text>
          )}
        </Pressable>

        <Pressable
          onPress={async () => {
            await signOut();
            router.replace('/');
          }}
          className="flex-row items-center justify-center gap-gutter-xs py-gutter-md rounded-md bg-surface border border-line"
        >
          <LogOut size={15} color="#67635C" strokeWidth={2} />
          <Text className="font-label text-label-md text-ink-2">Sign out</Text>
        </Pressable>
      </ScrollView>

      <LanguagePickerModal
        visible={langModalVisible}
        selectedCode={preferredLanguage}
        onSelect={(opt) => {
          setPreferredLanguage(opt.code);
          setPreferredVoice(defaultVoiceForLanguage(opt.code));
        }}
        onClose={() => setLangModalVisible(false)}
      />
    </SafeAreaView>
  );
}
