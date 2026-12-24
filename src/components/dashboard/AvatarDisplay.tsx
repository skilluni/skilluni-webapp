"use client";

import Image from "next/image";
import { useSyncExternalStore } from "react";
import type { AvatarId } from "../../lib/avatars";

const motionKey = "skilluni.avatarMotion";
let motionOverride: boolean | undefined;

function subscribe(listener: () => void) {
  window.addEventListener(motionKey, listener);
  return () => window.removeEventListener(motionKey, listener);
}

function motionEnabled() {
  if (motionOverride !== undefined) return motionOverride;
  try {
    return localStorage.getItem(motionKey) !== "off";
  } catch {
    return true;
  }
}

function useAvatarMotion() {
  return useSyncExternalStore(subscribe, motionEnabled, () => false);
}

export function AvatarMotionToggle() {
  const enabled = useAvatarMotion();
  return (
    <label className="flex items-center gap-2 text-caption text-ink-muted cursor-pointer motion-reduce:hidden">
      <input
        type="checkbox"
        checked={enabled}
        className="size-4 accent-white"
        onChange={({ target }) => {
          motionOverride = target.checked;
          try {
            localStorage.setItem(motionKey, target.checked ? "on" : "off");
          } catch {
            // Keep the setting for this session if storage is unavailable.
          }
          window.dispatchEvent(new Event(motionKey));
        }}
      />
      Animate avatars
    </label>
  );
}

type AvatarDisplayProps = {
  avatarId: AvatarId;
  size: number;
  animate?: boolean;
};

export default function AvatarDisplay({ avatarId, size, animate = true }: AvatarDisplayProps) {
  const motion = useAvatarMotion();
  const base = `/avatars/${avatarId}`;
  return (
    <picture className="block shrink-0 max-w-full" style={{ width: size }}>
      <source media="(prefers-reduced-motion: reduce)" srcSet={`${base}.png`} />
      <Image
        unoptimized
        loading={animate ? "eager" : "lazy"}
        src={`${base}.${animate && motion ? "svg" : "png"}`}
        alt=""
        width={size}
        height={size}
        className="block w-full h-auto rounded-full"
      />
    </picture>
  );
}
