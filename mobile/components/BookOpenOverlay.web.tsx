import {
  ArrowLeft,
  AudioWaveform,
  Check,
  Headphones,
  Lock,
  Mic,
  Sparkles,
  Star,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Book, BookMemoryNote } from '../lib/types';

export interface BookOpenOverlayProps {
  book: Book | null;
  notes: BookMemoryNote[];
  isGuest: boolean;
  onClose: () => void;
  onAddThought: (chapter: number, text: string, isReread: boolean) => Promise<void>;
  onOpenTalk: (book: Book) => void;
  onOpenLive: (book: Book) => void;
  onOpenRecap: (book: Book) => void;
  onOpenPost: (book: Book) => void;
  onRequestLogin: () => void;
}

type AnimStage = 'init' | 'pull' | 'open' | 'zoom' | 'reader' | 'closing' | 'shelving';

export function BookOpenOverlay({
  book,
  notes,
  isGuest,
  onClose,
  onAddThought,
  onOpenTalk,
  onOpenLive,
  onOpenRecap,
  onOpenPost,
  onRequestLogin,
}: BookOpenOverlayProps) {
  const [stage, setStage] = useState<AnimStage>('init');
  const [coverFlipped, setCoverFlipped] = useState(false);
  const [turnedLeaves, setTurnedLeaves] = useState<number[]>([]);
  const [statusText, setStatusText] = useState('');
  const returnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shelveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closingRef = useRef(false);

  const [rereadMode, setRereadMode] = useState(false);
  const [selectedChapter, setSelectedChapter] = useState(1);
  const [newThought, setNewThought] = useState('');
  const [savingThought, setSavingThought] = useState(false);

  const isDone = book?.status === 'finished';
  const leafCount = isDone ? 8 : 6;

  const leafChapters = useMemo(() => {
    if (!book) return [];
    const total = Math.max(book.currentChapter, isDone ? book.currentChapter : book.currentChapter + 4);
    return Array.from({ length: leafCount }, (_, idx) => {
      if (isDone) {
        return Math.max(1, Math.min(total, Math.round(1 + (idx / (leafCount - 1)) * Math.max(1, total - 1))));
      }
      if (idx === 0) return 1;
      const target = Math.max(1, book.currentChapter - 1);
      return Math.max(1, Math.min(target, Math.round(1 + (idx / (leafCount - 1)) * Math.max(0, target - 1))));
    });
  }, [book, isDone, leafCount]);

  useEffect(() => {
    if (!book) return;
    closingRef.current = false;
    setSelectedChapter(Math.max(1, book.currentChapter));
    setRereadMode(false);
    setNewThought('');
  }, [book]);

  const handleCloseAnimated = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    // Beat 1: Fade out reader panel, pull back from zoom, and visibly flip hardcover shut
    setStage('closing');
    setCoverFlipped(false);
    setTurnedLeaves([]);
    setStatusText('Closing book…');
    if (shelveTimerRef.current) clearTimeout(shelveTimerRef.current);
    if (returnTimerRef.current) clearTimeout(returnTimerRef.current);

    // Beat 2: Rotate closed book spine-forward and glide straight down onto the oak shelf
    shelveTimerRef.current = setTimeout(() => {
      setStage('shelving');
      setStatusText('Returning to shelf…');
    }, 480);

    // Beat 3: Unmount cleanly once landed on the shelf
    returnTimerRef.current = setTimeout(() => {
      setStatusText('');
      closingRef.current = false;
      onClose();
    }, 1120);
  }, [onClose]);

  useEffect(() => {
    return () => {
      if (shelveTimerRef.current) clearTimeout(shelveTimerRef.current);
      if (returnTimerRef.current) clearTimeout(returnTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!book) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && stage === 'reader') {
        e.stopPropagation();
        handleCloseAnimated();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [book, handleCloseAnimated, stage]);

  useEffect(() => {
    if (!book) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const after = (ms: number, fn: () => void) => {
      timers.push(setTimeout(fn, ms));
    };

    setStage('init');
    setCoverFlipped(false);
    setTurnedLeaves([]);
    setStatusText(`Pulling “${book.shortTitle ?? book.title}” off the shelf…`);

    const raf1 = requestAnimationFrame(() => {
      requestAnimationFrame(() => setStage('pull'));
    });

    after(440, () => {
      setStatusText('Opening hardcover…');
      setStage('open');
      setCoverFlipped(true);
    });

    const staggerMs = isDone ? 135 : 160;
    after(860, () => {
      setStatusText(
        isDone
          ? 'Turning pages to the Final Page…'
          : `Turning pages to Chapter ${book.currentChapter}…`
      );
      for (let i = 0; i < leafCount; i++) {
        after(i * staggerMs, () => {
          setTurnedLeaves((prev) => (prev.includes(i) ? prev : [...prev, i]));
        });
      }
    });

    const afterLeaves = 860 + (leafCount - 1) * staggerMs + 580 + 340;
    after(afterLeaves, () => {
      setStatusText(
        isDone
          ? 'Final Page opening…'
          : `Chapter ${book.currentChapter} coming to screen…`
      );
      setStage('zoom');
    });

    after(afterLeaves + 400, () => {
      setStatusText('');
      setStage('reader');
    });

    return () => {
      cancelAnimationFrame(raf1);
      timers.forEach(clearTimeout);
    };
  }, [book, isDone, leafCount]);

  if (!book) return null;

  const { bg, accent, text } = book.coverPalette;
  const maxChapter = Math.max(1, book.currentChapter);

  const handleSaveThought = async () => {
    const trimmed = newThought.trim();
    if (!trimmed || savingThought) return;
    setSavingThought(true);
    try {
      await onAddThought(isDone ? selectedChapter : book.currentChapter, trimmed, isDone);
      setNewThought('');
    } finally {
      setSavingThought(false);
    }
  };

  return (
    <>
      {Boolean(statusText) && (
        <div className="pb-stage-status visible">
          <span className="pb-stage-dot" />
          <span>{statusText}</span>
        </div>
      )}

      <div
        className={`pb-overlay ${stage === 'shelving' ? 'returning' : 'active'}`}
        onClick={(e) => {
          if (e.target === e.currentTarget && stage === 'reader') handleCloseAnimated();
        }}
      >
        <div className="pb-scene">
          <div
            className={`pb-book ${
              stage === 'pull'
                ? 'stage-pull'
                : stage === 'open'
                ? 'stage-open'
                : stage === 'zoom' || stage === 'reader'
                ? 'stage-zoom'
                : stage === 'closing'
                ? 'stage-close'
                : stage === 'shelving'
                ? 'stage-shelve'
                : ''
            }`}
          >
            <div className="pb-floor-shadow" />
            <div className="pb-back-cover" style={{ backgroundColor: bg }} />
            <div className="pb-right-edge" />
            <div className="pb-spine-strip" style={{ backgroundColor: bg }} />

            {/* Stationary Right Target Page */}
            <div className="pb-base-right">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontFamily: 'JetBrainsMono_500Medium, monospace',
                  fontSize: 10,
                  letterSpacing: 1.3,
                  textTransform: 'uppercase',
                  color: '#757069',
                }}
              >
                <span>{(book.shortTitle ?? book.title).toUpperCase()}</span>
                <span>{isDone ? 'FINAL PAGE' : `CH. ${book.currentChapter}`}</span>
              </div>

              <div style={{ textAlign: 'center', margin: 'auto 0' }}>
                {isDone ? (
                  <>
                    <div
                      style={{
                        fontFamily: 'JetBrainsMono_500Medium, monospace',
                        fontSize: 10,
                        letterSpacing: 1.6,
                        color: '#B84E1E',
                      }}
                    >
                      — FINIS —
                    </div>
                    <div
                      style={{
                        fontFamily: 'Fraunces_500Medium, Georgia, serif',
                        fontSize: 38,
                        color: '#172726',
                        marginTop: 8,
                      }}
                    >
                      Completed
                    </div>
                    <div
                      style={{
                        width: 44,
                        height: 1.5,
                        backgroundColor: '#DEAD55',
                        margin: '14px auto',
                      }}
                    />
                    {book.rating ? (
                      <div
                        style={{
                          display: 'inline-flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          width: 104,
                          height: 104,
                          borderRadius: '50%',
                          border: '2px solid #DEAD55',
                          backgroundColor: '#FDF7E7',
                        }}
                      >
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            fontFamily: 'Fraunces_500Medium, Georgia, serif',
                            fontSize: 24,
                            color: '#172726',
                          }}
                        >
                          <Star size={18} color="#DEAD55" fill="#DEAD55" />
                          {book.rating.toFixed(1)}
                        </span>
                        <span
                          style={{
                            fontFamily: 'JetBrainsMono_500Medium, monospace',
                            fontSize: 8,
                            color: '#67635C',
                          }}
                        >
                          OUT OF 5
                        </span>
                      </div>
                    ) : null}
                  </>
                ) : (
                  <>
                    <div
                      style={{
                        fontFamily: 'JetBrainsMono_500Medium, monospace',
                        fontSize: 10,
                        letterSpacing: 1.5,
                        color: '#005552',
                      }}
                    >
                      STOPPED AT YOUR PLACE
                    </div>
                    <div
                      style={{
                        fontFamily: 'Fraunces_500Medium, Georgia, serif',
                        fontSize: 38,
                        color: '#172726',
                        marginTop: 8,
                      }}
                    >
                      Chapter {book.currentChapter}
                    </div>
                    <div
                      style={{
                        width: 44,
                        height: 1.5,
                        backgroundColor: '#DEAD55',
                        margin: '14px auto',
                      }}
                    />
                    <div
                      style={{
                        fontFamily: 'Fraunces_400Regular_Italic, Georgia, serif',
                        fontSize: 14,
                        color: '#67635C',
                      }}
                    >
                      Opening…
                    </div>
                  </>
                )}
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontFamily: 'JetBrainsMono_500Medium, monospace',
                  fontSize: 10,
                  letterSpacing: 1.1,
                  color: '#757069',
                }}
              >
                <span>{isDone ? 'FINAL' : `CH. ${book.currentChapter}`}</span>
                <span>{isDone ? 'P. END' : `${notes.length} NOTES`}</span>
              </div>
            </div>

            {/* Dynamic Multi-Sheet Turning Leaves */}
            <div className="pb-leaves-mount" key={`leaves-${book.id}`}>
              {leafChapters.map((ch, idx) => {
                const zPx = (11.5 - idx * 1.35).toFixed(2);
                const endRot = (-174 + idx * 0.65).toFixed(2);
                const isTurning = turnedLeaves.includes(idx);
                const isLast = idx === leafChapters.length - 1;
                return (
                  <div
                    key={idx}
                    className={`pb-leaf ${isTurning ? 'turning' : ''}`}
                    style={
                      {
                        '--z': `${zPx}px`,
                        '--end-rot': `${endRot}deg`,
                      } as React.CSSProperties
                    }
                  >
                    <div className="pb-leaf-face pb-leaf-front">
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontFamily: 'JetBrainsMono_500Medium, monospace',
                          fontSize: 10,
                          color: '#757069',
                        }}
                      >
                        <span>{(book.shortTitle ?? book.title).toUpperCase()}</span>
                        <span>{idx === 0 ? 'OPENING' : `CH. ${ch}`}</span>
                      </div>
                      <div style={{ textAlign: 'center', margin: 'auto 0' }}>
                        <div
                          style={{
                            fontFamily: 'Fraunces_500Medium, Georgia, serif',
                            fontSize: idx === 0 ? 30 : 36,
                            color: '#172726',
                          }}
                        >
                          {idx === 0
                            ? book.shortTitle ?? book.title
                            : isDone && isLast
                            ? 'Epilogue'
                            : `Chapter ${ch}`}
                        </div>
                        <div
                          style={{
                            width: 40,
                            height: 1.5,
                            backgroundColor: '#DEAD55',
                            margin: '14px auto',
                          }}
                        />
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 9, opacity: 0.28 }}>
                          <div style={{ height: 6, borderRadius: 3, backgroundColor: '#A79E8F', width: '90%' }} />
                          <div style={{ height: 6, borderRadius: 3, backgroundColor: '#A79E8F', width: '96%' }} />
                          <div style={{ height: 6, borderRadius: 3, backgroundColor: '#A79E8F', width: '78%' }} />
                        </div>
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontFamily: 'JetBrainsMono_500Medium, monospace',
                          fontSize: 10,
                          color: '#757069',
                        }}
                      >
                        <span>{isDone ? 'TURNING TO END →' : `TO CH. ${book.currentChapter} →`}</span>
                        <span>{idx * 22 + 12}</span>
                      </div>
                      <div className="pb-leaf-shadow" />
                    </div>

                    <div className="pb-leaf-face pb-leaf-back">
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontFamily: 'JetBrainsMono_500Medium, monospace',
                          fontSize: 10,
                          color: '#757069',
                        }}
                      >
                        <span>{isDone && isLast ? 'END OF BOOK' : `CH. ${ch}`}</span>
                        <span>{idx * 22 + 13}</span>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 9, opacity: 0.25, margin: 'auto 0' }}>
                        <div style={{ height: 6, borderRadius: 3, backgroundColor: '#A79E8F', width: '88%' }} />
                        <div style={{ height: 6, borderRadius: 3, backgroundColor: '#A79E8F', width: '94%' }} />
                        <div style={{ height: 6, borderRadius: 3, backgroundColor: '#A79E8F', width: '72%' }} />
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontFamily: 'JetBrainsMono_500Medium, monospace',
                          fontSize: 10,
                          color: '#757069',
                        }}
                      >
                        <span>THEIA</span>
                        <span>FOLIO</span>
                      </div>
                      <div className="pb-leaf-shadow" />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Front Hardcover Leaf (Real Cover Page + Ex Libris inside) */}
            <div className={`pb-front-cover ${coverFlipped ? 'flipped' : ''}`}>
              <div
                className="pb-cover-face pb-cover-outer"
                style={{ backgroundColor: bg, color: text }}
              >
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    padding: '28px 26px 26px 32px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    zIndex: 1,
                  }}
                >
                  <span
                    style={{
                      fontFamily: 'JetBrainsMono_500Medium, monospace',
                      fontSize: 10,
                      letterSpacing: 1.2,
                      textTransform: 'uppercase',
                      opacity: 0.85,
                    }}
                  >
                    {isDone ? 'FINISHED EDITION' : `CHAPTER ${book.currentChapter}`}
                  </span>
                  <div>
                    <div style={{ width: 40, height: 2, backgroundColor: accent, marginBottom: 14 }} />
                    <div
                      style={{
                        fontFamily: 'Fraunces_500Medium, Georgia, serif',
                        fontSize: 28,
                        lineHeight: 1.15,
                      }}
                    >
                      {book.title}
                    </div>
                    <div style={{ fontSize: 13, opacity: 0.82, marginTop: 10 }}>{book.author}</div>
                  </div>
                  <span
                    style={{
                      fontFamily: 'JetBrainsMono_500Medium, monospace',
                      fontSize: 10,
                      opacity: 0.8,
                    }}
                  >
                    {notes.length} THOUGHTS
                  </span>
                </div>
                {book.coverUrl ? (
                  <img
                    src={book.coverUrl}
                    alt={`${book.title} cover`}
                    style={{
                      position: 'absolute',
                      inset: 0,
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      zIndex: 2,
                    }}
                  />
                ) : null}
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    zIndex: 3,
                    pointerEvents: 'none',
                    background:
                      'linear-gradient(90deg, rgba(0,0,0,0.28) 0%, rgba(255,255,255,0.18) 4%, rgba(0,0,0,0.14) 7%, transparent 14%, transparent 88%, rgba(0,0,0,0.12) 100%)',
                  }}
                />
              </div>

              <div className="pb-cover-face pb-cover-inner">
                <div
                  style={{
                    border: '1.5px solid rgba(23,39,38,0.25)',
                    padding: '18px 22px',
                    textAlign: 'center',
                    backgroundColor: '#FFFDF9',
                    borderRadius: 4,
                    width: '78%',
                  }}
                >
                  <div
                    style={{
                      fontFamily: 'JetBrainsMono_500Medium, monospace',
                      fontSize: 9,
                      letterSpacing: 1.2,
                      color: '#757069',
                    }}
                  >
                    EX LIBRIS · THEIA
                  </div>
                  <div
                    style={{
                      fontFamily: 'Fraunces_500Medium_Italic, Georgia, serif',
                      fontSize: 20,
                      margin: '10px 0 6px',
                      color: '#172726',
                    }}
                  >
                    {book.shortTitle ?? book.title}
                  </div>
                  <div style={{ fontSize: 11, color: '#67635C' }}>
                    {book.author || 'Margin Edition'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Stage 5: Thoughts Intro & Reread Workspace Modal (clicking either side returns book to shelf) */}
      <div
        className={`pb-reader-panel ${stage === 'reader' ? 'open' : ''}`}
        onClick={(e) => {
          if (e.target === e.currentTarget && stage === 'reader') handleCloseAnimated();
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: 780,
            maxHeight: '86vh',
            overflowY: 'auto',
            backgroundColor: '#FFFDF9',
            border: '1px solid #DFD9D0',
            borderRadius: 20,
            boxShadow: '0 32px 80px rgba(23,39,38,0.28)',
          }}
        >
          {/* Header */}
          <div
            style={{
              padding: '20px 24px',
              borderBottom: '1px solid #DFD9D0',
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: 14,
              flexWrap: 'wrap',
              background: 'linear-gradient(180deg, #FFFDF9 0%, #FAF5EC 100%)',
            }}
          >
            <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', flex: 1, minWidth: 240 }}>
              <div
                style={{
                  width: 54,
                  height: 78,
                  borderRadius: 6,
                  overflow: 'hidden',
                  flexShrink: 0,
                  backgroundColor: bg,
                  border: '1px solid #DFD9D0',
                }}
              >
                {book.coverUrl ? (
                  <img
                    src={book.coverUrl}
                    alt={book.title}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : null}
              </div>
              <div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontFamily: 'JetBrainsMono_600SemiBold, monospace',
                      fontSize: 10,
                      padding: '3px 9px',
                      borderRadius: 999,
                      backgroundColor: isDone ? '#EAF4EE' : '#D7F0ED',
                      color: isDone ? '#1B5E37' : '#004340',
                    }}
                  >
                    {isDone ? (
                      <>
                        <Check size={10} color="#1B5E37" strokeWidth={2.5} />
                        COMPLETED
                      </>
                    ) : (
                      `CHAPTER ${book.currentChapter}`
                    )}
                  </span>
                  {isDone && book.rating ? (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontFamily: 'JetBrainsMono_600SemiBold, monospace',
                        fontSize: 10,
                        padding: '3px 9px',
                        borderRadius: 999,
                        backgroundColor: '#FBF1D6',
                        color: '#7C5300',
                      }}
                    >
                      <Star size={10} color="#7C5300" fill="#7C5300" />
                      {book.rating.toFixed(1)} / 5
                    </span>
                  ) : null}
                </div>
                <div
                  style={{
                    fontFamily: 'Fraunces_500Medium, Georgia, serif',
                    fontSize: 25,
                    color: '#172726',
                    lineHeight: 1.18,
                  }}
                >
                  {book.title}
                </div>
                <div style={{ fontSize: 13, color: '#67635C', marginTop: 2 }}>{book.author}</div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleCloseAnimated}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  border: 'none',
                  backgroundColor: '#005552',
                  color: '#FFFCF6',
                  borderRadius: 10,
                  padding: '8px 14px',
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <ArrowLeft size={14} color="#FFFCF6" strokeWidth={2.2} />
                Shelf
              </button>
            </div>
          </div>

          {/* Body */}
          <div style={{ padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Action Bar (Lucide icons only, concise labels, zero emojis) */}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenTalk(book);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  border: 'none',
                  backgroundColor: '#B84E1E',
                  color: '#FFFFFF',
                  borderRadius: 10,
                  padding: '9px 15px',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <Mic size={14} color="#FFFFFF" strokeWidth={2.2} />
                Talk
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPost(book);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  border: 'none',
                  backgroundColor: '#005552',
                  color: '#FFFCF6',
                  borderRadius: 10,
                  padding: '9px 15px',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <Sparkles size={14} color="#FFFCF6" strokeWidth={2.1} />
                {isDone ? 'Draft' : 'Review'}
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenRecap(book);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  border: '1px solid #DFD9D0',
                  backgroundColor: '#FFFDF9',
                  color: '#172726',
                  borderRadius: 10,
                  padding: '9px 14px',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <Headphones size={14} color="#172726" strokeWidth={2.1} />
                Recap
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLive(book);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  border: '1px solid #DFD9D0',
                  backgroundColor: isGuest ? '#F2ECE1' : '#D7F0ED',
                  color: isGuest ? '#67635C' : '#004340',
                  borderRadius: 10,
                  padding: '9px 14px',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {isGuest ? (
                  <Lock size={13} color="#67635C" strokeWidth={2.2} />
                ) : (
                  <AudioWaveform size={14} color="#004340" strokeWidth={2.2} />
                )}
                Live
              </button>
            </div>

            {/* Reread Bar (Completed books) */}
            {isDone && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                  backgroundColor: '#F6F0F4',
                  border: '1px solid rgba(156,105,139,0.32)',
                  borderRadius: 12,
                  padding: '12px 15px',
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13, color: '#172726' }}>Reread Mode</div>
                  <div style={{ fontSize: 12, color: '#67635C' }}>
                    Add notes for a second read.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRereadMode((v) => !v)}
                  style={{
                    border: 'none',
                    backgroundColor: rereadMode ? '#B84E1E' : '#005552',
                    color: '#FFFCF6',
                    borderRadius: 9,
                    padding: '8px 14px',
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    {rereadMode ? (
                      <>
                        <Check size={13} color="#FFFCF6" strokeWidth={2.4} />
                        Active
                      </>
                    ) : (
                      'Start'
                    )}
                  </span>
                </button>
              </div>
            )}

            {/* Quick Thought / Reread Composer */}
            {(!isDone || rereadMode) && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 9,
                  backgroundColor: '#FAF4EB',
                  border: '1px solid #DFD9D0',
                  borderRadius: 12,
                  padding: 14,
                }}
              >
                <div
                  style={{
                    fontFamily: 'JetBrainsMono_600SemiBold, monospace',
                    fontSize: 10,
                    letterSpacing: 0.8,
                    color: '#757069',
                    textTransform: 'uppercase',
                  }}
                >
                  {isDone ? 'Add New Reread Thought (2nd Pass)' : `Quick Thought · Chapter ${book.currentChapter}`}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {isDone && (
                    <select
                      value={selectedChapter}
                      onChange={(e) => setSelectedChapter(Number(e.target.value))}
                      style={{
                        padding: '9px 11px',
                        borderRadius: 9,
                        border: '1px solid #DFD9D0',
                        backgroundColor: '#FFFDF9',
                        color: '#172726',
                        fontSize: 13.5,
                      }}
                    >
                      {Array.from({ length: maxChapter }, (_, i) => (
                        <option key={i + 1} value={i + 1}>
                          Chapter {i + 1}
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    value={newThought}
                    onChange={(e) => setNewThought(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleSaveThought();
                    }}
                    placeholder={
                      isDone
                        ? 'Notice something new on your reread?'
                        : 'Log a quick thought for this chapter…'
                    }
                    style={{
                      flex: 1,
                      minWidth: 200,
                      padding: '9px 12px',
                      borderRadius: 9,
                      border: '1px solid #DFD9D0',
                      backgroundColor: '#FFFDF9',
                      color: '#172726',
                      fontSize: 14,
                    }}
                  />
                  <button
                    type="button"
                    disabled={savingThought || !newThought.trim()}
                    onClick={() => void handleSaveThought()}
                    style={{
                      border: 'none',
                      backgroundColor: newThought.trim() ? '#005552' : '#DFD9D0',
                      color: newThought.trim() ? '#FFFCF6' : '#757069',
                      borderRadius: 9,
                      padding: '9px 15px',
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: newThought.trim() ? 'pointer' : 'default',
                    }}
                  >
                    {savingThought ? 'Saving…' : 'Save Thought'}
                  </button>
                </div>
              </div>
            )}

            {/* Preserved Notes List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div
                style={{
                  fontFamily: 'JetBrainsMono_600SemiBold, monospace',
                  fontSize: 10,
                  letterSpacing: 0.9,
                  textTransform: 'uppercase',
                  color: '#757069',
                }}
              >
                Thoughts ({notes.length})
              </div>
              {notes.length === 0 ? (
                <div style={{ fontSize: 13.5, color: '#757069' }}>
                  No thoughts logged up to Chapter {book.currentChapter} yet.
                </div>
              ) : (
                notes.map((n) => (
                  <div
                    key={n.id}
                    style={{
                      backgroundColor: '#FFFDF9',
                      border: '1px solid #DFD9D0',
                      borderRadius: 12,
                      padding: '13px 15px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <span
                          style={{
                            fontFamily: 'JetBrainsMono_600SemiBold, monospace',
                            fontSize: 10,
                            padding: '2px 8px',
                            borderRadius: 999,
                            backgroundColor: '#D7F0ED',
                            color: '#004340',
                          }}
                        >
                          Ch. {n.chapter}
                        </span>
                        <span
                          style={{
                            fontFamily: 'JetBrainsMono_600SemiBold, monospace',
                            fontSize: 10,
                            padding: '2px 8px',
                            borderRadius: 999,
                            backgroundColor: n.tags.includes('REREAD') ? '#F2E8F0' : '#FBF1D6',
                            color: n.tags.includes('REREAD') ? '#6B3C5C' : '#7C5300',
                          }}
                        >
                          {n.tags[0] ?? 'THOUGHT'}
                        </span>
                      </div>
                      <span
                        style={{
                          fontFamily: 'JetBrainsMono_500Medium, monospace',
                          fontSize: 10,
                          color: '#757069',
                        }}
                      >
                        {n.timestampLabel}
                      </span>
                    </div>
                    <div
                      style={{
                        fontFamily: 'Fraunces_400Regular, Georgia, serif',
                        fontSize: 15.5,
                        lineHeight: 1.5,
                        color: '#172726',
                      }}
                    >
                      “{n.cleanedNote}”
                    </div>
                  </div>
                ))
              )}
            </div>

            {isGuest && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  flexWrap: 'wrap',
                  paddingTop: 10,
                  borderTop: '1px solid #DFD9D0',
                  fontSize: 12.5,
                  color: '#67635C',
                }}
              >
                <span>Guest mode · Sign in to save books.</span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onRequestLogin();
                  }}
                  style={{
                    border: 'none',
                    backgroundColor: 'transparent',
                    color: '#005552',
                    fontWeight: 600,
                    textDecoration: 'underline',
                    cursor: 'pointer',
                    fontSize: 12.5,
                  }}
                >
                  Sign In
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
