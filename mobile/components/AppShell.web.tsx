import { useRouter } from 'expo-router';
import { Plus } from 'lucide-react-native';
import React from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { useTheiaStore } from '../lib/store';
import { useLogoAnimation } from './LogoAnimationModal';

export interface AppShellProps {
  activeTab: 'home' | 'shelf' | 'tracker' | 'profile';
  onMicPress?: () => void;
  onNewBookPress?: () => void;
  children: React.ReactNode;
}

/**
 * Unified Hearth Editorial Web Shell — shares the exact same top masthead,
 * warm archival cream (#FAF4EB) canvas, and 5-tab pill bar as the Study Room
 * (`shelf.web.tsx`) across desktop, tablet, and mobile web viewports.
 */
export function AppShell({
  activeTab,
  onNewBookPress,
  children,
}: AppShellProps) {
  const router = useRouter();
  const { isGuest } = useTheiaStore();
  const { triggerLogoSplash } = useLogoAnimation();

  const resolvedActive = activeTab === 'home' ? 'shelf' : activeTab;

  const navItems: {
    key: 'shelf' | 'wall' | 'memory' | 'tracker' | 'profile';
    label: string;
    active: boolean;
    onPress: () => void;
  }[] = [
    {
      key: 'shelf',
      label: 'Shelf',
      active: resolvedActive === 'shelf',
      onPress: () => router.replace('/shelf'),
    },
    {
      key: 'wall',
      label: 'Wall',
      active: false,
      onPress: () => router.replace('/shelf?view=wall'),
    },
    {
      key: 'memory',
      label: 'Memory',
      active: false,
      onPress: () => router.replace('/shelf?view=memory'),
    },
    {
      key: 'tracker',
      label: 'Ranks',
      active: resolvedActive === 'tracker',
      onPress: () => router.push('/tracker'),
    },
    {
      key: 'profile',
      label: 'Profile',
      active: resolvedActive === 'profile',
      onPress: () => router.push('/profile'),
    },
  ];

  return (
    <View
      style={{
        flex: 1,
        height: '100dvh' as never,
        maxHeight: '100dvh' as never,
        backgroundColor: '#FAF4EB',
        overflow: 'hidden',
      }}
    >
      {/* Unified Hearth Editorial Top Masthead */}
      <View className="study-shell-masthead">
        <Pressable
          onPress={() => triggerLogoSplash(resolvedActive !== 'shelf')}
          accessibilityLabel="Theia"
          className="study-focusable flex-row items-center gap-2.5"
        >
          <Image
            source={require('../assets/logo-mark.png')}
            style={{ width: 32, height: 32, borderRadius: 16 }}
            accessibilityLabel="Theia logo"
          />
          <Text
            className="text-ink"
            style={{
              fontFamily: 'DMSans_500Medium',
              fontSize: 18,
              letterSpacing: -0.3,
            }}
          >
            Theia
          </Text>
        </Pressable>

        <View className="study-masthead-right">
          <View
            className="study-nav-group flex-row items-center border border-line rounded-md overflow-hidden"
            style={{ backgroundColor: 'rgba(255, 253, 249, 0.86)' }}
          >
            {navItems.map((item) => (
              <Pressable
                key={item.key}
                onPress={item.onPress}
                accessibilityRole="tab"
                accessibilityState={{ selected: item.active }}
                className="study-focusable study-nav-pill px-3 py-1.5"
                style={{
                  backgroundColor: item.active ? '#172726' : 'transparent',
                }}
              >
                <Text
                  style={{
                    fontFamily: item.active
                      ? 'DMSans_700Bold'
                      : 'DMSans_500Medium',
                    fontSize: 12,
                    color: item.active ? '#FAF4EB' : '#2F3E3C',
                  }}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>

          {onNewBookPress && !isGuest && (
            <Pressable
              onPress={onNewBookPress}
              accessibilityLabel="Add book"
              className="tour-add-book study-focusable flex-row items-center gap-1.5 rounded-md px-3 py-1.5"
              style={{ backgroundColor: '#005552' }}
            >
              <Plus size={13} color="#FAF4EB" strokeWidth={2.3} />
              <Text className="font-label text-[12px]" style={{ color: '#FAF4EB' }}>
                Add Book
              </Text>
            </Pressable>
          )}
        </View>
      </View>

      {/* Main Warm Archival Paper Scroll Container */}
      <View className="flex-1 min-w-0 web-fade-in" style={{ minHeight: 0 }}>
        {children}
      </View>
    </View>
  );
}
