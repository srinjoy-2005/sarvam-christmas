import { Check, Search, X } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LANGUAGE_OPTIONS, LanguageOption } from '../lib/types';

interface LanguagePickerModalProps {
  visible: boolean;
  selectedCode: string;
  onSelect: (option: LanguageOption) => void;
  onClose: () => void;
  title?: string;
  subtitle?: string;
}

export function LanguagePickerModal({
  visible,
  selectedCode,
  onSelect,
  onClose,
  title = 'Choose your language',
  subtitle = 'Theia transcribes code-mixed speech and responds in your chosen language.',
}: LanguagePickerModalProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return LANGUAGE_OPTIONS;
    return LANGUAGE_OPTIONS.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        o.native.toLowerCase().includes(q) ||
        o.code.toLowerCase().includes(q) ||
        o.short.toLowerCase().includes(q)
    );
  }, [query]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View
        className="flex-1 justify-end bg-ink/40"
        style={
          Platform.OS === 'web'
            ? { alignItems: 'center' }
            : undefined
        }
      >
        <Pressable className="flex-1 w-full" onPress={onClose} />
        <View
          className="bg-background border-t border-line rounded-t-2xl px-gutter-lg pt-gutter-lg pb-gutter-xl gap-gutter-md"
          style={{
            width: '100%',
            maxWidth: Platform.OS === 'web' ? 440 : undefined,
            maxHeight: '78%',
          }}
        >
          <View className="flex-row items-start justify-between gap-gutter-md">
            <View className="flex-1 gap-1">
              <Text className="font-headline text-headline-sm text-ink">
                {title}
              </Text>
              <Text className="font-body text-body-sm text-ink-2">
                {subtitle}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              accessibilityLabel="Close language picker"
              className="w-8 h-8 rounded-full bg-surface border border-line items-center justify-center"
            >
              <X size={16} color="#172726" />
            </Pressable>
          </View>

          <View className="flex-row items-center gap-gutter-sm bg-surface border border-line rounded-md px-gutter-md py-2.5">
            <Search size={15} color="#757069" />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search Bengali, Hindi, Tamil, English..."
              placeholderTextColor="#757069"
              autoCorrect={false}
              className="flex-1 font-body text-body-md text-ink p-0"
            />
            {query.length > 0 && (
              <Pressable onPress={() => setQuery('')}>
                <X size={14} color="#757069" />
              </Pressable>
            )}
          </View>

          <ScrollView showsVerticalScrollIndicator={false} className="max-h-96">
            <View className="gap-gutter-xs pb-gutter-md">
              {filtered.map((opt) => {
                const selected = opt.code === selectedCode;
                return (
                  <Pressable
                    key={opt.code}
                    onPress={() => {
                      onSelect(opt);
                      setQuery('');
                      onClose();
                    }}
                    className={`flex-row items-center justify-between px-gutter-md py-3 rounded-md border ${
                      selected
                        ? 'bg-primary-soft border-primary/40'
                        : 'bg-surface border-line active:bg-surface-2'
                    }`}
                  >
                    <View className="flex-row items-center gap-gutter-md flex-1">
                      <View
                        className={`min-w-[44px] px-2 py-1 rounded bg-surface-2 border border-line items-center ${
                          selected ? 'bg-primary border-primary' : ''
                        }`}
                      >
                        <Text
                          className={`font-mono-bold text-[11px] ${
                            selected ? 'text-on-primary' : 'text-ink'
                          }`}
                        >
                          {opt.native}
                        </Text>
                      </View>
                      <View className="flex-1">
                        <Text
                          className={`font-label text-label-md ${
                            selected ? 'text-on-primary-soft' : 'text-ink'
                          }`}
                        >
                          {opt.label}
                        </Text>
                        <Text className="font-mono text-[10px] text-muted">
                          {opt.code}
                          {opt.ttsSupported ? ' · Voice reply + STT' : ' · STT + text reply'}
                        </Text>
                      </View>
                    </View>
                    {selected && (
                      <Check size={17} color="#005552" strokeWidth={2.5} />
                    )}
                  </Pressable>
                );
              })}
              {filtered.length === 0 && (
                <Text className="font-body text-body-sm text-muted text-center py-gutter-lg">
                  No matching language found.
                </Text>
              )}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
