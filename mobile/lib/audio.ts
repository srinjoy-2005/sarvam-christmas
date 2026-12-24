/**
 * Audio recording (expo-audio) & local MP3 recap cache (expo-file-system) stub.
 * Raw voice recordings are deleted after saaras:v4 transcription succeeds (M2).
 * Bulbul MP3 recaps are cached locally and regenerated on demand (M4).
 */

export async function getCachedRecapPath(bookId: string, upToChapter: number): Promise<string | null> {
  void bookId;
  void upToChapter;
  return null;
}
