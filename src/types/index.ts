import type { TeactNode } from '../lib/teact/teact';
import type { VerificationTier } from './chat';

export * from './chat';

export type ThemeKey = 'light' | 'dark';
export type AnimationLevel = 0 | 1 | 2;
export type TextPart = TeactNode;

export interface IAnchorPosition {
  x: number;
  y: number;
}

export interface ApiPeer {
  id: string;
  title: string;
  avatarUrl?: string;
  verifiedBadge?: VerificationTier;
  isGroup?: boolean;
  isCommunity?: boolean;
  colorKey?: number;
}

export interface CustomPeer {
  isCustomPeer: true;
  titleKey?: string;
  title?: string;
  avatarIcon?: string;
  peerColorId?: number;
}

export interface ApiNotification {
  localId: string;
  message: string;
  title?: string;
  duration?: number;
  className?: string;
  isClosing?: boolean;
}
