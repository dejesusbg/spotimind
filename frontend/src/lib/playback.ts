import { type RefObject, useEffect, useState } from "react";

/** Playback position in seconds, refreshed about 8 times a second. The 3D view reads the audio element directly instead. */
export function usePlaybackTime(audioRef: RefObject<HTMLAudioElement | null>): number {
  const [time, setTime] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTime(audioRef.current?.currentTime ?? 0), 125);
    return () => window.clearInterval(id);
  }, [audioRef]);
  return time;
}
