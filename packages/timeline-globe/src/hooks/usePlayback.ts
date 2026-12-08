import { useEffect, useState } from "react";
import { loadFrame } from "../lib/frameCache";

/** How many frames ahead of the current one are downloaded. */
const PREFETCH_FRAME_COUNT = 6;

const DEFAULT_FRAMES_PER_SECOND = 3;

/**
 * Which frame is on screen, and whether the frames are playing.
 * Downloads the next frames in advance, so playback does not wait for the network.
 */
export function usePlayback(frameUrls: string[]) {
  const [frameIndex, setFrameIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [framesPerSecond, setFramesPerSecond] = useState(
    DEFAULT_FRAMES_PER_SECOND
  );

  // Other frames (another dataset, time step or period): back to the start, stopped.
  useEffect(() => {
    setFrameIndex(0);
    setIsPlaying(false);
  }, [frameUrls]);

  // The index can briefly be too high while the frames change.
  const lastIndex = Math.max(frameUrls.length - 1, 0);
  const currentFrameIndex = Math.min(frameIndex, lastIndex);

  // Download the next few frames.
  useEffect(() => {
    const lastPrefetchIndex = currentFrameIndex + PREFETCH_FRAME_COUNT;
    for (
      let index = currentFrameIndex;
      index <= lastPrefetchIndex && index < frameUrls.length;
      index++
    ) {
      loadFrame(frameUrls[index]).catch(() => {}); // a failed frame is skipped later
    }
  }, [currentFrameIndex, frameUrls]);

  // While playing, show the next frame after one frame's time has passed, but
  // only once it has arrived. A frame that cannot be loaded is skipped.
  useEffect(() => {
    if (!isPlaying || frameUrls.length < 2) {
      return;
    }

    let isStopped = false;
    const timer = setTimeout(async () => {
      const nextIndex = (currentFrameIndex + 1) % frameUrls.length;
      await loadFrame(frameUrls[nextIndex]).catch(() => {});
      if (!isStopped) {
        setFrameIndex(nextIndex);
      }
    }, 1000 / framesPerSecond);

    return () => {
      isStopped = true;
      clearTimeout(timer);
    };
  }, [isPlaying, currentFrameIndex, framesPerSecond, frameUrls]);

  return {
    currentFrameIndex,
    isPlaying,
    framesPerSecond,
    setFramesPerSecond,
    togglePlay: () => setIsPlaying((playing) => !playing),
    /** Jumps to a frame and stops playing. */
    seekToFrame: (index: number) => {
      setIsPlaying(false);
      setFrameIndex(index);
    },
  };
}
