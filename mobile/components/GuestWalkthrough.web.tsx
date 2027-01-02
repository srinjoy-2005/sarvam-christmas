import { driver, type Driver, type DriveStep } from 'driver.js';
import 'driver.js/dist/driver.css';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { Pressable, Text, View } from 'react-native';

const TOUR_STORAGE_KEY = 'theia_guest_tour_done_v1';

export interface GuestWalkthroughHandle {
  start: () => void;
}

export interface GuestWalkthroughProps {
  isGuest: boolean;
  ready: boolean;
  onPrepareShelf?: () => void;
}

const TOUR_STEPS: DriveStep[] = [
  {
    element: '.study-spines-row, #tour-shelf-spines, .study-shelf-books',
    popover: {
      title: 'Your Reading Shelf',
      description:
        'Tap any hardcover spine once to preview it on the wall. Tap it a second time to open the book and flip through your chapter notes.',
      side: 'top',
      align: 'center',
    },
  },
  {
    element: '.study-projected-book, #tour-projected-cover, .study-cover-col',
    popover: {
      title: 'Open the Pages',
      description:
        'Click the projected cover to step inside the book, log quick thoughts, or draft a review strictly from your own notes.',
      side: 'right',
      align: 'center',
    },
  },
  {
    element: '.tour-book-actions, #tour-book-actions, .study-placard-col',
    popover: {
      title: 'Voice-First Companion',
      description:
        'Use Talk to record thoughts in English or Indian languages, Live for voice sessions, or Review to synthesize your notes.',
      side: 'bottom',
      align: 'start',
    },
  },
  {
    element: '.study-recap-card, #tour-audio-recap, .study-recap-col',
    popover: {
      title: 'Audio Recap',
      description:
        'Catch up in under a minute with a spoken recap built strictly from your past notes up to your current chapter.',
      side: 'left',
      align: 'center',
    },
  },
  {
    element: '.tour-view-switcher, #tour-view-switcher',
    popover: {
      title: 'Navigate Your Study',
      description:
        'Switch between active reads on Shelf, finished books on Wall, your Reading Memory, Ranks, and Profile from one clean bar.',
      side: 'bottom',
      align: 'end',
    },
  },
  {
    element: '.tour-add-book, #tour-add-book',
    popover: {
      title: 'Add Your Own Books',
      description:
        "You're exploring Guest Mode with pre-loaded classics. Sign in anytime to add your own books and unlock Live Voice.",
      side: 'bottom',
      align: 'end',
    },
  },
];

const FALLBACK_STEP: DriveStep = {
  popover: {
    title: 'Welcome to Theia',
    description:
      'Tap any spine on your shelf to preview it, tap again to open the book, or switch between Shelf, Wall, and Memory above.',
  },
};

function markTourDone() {
  try {
    window.sessionStorage.setItem(TOUR_STORAGE_KEY, '1');
  } catch {
    // Ignore storage restrictions
  }
}

function getAvailableSteps(): DriveStep[] {
  if (typeof document === 'undefined') return [];
  const resolved: DriveStep[] = [];
  for (const step of TOUR_STEPS) {
    if (typeof step.element !== 'string') continue;
    const nodes = document.querySelectorAll(step.element);
    let picked: Element | null = null;
    for (let i = nodes.length - 1; i >= 0; i--) {
      const el = nodes[i];
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      const style = window.getComputedStyle(el);
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        parseFloat(style.opacity || '1') <= 0
      ) {
        continue;
      }
      picked = el;
      break;
    }
    if (picked) {
      resolved.push({ ...step, element: picked });
    }
  }
  return resolved;
}

/**
 * Web-only Driver.js spotlight walkthrough for Guest Mode in the Study Room.
 * Prompts the guest user once per session with "Take a Quick Tour" or "Skip for now".
 * Uses a plain fixed overlay instead of RNW `<Modal>` to avoid focus-trap/portal
 * teardown races with Driver.js 1.14's top-layer `.driver-layer`.
 */
export const GuestWalkthrough = forwardRef<
  GuestWalkthroughHandle,
  GuestWalkthroughProps
>(function GuestWalkthrough({ isGuest, ready, onPrepareShelf }, ref) {
  const driverRef = useRef<Driver | null>(null);
  const promptTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const launchRafRef = useRef<number | null>(null);
  const launchRafInnerRef = useRef<number | null>(null);
  const unmountingRef = useRef(false);
  const [promptOpen, setPromptOpen] = useState(false);

  const launchTour = useCallback((attempt = 0) => {
    if (typeof window === 'undefined' || unmountingRef.current) return;
    const foundSteps = getAvailableSteps();
    if (foundSteps.length === 0 && attempt < 3) {
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      retryTimerRef.current = setTimeout(() => {
        retryTimerRef.current = null;
        launchTour(attempt + 1);
      }, 120);
      return;
    }
    const steps = foundSteps.length > 0 ? foundSteps : [FALLBACK_STEP];

    driverRef.current?.destroy();
    const instance = driver({
      showProgress: true,
      progressText: '{{current}} / {{total}}',
      animate: true,
      smoothScroll: true,
      allowClose: true,
      disableActiveInteraction: true,
      overlayClickBehavior: 'none',
      overlayColor: '#172726',
      overlayOpacity: 0.56,
      stagePadding: 10,
      stageRadius: 12,
      popoverClass: 'theia-driver-popover',
      nextBtnText: 'Next →',
      prevBtnText: '← Back',
      doneBtnText: 'Start Exploring',
      steps,
      onDestroyed: () => {
        if (!unmountingRef.current) {
          markTourDone();
        }
        if (driverRef.current === instance) {
          driverRef.current = null;
        }
      },
    });
    driverRef.current = instance;
    instance.drive();
  }, []);

  const handleSkip = useCallback(() => {
    markTourDone();
    setPromptOpen(false);
  }, []);

  const handleStartTour = useCallback(() => {
    markTourDone();
    setPromptOpen(false);
    onPrepareShelf?.();
    if (launchRafRef.current !== null) cancelAnimationFrame(launchRafRef.current);
    if (launchRafInnerRef.current !== null) cancelAnimationFrame(launchRafInnerRef.current);
    // Wait two animation frames so the fixed prompt overlay unmounts completely
    // before Driver.js mounts its `.driver-layer` top-layer overlay.
    launchRafRef.current = requestAnimationFrame(() => {
      launchRafRef.current = null;
      launchRafInnerRef.current = requestAnimationFrame(() => {
        launchRafInnerRef.current = null;
        launchTour();
      });
    });
  }, [launchTour, onPrepareShelf]);

  useImperativeHandle(
    ref,
    () => ({
      start: () => {
        handleStartTour();
      },
    }),
    [handleStartTour]
  );

  useEffect(() => {
    if (!isGuest || !ready || typeof window === 'undefined') return;

    let alreadyDone = false;
    try {
      alreadyDone = window.sessionStorage.getItem(TOUR_STORAGE_KEY) === '1';
    } catch {
      alreadyDone = false;
    }
    if (alreadyDone) return;

    promptTimerRef.current = setTimeout(() => {
      setPromptOpen(true);
    }, 350);

    return () => {
      if (promptTimerRef.current) {
        clearTimeout(promptTimerRef.current);
        promptTimerRef.current = null;
      }
    };
  }, [isGuest, ready]);

  useEffect(() => {
    unmountingRef.current = false;
    return () => {
      unmountingRef.current = true;
      if (promptTimerRef.current) {
        clearTimeout(promptTimerRef.current);
        promptTimerRef.current = null;
      }
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      if (launchRafRef.current !== null) {
        cancelAnimationFrame(launchRafRef.current);
        launchRafRef.current = null;
      }
      if (launchRafInnerRef.current !== null) {
        cancelAnimationFrame(launchRafInnerRef.current);
        launchRafInnerRef.current = null;
      }
      driverRef.current?.destroy();
      driverRef.current = null;
    };
  }, []);

  if (!promptOpen) return null;

  return (
    <View
      style={{
        position: 'fixed' as never,
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 9000,
        backgroundColor: 'rgba(23, 39, 38, 0.45)',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 20,
      }}
    >
      <Pressable
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
        }}
        onPress={handleSkip}
        accessibilityLabel="Skip tour"
      />
      <View
        className="w-full max-w-[420px] rounded-2xl border p-6 gap-4"
        style={{
          backgroundColor: '#FFFDF9',
          borderColor: '#DFD9D0',
          shadowColor: '#172726',
          shadowOpacity: 0.22,
          shadowRadius: 32,
          shadowOffset: { width: 0, height: 14 },
        }}
      >
        <View
          className="self-start px-2.5 py-1 rounded-full"
          style={{ backgroundColor: '#FBF1D6' }}
        >
          <Text
            className="font-mono-bold text-[10px] uppercase tracking-[0.8px]"
            style={{ color: '#172726' }}
          >
            Guest Mode
          </Text>
        </View>

        <View className="gap-1.5">
          <Text
            className="text-ink"
            style={{
              fontFamily: 'Fraunces_500Medium',
              fontSize: 22,
              lineHeight: 28,
            }}
          >
            Welcome to your Study
          </Text>
          <Text
            className="font-body text-[13.5px]"
            style={{ color: '#4A4741', lineHeight: 20 }}
          >
            Would you like a quick guided tour of the shelf, book opening, and audio recap?
          </Text>
        </View>

        <View className="flex-row items-center justify-end gap-2.5 pt-1">
          <Pressable
            onPress={handleSkip}
            accessibilityLabel="Skip for now"
            className="study-focusable rounded-lg border px-4 py-2.5"
            style={{
              backgroundColor: '#FAF4EB',
              borderColor: '#DFD9D0',
            }}
          >
            <Text
              className="font-label text-[12.5px]"
              style={{ color: '#172726' }}
            >
              Skip for now
            </Text>
          </Pressable>

          <Pressable
            onPress={handleStartTour}
            accessibilityLabel="Take a Quick Tour"
            className="study-focusable rounded-lg px-4 py-2.5"
            style={{ backgroundColor: '#005552' }}
          >
            <Text
              className="font-label text-[12.5px]"
              style={{ color: '#FAF4EB' }}
            >
              Take a Quick Tour
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
});
