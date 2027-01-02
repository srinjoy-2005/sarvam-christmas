import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  Award,
  BookOpen,
  Crown,
  Flame,
  Globe,
  Mic,
  RefreshCw,
  Share2,
  Sparkles,
  Trophy,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { AppShell } from '../components/AppShell';
import {
  AnimatedCounter,
  EditorialPress,
  StaggeredEntrance,
} from '../components/Motion';
import { useResponsive } from '../lib/responsive';
import { useTheiaStore } from '../lib/store';

const SCORING_RULES = [
  {
    pts: '+5 / day',
    title: 'Thought streak',
    detail: 'Log at least one thought in a day (IST). +15 bonus every 5-day streak.',
    tone: 'terracotta' as const,
  },
  {
    pts: '+30',
    title: 'Book finished',
    detail: 'Complete a book and unlock tailored next-read picks.',
    tone: 'primary' as const,
  },
  {
    pts: '+10',
    title: 'Review drafted',
    detail: 'Draft a review from your notes.',
    tone: 'secondary' as const,
  },
  {
    pts: '+5',
    title: 'Thought logged',
    detail: 'Per voice or text thought captured on any book.',
    tone: 'primary' as const,
  },
];

const HEATMAP_WEEKS = 20; // 140 days
const HEATMAP_DAYS = HEATMAP_WEEKS * 7;

function heatColor(count: number): string {
  if (count <= 0) return '#EDE6DA';
  if (count === 1) return '#B5DFDA';
  if (count === 2) return '#5FAEA5';
  if (count === 3) return '#1E7F79';
  return '#005552';
}

function toDayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatReadableDate(dayKey: string): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  if (!y || !m || !d) return dayKey;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export default function TrackerLeaderboardScreen() {
  const router = useRouter();
  const { isDesktopWeb } = useResponsive();
  const {
    profile,
    notes,
    tracker,
    leaderboard,
    refreshTracker,
    refreshLeaderboard,
  } = useTheiaStore();

  const [tab, setTab] = useState<'tracker' | 'leaderboard'>('tracker');
  const [refreshing, setRefreshing] = useState(false);
  const [selectedDay, setSelectedDay] = useState<{ date: string; count: number } | null>(null);

  const loadAll = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([refreshTracker(), refreshLeaderboard()]);
    } catch {
      // Keep cached data visible if offline
    } finally {
      setRefreshing(false);
    }
  }, [refreshTracker, refreshLeaderboard]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Build 140-day LeetCode-style heatmap counts from backend `dailyThoughts`,
  // falling back cleanly to local `notes` timestamps if backend hasn't redeployed yet.
  const { weeks, monthLabels, activeDays, localTotalThoughts, computedStreak, computedLongest } =
    useMemo(() => {
      const countMap = new Map<string, number>();
      if (tracker?.dailyThoughts && tracker.dailyThoughts.length > 0) {
        for (const item of tracker.dailyThoughts) {
          countMap.set(item.date, item.count);
        }
      } else {
        for (const n of notes) {
          if (!n.createdAt) continue;
          const dt = new Date(n.createdAt);
          if (Number.isNaN(dt.getTime())) continue;
          const key = toDayKey(dt);
          countMap.set(key, (countMap.get(key) ?? 0) + 1);
        }
      }

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const start = new Date(today);
      start.setDate(today.getDate() - (HEATMAP_DAYS - 1));

      const cells: { date: string; count: number; month: number; dayOfWeek: number }[] = [];
      let total = 0;
      let active = 0;
      let curRun = 0;
      let bestRun = 0;
      for (let i = 0; i < HEATMAP_DAYS; i++) {
        const dt = new Date(start);
        dt.setDate(start.getDate() + i);
        const key = toDayKey(dt);
        const c = countMap.get(key) ?? 0;
        total += c;
        if (c > 0) {
          active += 1;
          curRun += 1;
          if (curRun > bestRun) bestRun = curRun;
        } else {
          curRun = 0;
        }
        cells.push({
          date: key,
          count: c,
          month: dt.getMonth(),
          dayOfWeek: dt.getDay(),
        });
      }

      // Compute trailing current streak ending today or yesterday
      let trailing = 0;
      for (let i = cells.length - 1; i >= 0; i--) {
        if (cells[i].count > 0) trailing += 1;
        else if (i === cells.length - 1) continue;
        else break;
      }

      const cols: (typeof cells)[] = [];
      const labels: string[] = [];
      let lastMonth = -1;
      for (let w = 0; w < HEATMAP_WEEKS; w++) {
        const slice = cells.slice(w * 7, w * 7 + 7);
        cols.push(slice);
        const m = slice[0]?.month ?? -1;
        if (m !== lastMonth) {
          labels.push(MONTH_NAMES[m] ?? '');
          lastMonth = m;
        } else {
          labels.push('');
        }
      }

      return {
        weeks: cols,
        monthLabels: labels,
        activeDays: active,
        localTotalThoughts: total,
        computedStreak: trailing,
        computedLongest: bestRun,
      };
    }, [notes, tracker?.dailyThoughts]);

  const currentStreak = Math.max(
    tracker?.currentStreak ?? profile?.currentStreak ?? 0,
    computedStreak
  );
  const longestStreak = Math.max(
    tracker?.longestStreak ?? profile?.longestStreak ?? 0,
    computedLongest
  );
  const totalPoints = tracker?.totalPoints ?? profile?.totalPoints ?? 0;
  const totalThoughts = tracker?.thoughtsCount ?? localTotalThoughts;
  const sharesToday = tracker?.sharesToday ?? 0;
  const sharesLimit = tracker?.sharesDailyLimit ?? 5;
  const languagesUsed = tracker?.languagesUsed ?? profile?.languagesUsed ?? [];

  const entries = leaderboard?.entries ?? [];
  const topThree = entries.slice(0, 3);
  // Reorder podium visually: [#2, #1, #3] when 3 entries exist
  const podiumOrder =
    topThree.length === 3 ? [topThree[1], topThree[0], topThree[2]] : topThree;

  return (
    <AppShell activeTab="tracker">
      <ScrollView
        className="flex-1"
        contentContainerStyle={{
          paddingHorizontal: isDesktopWeb ? 28 : 18,
          paddingTop: 28,
          paddingBottom: 72,
          width: '100%',
          maxWidth: 960,
          alignSelf: 'center',
          gap: 24,
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadAll()}
            tintColor="#005552"
          />
        }
      >
        {/* Minimal Architectural Header */}
        <View className="flex-row items-end justify-between gap-3">
          <View className="gap-1 flex-1 min-w-0">
            <Text className="font-mono text-[10px] tracking-[1px] text-muted uppercase">
              Thought Streaks &amp; Standings
            </Text>
            <Text className="font-headline text-[30px] leading-[34px] text-ink">
              Tracker &amp; Ranks
            </Text>
          </View>
          <EditorialPress
            onPress={() => void loadAll()}
            className="w-10 h-10 rounded-full bg-surface border border-line items-center justify-center shrink-0"
            style={{
              shadowColor: '#172726',
              shadowOpacity: 0.06,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 3 },
            }}
            accessibilityLabel="Refresh"
          >
            <RefreshCw size={15} color="#172726" />
          </EditorialPress>
        </View>

        {/* Minimal Underline Tab Strip */}
        <View className="flex-row items-center gap-6 border-b border-line pb-3">
          {(
            [
              { key: 'tracker', label: 'My Tracker' },
              { key: 'leaderboard', label: 'Leaderboard' },
            ] as const
          ).map((t) => {
            const active = tab === t.key;
            return (
              <Pressable
                key={t.key}
                onPress={() => setTab(t.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text
                  className={`font-mono text-[11px] uppercase tracking-[0.8px] ${
                    active ? 'text-ink underline' : 'text-muted'
                  }`}
                >
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {tab === 'tracker' ? (
          <StaggeredEntrance key="tracker-tab" offsetY={10} className="gap-5">
            {/* Tactile Score & Thought Streak Summary */}
            <View
              className="bg-inverse rounded-2xl p-6 gap-5"
              style={{
                shadowColor: '#172726',
                shadowOpacity: 0.16,
                shadowRadius: 24,
                shadowOffset: { width: 0, height: 10 },
              }}
            >
              <View className="flex-row items-center justify-between gap-4 flex-wrap">
                <View className="gap-1">
                  <Text className="font-mono text-[10px] tracking-[1px] text-primary-soft uppercase">
                    Total Score
                  </Text>
                  <View className="flex-row items-baseline gap-2">
                    <AnimatedCounter
                      value={totalPoints}
                      className="font-headline text-[44px] leading-[48px] text-on-inverse"
                    />
                    <Text className="font-mono-bold text-[12px] text-secondary uppercase">
                      pts
                    </Text>
                  </View>
                </View>

                <View className="flex-row flex-wrap gap-2.5">
                  <View className="bg-on-inverse/10 border border-on-inverse/15 rounded-xl px-4 py-2.5 items-center min-w-[82px]">
                    <View className="flex-row items-center gap-1">
                      <Flame size={15} color="#DEAD55" />
                      <AnimatedCounter
                        value={currentStreak}
                        className="font-headline text-headline-sm text-on-inverse"
                      />
                    </View>
                    <Text className="font-mono text-[9px] text-primary-soft uppercase">
                      Streak
                    </Text>
                  </View>
                  <View className="bg-on-inverse/10 border border-on-inverse/15 rounded-xl px-4 py-2.5 items-center min-w-[82px]">
                    <Text className="font-headline text-headline-sm text-on-inverse">
                      {longestStreak}d
                    </Text>
                    <Text className="font-mono text-[9px] text-primary-soft uppercase">
                      Max
                    </Text>
                  </View>
                  <View className="bg-on-inverse/10 border border-on-inverse/15 rounded-xl px-4 py-2.5 items-center min-w-[82px]">
                    <Text className="font-headline text-headline-sm text-on-inverse">
                      {sharesToday}/{sharesLimit}
                    </Text>
                    <Text className="font-mono text-[9px] text-primary-soft uppercase">
                      Shares
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            {/* LeetCode-Style Thought Streak Contribution Heatmap */}
            <View
              className="bg-surface border border-line rounded-2xl p-5 gap-4"
              style={{
                shadowColor: '#172726',
                shadowOpacity: 0.08,
                shadowRadius: 20,
                shadowOffset: { width: 0, height: 8 },
              }}
            >
              <View className="flex-row items-center justify-between gap-2 flex-wrap">
                <View className="flex-row items-center gap-2">
                  <Flame size={16} color="#B84E1E" strokeWidth={2.2} />
                  <Text
                    className="text-ink"
                    style={{ fontFamily: 'Fraunces_500Medium', fontSize: 18 }}
                  >
                    Thought Streak
                  </Text>
                </View>
                <Text className="font-mono text-[10px] text-muted uppercase">
                  {activeDays} active days · {totalThoughts} thoughts
                </Text>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6, paddingBottom: 4 }}
              >
                <View className="gap-1">
                  {/* Month Labels */}
                  <View className="flex-row pl-8" style={{ gap: 4 }}>
                    {monthLabels.map((lbl, idx) => (
                      <View key={idx} style={{ width: 15 }}>
                        {lbl ? (
                          <Text
                            numberOfLines={1}
                            className="font-mono text-[9px] text-muted"
                            style={{ width: 32 }}
                          >
                            {lbl}
                          </Text>
                        ) : null}
                      </View>
                    ))}
                  </View>

                  <View className="flex-row items-start" style={{ gap: 6 }}>
                    {/* Day labels */}
                    <View className="justify-between py-[2px]" style={{ height: 7 * 15 + 6 * 4 }}>
                      <Text className="font-mono text-[8px] text-muted">Mon</Text>
                      <Text className="font-mono text-[8px] text-muted">Wed</Text>
                      <Text className="font-mono text-[8px] text-muted">Fri</Text>
                    </View>

                    {/* 20 Weeks x 7 Days Grid */}
                    <View className="flex-row" style={{ gap: 4 }}>
                      {weeks.map((week, wIdx) => (
                        <View key={wIdx} style={{ gap: 4 }}>
                          {week.map((cell) => {
                            const isSelected = selectedDay?.date === cell.date;
                            return (
                              <Pressable
                                key={cell.date}
                                onPress={() =>
                                  setSelectedDay({ date: cell.date, count: cell.count })
                                }
                                accessibilityLabel={`${cell.count} thoughts on ${formatReadableDate(cell.date)}`}
                                style={{
                                  width: 15,
                                  height: 15,
                                  borderRadius: 3.5,
                                  backgroundColor: heatColor(cell.count),
                                  borderWidth: isSelected ? 1.5 : 0.5,
                                  borderColor: isSelected
                                    ? '#172726'
                                    : 'rgba(23, 39, 38, 0.06)',
                                }}
                              />
                            );
                          })}
                        </View>
                      ))}
                    </View>
                  </View>
                </View>
              </ScrollView>

              <View className="flex-row items-center justify-between pt-2 border-t border-line">
                <Text className="font-mono text-[10px] text-ink-2">
                  {selectedDay
                    ? `${selectedDay.count} ${selectedDay.count === 1 ? 'thought' : 'thoughts'} · ${formatReadableDate(selectedDay.date)}`
                    : `${currentStreak} day thought streak`}
                </Text>

                <View className="flex-row items-center gap-1.5">
                  <Text className="font-mono text-[9px] text-muted">Less</Text>
                  {[0, 1, 2, 3, 4].map((lvl) => (
                    <View
                      key={lvl}
                      style={{
                        width: 11,
                        height: 11,
                        borderRadius: 2.5,
                        backgroundColor: heatColor(lvl),
                        borderWidth: 0.5,
                        borderColor: 'rgba(23, 39, 38, 0.06)',
                      }}
                    />
                  ))}
                  <Text className="font-mono text-[9px] text-muted">More</Text>
                </View>
              </View>
            </View>

            {/* Points Breakdown */}
            <View className="flex-row flex-wrap gap-3">
              {[
                { label: 'Streak', val: tracker?.streakPoints ?? 0, icon: Flame, color: '#B84E1E' },
                { label: 'Thoughts', val: tracker?.readingPoints ?? 0, icon: BookOpen, color: '#005552' },
                { label: 'Shares', val: tracker?.sharePoints ?? 0, icon: Share2, color: '#9C698B' },
                { label: 'Languages', val: tracker?.languagePoints ?? 0, icon: Globe, color: '#AB6C00' },
              ].map((stat) => {
                const Icon = stat.icon;
                return (
                  <View
                    key={stat.label}
                    className="bg-surface border border-line rounded-xl p-4 gap-1"
                    style={{
                      flexGrow: 1,
                      minWidth: isDesktopWeb ? '22%' : '45%',
                      shadowColor: '#172726',
                      shadowOpacity: 0.05,
                      shadowRadius: 12,
                      shadowOffset: { width: 0, height: 4 },
                    }}
                  >
                    <View className="flex-row items-center gap-1.5">
                      <Icon size={14} color={stat.color} />
                      <Text className="font-mono text-[10px] text-muted uppercase">
                        {stat.label}
                      </Text>
                    </View>
                    <Text className="font-headline text-headline-md text-ink">
                      <AnimatedCounter
                        value={stat.val}
                        className="font-headline text-headline-md text-ink"
                      />{' '}
                      <Text className="font-mono text-[11px] text-muted">pts</Text>
                    </Text>
                  </View>
                );
              })}
            </View>

            {/* Scoring Rules */}
            <View className="gap-2.5">
              <Text className="font-mono text-[10px] tracking-[0.9px] text-muted uppercase">
                How Points Work · {languagesUsed.length} languages used
              </Text>
              <View className="flex-row flex-wrap gap-3">
                {SCORING_RULES.map((rule) => (
                  <View
                    key={rule.title}
                    className="bg-surface border border-line rounded-xl p-4 gap-1"
                    style={{
                      flexGrow: 1,
                      width: isDesktopWeb ? '23%' : '47%',
                      minWidth: 160,
                    }}
                  >
                    <Text
                      className={`font-mono-bold text-[12px] ${
                        rule.tone === 'terracotta'
                          ? 'text-terracotta'
                          : rule.tone === 'secondary'
                          ? 'text-warning'
                          : 'text-primary'
                      }`}
                    >
                      {rule.pts}
                    </Text>
                    <Text className="font-label text-label-md text-ink">
                      {rule.title}
                    </Text>
                    <Text className="font-body text-[11px] leading-[16px] text-ink-2">
                      {rule.detail}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          </StaggeredEntrance>
        ) : (
          <StaggeredEntrance key="leaderboard-tab" offsetY={10} className="gap-6">
            {/* Architectural Tactile Top-3 Podium */}
            {podiumOrder.length > 0 && (
              <View className="flex-row items-end justify-center gap-3 pt-4">
                {podiumOrder.map((entry) => {
                  const isFirst = entry.rank === 1;
                  const isSecond = entry.rank === 2;
                  const height = isFirst ? 176 : isSecond ? 148 : 132;
                  return (
                    <View
                      key={entry.userId}
                      style={{
                        flex: 1,
                        maxWidth: isFirst ? 220 : 190,
                        minHeight: height,
                        shadowColor: '#172726',
                        shadowOpacity: isFirst ? 0.22 : 0.09,
                        shadowRadius: isFirst ? 28 : 16,
                        shadowOffset: { width: 0, height: isFirst ? 12 : 6 },
                      }}
                      className={`rounded-2xl p-4 items-center justify-between border ${
                        isFirst
                          ? 'bg-inverse border-inverse'
                          : entry.isCurrentUser
                          ? 'bg-primary-soft border-primary/30'
                          : 'bg-surface border-line'
                      }`}
                    >
                      <View className="items-center gap-1.5">
                        <View
                          className="w-10 h-10 rounded-full items-center justify-center"
                          style={{
                            backgroundColor: isFirst
                              ? 'rgba(222,173,85,0.2)'
                              : isSecond
                              ? 'rgba(103,99,92,0.12)'
                              : 'rgba(184,78,30,0.12)',
                          }}
                        >
                          {isFirst ? (
                            <Crown size={20} color="#DEAD55" strokeWidth={2} />
                          ) : (
                            <Award
                              size={18}
                              color={isSecond ? '#67635C' : '#B84E1E'}
                              strokeWidth={2}
                            />
                          )}
                        </View>
                        <Text
                          className={`font-mono-bold text-[10px] uppercase ${
                            isFirst ? 'text-secondary' : 'text-muted'
                          }`}
                        >
                          #{entry.rank}
                        </Text>
                        <Text
                          numberOfLines={1}
                          className={`font-headline text-title-md text-center ${
                            isFirst ? 'text-on-inverse' : 'text-ink'
                          }`}
                        >
                          {entry.displayName}
                        </Text>
                      </View>

                      <View className="items-center gap-0.5 pt-2">
                        <Text
                          className={`font-mono-bold text-[14px] ${
                            isFirst ? 'text-primary-soft' : 'text-primary'
                          }`}
                        >
                          {entry.totalPoints} pts
                        </Text>
                        <View className="flex-row items-center gap-1">
                          <Flame size={10} color={isFirst ? '#DEAD55' : '#B84E1E'} />
                          <Text
                            className={`font-mono text-[9px] ${
                              isFirst ? 'text-primary-soft/80' : 'text-muted'
                            }`}
                          >
                            {entry.currentStreak}d
                          </Text>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

            {/* Tactile Rankings Ledger */}
            <View
              className="bg-surface border border-line rounded-2xl overflow-hidden"
              style={{
                shadowColor: '#172726',
                shadowOpacity: 0.08,
                shadowRadius: 22,
                shadowOffset: { width: 0, height: 8 },
              }}
            >
              <View className="px-5 py-3.5 bg-surface-2 border-b border-line flex-row items-center justify-between">
                <View className="flex-row items-center gap-2">
                  <Trophy size={13} color="#005552" />
                  <Text className="font-mono-bold text-[10px] tracking-[0.9px] text-muted uppercase">
                    Standings ({entries.length})
                  </Text>
                </View>
                {leaderboard?.currentUserRank && (
                  <Text className="font-mono-bold text-[10px] text-primary uppercase">
                    You · #{leaderboard.currentUserRank}
                  </Text>
                )}
              </View>

              {entries.length === 0 ? (
                <View className="p-10 items-center gap-2">
                  <Mic size={20} color="#67635C" />
                  <Text className="font-body text-body-sm text-ink-2 text-center">
                    No ranked readers yet.
                  </Text>
                </View>
              ) : (
                entries.map((entry, idx) => (
                  <View
                    key={entry.userId}
                    className={`px-5 py-3.5 flex-row items-center gap-3.5 ${
                      idx < entries.length - 1 ? 'border-b border-line' : ''
                    } ${entry.isCurrentUser ? 'bg-primary-soft/45' : ''}`}
                  >
                    <Text className="font-mono-bold text-[12px] text-muted w-7 shrink-0">
                      #{entry.rank}
                    </Text>
                    <View className="flex-1 min-w-0 gap-0.5">
                      <View className="flex-row items-center gap-2">
                        <Text
                          className="font-label text-label-md text-ink"
                          style={{ flexShrink: 1 }}
                          numberOfLines={1}
                        >
                          {entry.displayName}
                        </Text>
                        {entry.isCurrentUser && (
                          <View className="px-1.5 py-0.5 rounded-full bg-primary shrink-0">
                            <Text className="font-mono-bold text-[8px] text-on-primary uppercase">
                              You
                            </Text>
                          </View>
                        )}
                      </View>
                      <Text className="font-mono text-[10px] text-muted" numberOfLines={1}>
                        {entry.booksRead} read · {entry.thoughtsCount} notes ·{' '}
                        {entry.languagesCount} lang · {entry.currentStreak}d
                      </Text>
                    </View>
                    <View className="flex-row items-center gap-1 shrink-0">
                      <Sparkles size={11} color="#DEAD55" />
                      <Text className="font-headline text-title-md text-primary">
                        {entry.totalPoints}
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </View>

            <Pressable
              onPress={() => router.replace('/shelf')}
              className="self-center flex-row items-center gap-1.5 py-2 px-4 rounded-full bg-surface border border-line"
            >
              <ArrowLeft size={13} color="#005552" />
              <Text className="font-label text-label-sm text-primary">Shelf</Text>
            </Pressable>
          </StaggeredEntrance>
        )}
      </ScrollView>
    </AppShell>
  );
}
