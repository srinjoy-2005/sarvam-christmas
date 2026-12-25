import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';

/**
 * Local MP3 recap & reply cache + temporary recording cleanup.
 * Uses data URIs on web fallback where Paths.cache is unavailable.
 */

function recapCacheFile(bookId: string, upToChapter: number): File {
  return new File(Paths.cache, `recap-${bookId}-ch${upToChapter}.mp3`);
}

export function getCachedRecapPath(bookId: string, upToChapter: number): string | null {
  if (Platform.OS === 'web') return null;
  try {
    const file = recapCacheFile(bookId, upToChapter);
    return file.exists ? file.uri : null;
  } catch {
    return null;
  }
}

export async function saveRecapAudioBase64(
  bookId: string,
  upToChapter: number,
  audioBase64: string
): Promise<string> {
  if (Platform.OS === 'web') {
    return `data:audio/mpeg;base64,${audioBase64}`;
  }
  const file = recapCacheFile(bookId, upToChapter);
  if (!file.exists) {
    file.create({ overwrite: true });
  }
  await file.write(audioBase64, { encoding: 'base64' });
  return file.uri;
}

export async function saveReplyAudioBase64(
  turnId: string,
  audioBase64: string
): Promise<string> {
  if (Platform.OS === 'web') {
    return `data:audio/mpeg;base64,${audioBase64}`;
  }
  const file = new File(Paths.cache, `reply-${turnId}.mp3`);
  if (!file.exists) {
    file.create({ overwrite: true });
  }
  await file.write(audioBase64, { encoding: 'base64' });
  return file.uri;
}

export function deleteTempRecording(uri: string | null | undefined): void {
  if (!uri || Platform.OS === 'web') return;
  try {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Best-effort cleanup only
  }
}
