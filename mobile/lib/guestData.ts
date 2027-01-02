import {
  Book,
  BookMemoryNote,
  DraftParagraph,
  DraftPlatform,
  DraftVersion,
  LeaderboardData,
  RecapData,
  ReviewMode,
  SuggestedRating,
  TrackerSummary,
  UserMemoryTrait,
  UserProfile,
} from './types';

export interface GuestSeedBundle {
  profile: UserProfile;
  books: Book[];
  notes: BookMemoryNote[];
  traits: UserMemoryTrait[];
  tracker: TrackerSummary;
  leaderboard: LeaderboardData;
}

export function createGuestSeedData(): GuestSeedBundle {
  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3600 * 1000).toISOString();

  const books: Book[] = [
    // Active / Currently Reading Classics (ordered by updatedAt desc)
    {
      id: 'guest-hound',
      title: 'The Hound of the Baskervilles',
      shortTitle: 'Baskervilles',
      author: 'Arthur Conan Doyle',
      status: 'reading',
      currentChapter: 5,
      thoughtCount: 3,
      rating: null,
      posted: false,
      coverUrl: 'https://covers.openlibrary.org/b/id/8063264-L.jpg',
      coverPalette: { bg: '#163A3A', accent: '#DEAD55', text: '#FFFCF6', band: '#D7F0ED' },
      blurb: 'Sherlock Holmes and Dr. Watson investigate the legend of a spectral hound haunting the Baskerville estate on Dartmoor.',
      subjects: ['Mystery', 'Detective', 'Classic'],
      updatedAt: hoursAgo(1),
    },
    {
      id: 'guest-pride',
      title: 'Pride and Prejudice',
      shortTitle: 'Pride & Prejudice',
      author: 'Jane Austen',
      status: 'reading',
      currentChapter: 8,
      thoughtCount: 2,
      rating: null,
      posted: false,
      coverUrl: 'https://covers.openlibrary.org/b/id/14348537-L.jpg',
      coverPalette: { bg: '#7D4E6E', accent: '#FAF4EB', text: '#FFFCF6', band: '#F9ECE6' },
      blurb: 'Elizabeth Bennet navigates wit, manners, and first impressions in Regency England.',
      subjects: ['Classic', 'Romance', 'Literary Fiction'],
      updatedAt: hoursAgo(6),
    },
    {
      id: 'guest-1984',
      title: '1984',
      shortTitle: '1984',
      author: 'George Orwell',
      status: 'reading',
      currentChapter: 4,
      thoughtCount: 2,
      rating: null,
      posted: false,
      coverUrl: 'https://covers.openlibrary.org/b/id/9267242-L.jpg',
      coverPalette: { bg: '#1E2A3A', accent: '#90B4D4', text: '#FFFCF6', band: '#E2EAF2' },
      blurb: 'Winston Smith quietly resists the surveillance state of Oceania by keeping a forbidden diary.',
      subjects: ['Dystopian', 'Classic', 'Political Fiction'],
      updatedAt: hoursAgo(18),
    },
    {
      id: 'guest-crime',
      title: 'Crime and Punishment',
      shortTitle: 'Crime & Punishment',
      author: 'Fyodor Dostoevsky',
      status: 'reading',
      currentChapter: 6,
      thoughtCount: 2,
      rating: null,
      posted: false,
      coverUrl: 'https://covers.openlibrary.org/b/id/9411873-L.jpg',
      coverPalette: { bg: '#4A2B24', accent: '#DEAD55', text: '#FFFCF6', band: '#F5E6DC' },
      blurb: 'In sweltering St. Petersburg, former student Raskolnikov wrestles with conscience and moral theory.',
      subjects: ['Classic', 'Psychological', 'Philosophy'],
      updatedAt: hoursAgo(30),
    },

    // Finished Classics (with varied ratings + sample thoughts ready for Post / Draft!)
    {
      id: 'guest-meta',
      title: 'The Metamorphosis',
      shortTitle: 'Metamorphosis',
      author: 'Franz Kafka',
      status: 'finished',
      currentChapter: 3,
      thoughtCount: 3,
      rating: 4.5,
      posted: false,
      coverUrl: 'https://covers.openlibrary.org/b/id/12820198-L.jpg',
      coverPalette: { bg: '#3B5854', accent: '#DEAD55', text: '#FFFCF6', band: '#EAE1D1' },
      blurb: 'Gregor Samsa wakes one morning transformed into a giant insect and discovers how fragile family duty really is.',
      subjects: ['Classic', 'Absurdist', 'Short Fiction'],
      updatedAt: hoursAgo(48),
    },
    {
      id: 'guest-mockingbird',
      title: 'To Kill a Mockingbird',
      shortTitle: 'Mockingbird',
      author: 'Harper Lee',
      status: 'finished',
      currentChapter: 31,
      thoughtCount: 3,
      rating: 5.0,
      posted: false,
      coverUrl: 'https://covers.openlibrary.org/b/id/14351077-L.jpg',
      coverPalette: { bg: '#2A433D', accent: '#DEAD55', text: '#FFFCF6', band: '#D7F0ED' },
      blurb: 'Seen through young Scout Finch, a small Alabama town confronts empathy, justice, and quiet moral courage.',
      subjects: ['Classic', 'Literary Fiction', 'Historical'],
      updatedAt: hoursAgo(96),
    },
    {
      id: 'guest-gatsby',
      title: 'The Great Gatsby',
      shortTitle: 'Gatsby',
      author: 'F. Scott Fitzgerald',
      status: 'finished',
      currentChapter: 9,
      thoughtCount: 3,
      rating: 4.0,
      posted: false,
      coverUrl: 'https://covers.openlibrary.org/b/id/10590366-L.jpg',
      coverPalette: { bg: '#1E3F4B', accent: '#DEAD55', text: '#FFFCF6', band: '#F6EFE2' },
      blurb: 'Nick Carraway watches Jay Gatsby chase an idealized past across the glittering summers of Long Island.',
      subjects: ['Classic', 'Literary Fiction'],
      updatedAt: hoursAgo(144),
    },
    {
      id: 'guest-stranger',
      title: 'The Stranger',
      shortTitle: 'The Stranger',
      author: 'Albert Camus',
      status: 'finished',
      currentChapter: 11,
      thoughtCount: 2,
      rating: 3.5,
      posted: false,
      coverUrl: 'https://covers.openlibrary.org/b/id/13151269-L.jpg',
      coverPalette: { bg: '#8C3F28', accent: '#FAF4EB', text: '#FFFCF6', band: '#F9ECE6' },
      blurb: 'Meursault drifts through sunlit Algiers with unsettling detachment until a blinding afternoon on the beach.',
      subjects: ['Classic', 'Philosophy', 'Absurdist'],
      updatedAt: hoursAgo(210),
    },
  ];

  const notes: BookMemoryNote[] = [
    // Hound of the Baskervilles
    {
      id: 'gn-hound-1',
      bookId: 'guest-hound',
      chapter: 2,
      chapterGroupLabel: 'CH. 2 · THE CURSE OF THE BASKERVILLES',
      timestampLabel: '2D AGO',
      rawTranscript: 'Dr. Mortimer feels unusually protective of Sir Henry, almost like he already knows the moor is a trap rather than a ghost story.',
      cleanedNote: 'Mortimer feels unusually protective of Sir Henry—almost like he already knows the moor is a trap, not a legend.',
      tags: ['THEORY'],
      aiFollowupQ: 'Do you think Mortimer suspects a specific person on the moor, or is he genuinely rattled by the family manuscript?',
      aiFollowupA: 'He is too scientific to buy a ghost, so I think he noticed something physical near the footprints.',
      dropFollowupQa: false,
      includeInReview: true,
      pinned: false,
      createdAt: hoursAgo(42),
    },
    {
      id: 'gn-hound-2',
      bookId: 'guest-hound',
      chapter: 4,
      chapterGroupLabel: 'CH. 4 · SIR HENRY BASKERVILLE',
      timestampLabel: 'YESTERDAY',
      rawTranscript: 'The missing single boot and the cut-out Times warning letter make London feel just as claustrophobic as Dartmoor.',
      cleanedNote: 'The missing single boot and the cut-out Times warning make London feel just as claustrophobic as the moor.',
      tags: ['REACTION'],
      dropFollowupQa: false,
      includeInReview: true,
      pinned: false,
      createdAt: hoursAgo(20),
    },
    {
      id: 'gn-hound-3',
      bookId: 'guest-hound',
      chapter: 5,
      chapterGroupLabel: 'CH. 5 · THREE BROKEN THREADS',
      timestampLabel: 'TODAY',
      rawTranscript: 'Bhai, Holmes thoda dara hua lag raha hai is scene mein, par woh chhupa raha hai. Aur woh London cab wala banda definitely kisi ke liye kaam kar raha hai.',
      cleanedNote: 'Holmes seems subtly uneasy in this chapter while hiding it—and that black-bearded cabman shadowing them proves this is human, not supernatural.',
      tags: ['THEORY'],
      aiFollowupQ: 'What tipped you off that Holmes is hiding his concern here?',
      aiFollowupA: null,
      dropFollowupQa: false,
      includeInReview: true,
      pinned: true,
      createdAt: hoursAgo(2),
    },

    // Pride and Prejudice
    {
      id: 'gn-pride-1',
      bookId: 'guest-pride',
      chapter: 5,
      chapterGroupLabel: 'CH. 5 · FIRST IMPRESSIONS',
      timestampLabel: '3D AGO',
      rawTranscript: 'Austen packs more social satire into one ballroom exchange than most novels fit in fifty pages.',
      cleanedNote: 'Austen packs more razor-sharp social satire into one ballroom exchange than most novels fit in fifty pages.',
      tags: ['CRITIQUE'],
      dropFollowupQa: false,
      includeInReview: true,
      pinned: true,
      createdAt: hoursAgo(60),
    },
    {
      id: 'gn-pride-2',
      bookId: 'guest-pride',
      chapter: 8,
      chapterGroupLabel: 'CH. 8 · NETHERFIELD',
      timestampLabel: 'YESTERDAY',
      rawTranscript: 'Elizabeth reads Darcy so fast, yet I wonder if she enjoys being right more than actually listening to him.',
      cleanedNote: 'Elizabeth reads Darcy so fast, yet I wonder if she enjoys being right more than actually listening to him.',
      tags: ['REACTION'],
      dropFollowupQa: false,
      includeInReview: true,
      pinned: false,
      createdAt: hoursAgo(12),
    },

    // 1984
    {
      id: 'gn-1984-1',
      bookId: 'guest-1984',
      chapter: 2,
      chapterGroupLabel: 'CH. 2 · MEMORY HOLES',
      timestampLabel: '4D AGO',
      rawTranscript: 'Shrinking vocabulary to shrink rebellion is chilling because nobody notices the words that disappeared.',
      cleanedNote: 'Shrinking vocabulary to shrink rebellion is chilling because nobody notices the words that disappeared.',
      tags: ['CRITIQUE'],
      dropFollowupQa: false,
      includeInReview: true,
      pinned: true,
      createdAt: hoursAgo(80),
    },
    {
      id: 'gn-1984-2',
      bookId: 'guest-1984',
      chapter: 4,
      chapterGroupLabel: 'CH. 4 · MINISTRY OF TRUTH',
      timestampLabel: '2D AGO',
      rawTranscript: 'The Ministry of Truth feels terrifyingly mundane, just rewriting newspapers like deleting rows in a database.',
      cleanedNote: 'The Ministry of Truth feels terrifyingly mundane—just rewriting newspapers like deleting rows in a database.',
      tags: ['THEORY'],
      dropFollowupQa: false,
      includeInReview: true,
      pinned: false,
      createdAt: hoursAgo(36),
    },

    // Crime and Punishment
    {
      id: 'gn-crime-1',
      bookId: 'guest-crime',
      chapter: 3,
      chapterGroupLabel: 'CH. 3 · THE LETTER',
      timestampLabel: '5D AGO',
      rawTranscript: 'The letter from Raskolnikov’s mother makes his poverty feel suffocating rather than abstract.',
      cleanedNote: 'The letter from Raskolnikov’s mother makes his poverty feel suffocating rather than abstract.',
      tags: ['REACTION'],
      dropFollowupQa: false,
      includeInReview: true,
      pinned: false,
      createdAt: hoursAgo(105),
    },
    {
      id: 'gn-crime-2',
      bookId: 'guest-crime',
      chapter: 6,
      chapterGroupLabel: 'CH. 6 · FEVERISH MIND',
      timestampLabel: '2D AGO',
      rawTranscript: 'Raskolnikov’s feverish guilt feels heavier than St. Petersburg itself. Even before anything happens, his mind is already on trial.',
      cleanedNote: 'Raskolnikov’s feverish guilt feels heavier than the city itself—even before anything happens, his mind is already on trial.',
      tags: ['CRITIQUE'],
      dropFollowupQa: false,
      includeInReview: true,
      pinned: true,
      createdAt: hoursAgo(44),
    },

    // The Metamorphosis (Finished — ready for Post / Draft!)
    {
      id: 'gn-meta-1',
      bookId: 'guest-meta',
      chapter: 1,
      chapterGroupLabel: 'CH. 1 · THE AWAKENING',
      timestampLabel: 'DEC 18',
      rawTranscript: 'Gregor worrying about missing the 5 AM train instead of turning into a giant insect says everything about burnout.',
      cleanedNote: 'Gregor worrying about missing the 5 AM train instead of turning into a giant insect says everything about modern burnout.',
      tags: ['REACTION'],
      dropFollowupQa: false,
      includeInReview: true,
      pinned: true,
      createdAt: hoursAgo(110),
    },
    {
      id: 'gn-meta-2',
      bookId: 'guest-meta',
      chapter: 2,
      chapterGroupLabel: 'CH. 2 · BEHIND THE DOOR',
      timestampLabel: 'DEC 20',
      rawTranscript: 'Watching Grete slowly shift from tender caretaker to impatient stranger is the most heartbreaking arc in the story.',
      cleanedNote: 'Watching Grete slowly shift from tender caretaker to impatient stranger is the most heartbreaking arc in the novella.',
      tags: ['CRITIQUE'],
      dropFollowupQa: false,
      includeInReview: true,
      pinned: false,
      createdAt: hoursAgo(82),
    },
    {
      id: 'gn-meta-3',
      bookId: 'guest-meta',
      chapter: 3,
      chapterGroupLabel: 'CH. 3 · THE ENDING',
      timestampLabel: 'DEC 22',
      rawTranscript: 'The family relief on the tram ride at the very end hits harder than the transformation itself. Quiet, devastating cruelty.',
      cleanedNote: 'The family’s quiet relief on the tram ride at the end hits harder than the transformation itself—devastatingly ordinary cruelty.',
      tags: ['QUOTE'],
      dropFollowupQa: false,
      includeInReview: true,
      pinned: false,
      createdAt: hoursAgo(50),
    },

    // To Kill a Mockingbird (Finished)
    {
      id: 'gn-mock-1',
      bookId: 'guest-mockingbird',
      chapter: 11,
      chapterGroupLabel: 'CH. 11 · MRS. DUBOSE',
      timestampLabel: 'DEC 10',
      rawTranscript: 'Mrs. Dubose redefining real courage before the courtroom scenes even start sets up the moral spine of the novel.',
      cleanedNote: 'Mrs. Dubose redefining real courage before the courtroom scenes even start sets up the moral spine of the entire novel.',
      tags: ['QUOTE'],
      dropFollowupQa: false,
      includeInReview: true,
      pinned: true,
      createdAt: hoursAgo(160),
    },
    {
      id: 'gn-mock-2',
      bookId: 'guest-mockingbird',
      chapter: 20,
      chapterGroupLabel: 'CH. 20 · THE TRIAL',
      timestampLabel: 'DEC 13',
      rawTranscript: 'Telling the trial through Scout’s eyes makes the adult hypocrisy even sharper because she simply reports what she sees.',
      cleanedNote: 'Telling the trial through Scout’s eyes makes the adult hypocrisy even sharper because she simply reports what she sees.',
      tags: ['CRITIQUE'],
      dropFollowupQa: false,
      includeInReview: true,
      pinned: false,
      createdAt: hoursAgo(125),
    },
    {
      id: 'gn-mock-3',
      bookId: 'guest-mockingbird',
      chapter: 31,
      chapterGroupLabel: 'CH. 31 · BOO RADLEY’S PORCH',
      timestampLabel: 'DEC 15',
      rawTranscript: 'Standing on Boo Radley’s porch seeing the street through his eyes is one of the gentlest endings ever written.',
      cleanedNote: 'Standing on Boo Radley’s porch seeing the neighborhood through his eyes is one of the gentlest, most earned endings ever written.',
      tags: ['REACTION'],
      dropFollowupQa: false,
      includeInReview: true,
      pinned: false,
      createdAt: hoursAgo(98),
    },

    // The Great Gatsby (Finished)
    {
      id: 'gn-gatsby-1',
      bookId: 'guest-gatsby',
      chapter: 3,
      chapterGroupLabel: 'CH. 3 · THE PARTIES',
      timestampLabel: 'DEC 04',
      rawTranscript: 'The louder the parties get, the lonelier Gatsby looks standing on the marble steps watching everyone else.',
      cleanedNote: 'The louder the parties get, the lonelier Gatsby looks standing on the marble steps watching guests who barely know his name.',
      tags: ['REACTION'],
      dropFollowupQa: false,
      includeInReview: true,
      pinned: false,
      createdAt: hoursAgo(180),
    },
    {
      id: 'gn-gatsby-2',
      bookId: 'guest-gatsby',
      chapter: 5,
      chapterGroupLabel: 'CH. 5 · THE GREEN LIGHT',
      timestampLabel: 'DEC 06',
      rawTranscript: 'The green light stopped feeling romantic the moment Gatsby actually reached the person behind it.',
      cleanedNote: 'The green light stopped feeling romantic the moment Gatsby actually reached the real person behind the myth.',
      tags: ['QUOTE'],
      dropFollowupQa: false,
      includeInReview: true,
      pinned: true,
      createdAt: hoursAgo(162),
    },
    {
      id: 'gn-gatsby-3',
      bookId: 'guest-gatsby',
      chapter: 9,
      chapterGroupLabel: 'CH. 9 · THE FUNERAL',
      timestampLabel: 'DEC 08',
      rawTranscript: 'Nobody coming to the funeral while the house still smelled of past parties lingers long after the final page.',
      cleanedNote: 'Nobody showing up to the funeral while the house still echoed with past parties lingers long after the final page.',
      tags: ['CRITIQUE'],
      dropFollowupQa: false,
      includeInReview: true,
      pinned: false,
      createdAt: hoursAgo(146),
    },

    // The Stranger (Finished)
    {
      id: 'gn-stranger-1',
      bookId: 'guest-stranger',
      chapter: 6,
      chapterGroupLabel: 'CH. 6 · THE BEACH',
      timestampLabel: 'NOV 27',
      rawTranscript: 'Camus writes the sun and heat as almost a physical weight pressing down on the beach.',
      cleanedNote: 'Camus writes the sun and heat as an almost physical weight pressing down on the beach scene.',
      tags: ['QUOTE'],
      dropFollowupQa: false,
      includeInReview: true,
      pinned: true,
      createdAt: hoursAgo(230),
    },
    {
      id: 'gn-stranger-2',
      bookId: 'guest-stranger',
      chapter: 11,
      chapterGroupLabel: 'CH. 11 · THE VERDICT',
      timestampLabel: 'NOV 30',
      rawTranscript: 'What unsettled me most is how the courtroom cared more about whether Meursault cried at a funeral than the crime itself.',
      cleanedNote: 'What unsettled me most is how the courtroom cared more about whether Meursault performed grief than about the crime itself.',
      tags: ['CRITIQUE'],
      dropFollowupQa: false,
      includeInReview: true,
      pinned: false,
      createdAt: hoursAgo(212),
    },
  ];

  const traits: UserMemoryTrait[] = [
    {
      id: 'gt-1',
      category: 'reading_preference',
      trait: 'Drawn to unreliable narrators & quiet psychological tension',
      confidence: 0.91,
      evidenceCount: 5,
      active: true,
    },
    {
      id: 'gt-2',
      category: 'writing_voice',
      trait: 'Prefers concise, character-first reflections over plot summaries',
      confidence: 0.88,
      evidenceCount: 7,
      active: true,
    },
    {
      id: 'gt-3',
      category: 'cross_book_anchor',
      trait: 'Tracks how ordinary routines contrast with sudden crisis',
      confidence: 0.84,
      evidenceCount: 4,
      active: true,
    },
  ];

  const profile: UserProfile = {
    id: 'guest-user',
    email: 'guest@theia.app',
    displayName: 'Guest Reader',
    avatarUrl: null,
    bio: 'Exploring Theia in Guest Mode with classic books and sample thoughts.',
    location: 'Guest Sandbox',
    preferredLanguage: 'en-IN',
    preferredVoice: 'ishita_enhi_companion',
    autoSpeakReplies: true,
    dailyGoalMinutes: 20,
    currentStreak: 3,
    longestStreak: 3,
    totalPoints: 120,
    languagesUsed: ['en-IN', 'hi-IN'],
    booksRead: books.filter((b) => b.status === 'finished').length,
    booksReading: books.filter((b) => b.status === 'reading').length,
    notesCount: notes.length,
  };

  const tracker: TrackerSummary = {
    currentStreak: 3,
    longestStreak: 5,
    dailyGoalMinutes: 20,
    todayMinutes: 15,
    totalPoints: 215,
    streakPoints: 30,
    readingPoints: 140,
    sharePoints: 25,
    languagePoints: 20,
    sharesToday: 1,
    sharesDailyLimit: 5,
    booksRead: books.filter((b) => b.status === 'finished').length,
    thoughtsCount: notes.length,
    languagesUsed: ['en-IN', 'hi-IN'],
    recentActivities: [
      {
        id: 'ga-1',
        activityType: 'thought_saved',
        bookId: 'guest-hound',
        platform: null,
        languageCode: 'en-IN',
        minutes: 10,
        points: 5,
        createdAt: hoursAgo(2),
      },
    ],
  };

  const leaderboard: LeaderboardData = {
    totalReaders: 5,
    currentUserRank: 3,
    entries: [
      {
        rank: 1,
        userId: 'demo-1',
        displayName: 'Ananya Sen',
        currentStreak: 9,
        booksRead: 7,
        thoughtsCount: 54,
        languagesCount: 3,
        totalPoints: 410,
        isCurrentUser: false,
      },
      {
        rank: 2,
        userId: 'demo-2',
        displayName: 'Karthik Iyer',
        currentStreak: 6,
        booksRead: 5,
        thoughtsCount: 38,
        languagesCount: 2,
        totalPoints: 295,
        isCurrentUser: false,
      },
      {
        rank: 3,
        userId: 'guest-user',
        displayName: 'Guest Reader (You)',
        currentStreak: 3,
        booksRead: 4,
        thoughtsCount: notes.length,
        languagesCount: 2,
        totalPoints: 215,
        isCurrentUser: true,
      },
      {
        rank: 4,
        userId: 'demo-4',
        displayName: 'Meera Kulkarni',
        currentStreak: 2,
        booksRead: 3,
        thoughtsCount: 19,
        languagesCount: 2,
        totalPoints: 165,
        isCurrentUser: false,
      },
      {
        rank: 5,
        userId: 'demo-5',
        displayName: 'Devansh Rao',
        currentStreak: 1,
        booksRead: 2,
        thoughtsCount: 12,
        languagesCount: 1,
        totalPoints: 110,
        isCurrentUser: false,
      },
    ],
  };

  return { profile, books, notes, traits, tracker, leaderboard };
}

/**
 * Generates a strictly grounded review draft in Guest Mode using ONLY the
 * book's included BookMemoryNotes (zero invented plot details).
 */
export function buildGuestDraft(
  book: Book,
  bookNotes: BookMemoryNote[],
  platform: DraftPlatform,
  reviewMode: ReviewMode,
  version: number,
  revisionComment?: string | null,
  targetParagraphId?: string | null
): DraftVersion {
  const included = bookNotes.filter((n) => n.includeInReview);
  const pool = included.length > 0 ? included : bookNotes;
  const sorted = [...pool].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return a.chapter - b.chapter;
  });

  const ratingSuffix = book.rating ? ` (${book.rating.toFixed(1)}/5)` : '';
  const paragraphs: DraftParagraph[] = [];

  if (reviewMode === 'short_take') {
    const top = sorted.slice(0, 2);
    const combined = top.map((n) => n.cleanedNote).join(' ');
    const prefix =
      platform === 'x_thread'
        ? `1/ Finished ${book.title}${ratingSuffix}: `
        : platform === 'linkedin'
        ? `Reading takeaway from ${book.title} by ${book.author}${ratingSuffix} — `
        : `${book.title}${ratingSuffix} — `;

    paragraphs.push({
      id: `gp-${version}-1`,
      text: `${prefix}${combined}`,
      sourceLabel: top.map((n) => `Ch. ${n.chapter}`).join(' + '),
      sourceNoteIds: top.map((n) => n.id),
      isPinnedSource: top.some((n) => n.pinned),
    });
  } else {
    sorted.forEach((n, idx) => {
      let text = n.cleanedNote;
      if (platform === 'x_thread') {
        text = `${idx + 1}/${sorted.length} [Ch. ${n.chapter}] ${text}`;
      } else if (platform === 'linkedin' && idx === 0) {
        text = `Finished ${book.title} by ${book.author}${ratingSuffix}. ${text}`;
      }
      paragraphs.push({
        id: `gp-${version}-${idx + 1}`,
        text,
        sourceLabel: `Ch. ${n.chapter} · ${n.tags[0] ?? 'NOTE'}`,
        sourceNoteIds: [n.id],
        isPinnedSource: n.pinned,
      });
    });
  }

  if (revisionComment && paragraphs.length > 0) {
    const low = revisionComment.toLowerCase();
    const targetIdx = targetParagraphId
      ? Math.max(0, paragraphs.findIndex((p) => p.id === targetParagraphId))
      : 0;
    const p = paragraphs[targetIdx];
    let updated = p.text;
    if (low.includes('shorter') || low.includes('concise')) {
      updated = updated.split(/(?<=[.!?])\s+/).slice(0, 1).join(' ');
    } else if (low.includes('hook') || low.includes('opening')) {
      updated = `${book.title} stays with you: ${updated}`;
    } else if (low.includes('casual')) {
      updated = `Honest take — ${updated}`;
    } else if (low.includes('punch') || low.includes('ending')) {
      updated = `${updated} Worth every chapter.`;
    } else {
      updated = `${updated} (${revisionComment.trim()})`;
    }
    paragraphs[targetIdx] = {
      ...p,
      text: updated,
      appliedComment: { text: revisionComment.trim(), appliedInVersion: version },
    };
  }

  return {
    id: `guest-draft-${book.id}-${platform}-${reviewMode}-v${version}`,
    bookId: book.id,
    version,
    platform,
    reviewMode,
    paragraphs,
    criticPassed: true,
    criticViolations: [],
    groundedNoteCount: sorted.length,
    externalDetailsAdded: 0,
    parentComment: revisionComment ?? null,
    targetParagraphId: targetParagraphId ?? null,
  };
}

export function buildGuestSuggestedRating(
  book: Book,
  bookNotes: BookMemoryNote[]
): SuggestedRating {
  const included = bookNotes.filter((n) => n.includeInReview);
  const pool = included.length > 0 ? included : bookNotes;
  const rating = book.rating ?? 4.5;
  return {
    bookId: book.id,
    suggestedRating: rating,
    rationale: `Grounded strictly in your ${pool.length} saved notes on ${book.title}.`,
    highlights: pool.slice(0, 3).map((n) => `Ch. ${n.chapter}: ${n.cleanedNote}`),
    groundedNoteCount: pool.length,
  };
}

export function buildGuestRecap(book: Book, bookNotes: BookMemoryNote[]): RecapData {
  const safe = bookNotes
    .filter((n) => n.chapter <= book.currentChapter)
    .sort((a, b) => a.chapter - b.chapter);
  return {
    bookId: book.id,
    upToChapter: book.currentChapter,
    noteCount: safe.length,
    durationSeconds: Math.max(12, safe.length * 10),
    audioUri: null,
    segments: safe.map((n, idx) => ({
      id: `gseg-${book.id}-${idx}`,
      chapter: n.chapter,
      label: `[Ch. ${n.chapter}]`,
      text: n.cleanedNote,
      startSec: idx * 10,
      endSec: (idx + 1) * 10,
      sourceNoteIds: [n.id],
    })),
  };
}
