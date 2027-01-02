import React, { forwardRef, useImperativeHandle } from 'react';

export interface GuestWalkthroughHandle {
  start: () => void;
}

export interface GuestWalkthroughProps {
  isGuest: boolean;
  ready: boolean;
  onPrepareShelf?: () => void;
}

/**
 * Native stub — interactive Driver.js spotlight tour is web-only.
 */
export const GuestWalkthrough = forwardRef<
  GuestWalkthroughHandle,
  GuestWalkthroughProps
>(function GuestWalkthrough(_props, ref) {
  useImperativeHandle(ref, () => ({
    start: () => {},
  }));
  return null;
});
