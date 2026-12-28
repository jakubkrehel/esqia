"use client";

import { useSyncExternalStore } from "react";
import Kbd from "@/components/ui/kbd";

const OTHER_PLATFORMS: Record<string, string> = { "⌘": "Ctrl", "⌥": "Alt" };

const subscribe = () => () => undefined;
const isApple = () => /Mac|iPhone|iPad/.test(navigator.userAgent);
const assumeApple = () => true;

export default function Keys({ keys }: { keys: string[] }) {
  const apple = useSyncExternalStore(subscribe, isApple, assumeApple);
  return keys.map((key) => (
    <Kbd key={key}>{apple ? key : (OTHER_PLATFORMS[key] ?? key)}</Kbd>
  ));
}
