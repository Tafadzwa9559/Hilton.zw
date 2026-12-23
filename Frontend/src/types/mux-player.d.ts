import type { DetailedHTMLProps, HTMLAttributes } from 'react';

export interface MuxPlayerElement extends HTMLElement {
  currentTime: number;
  playbackRate: number;
  paused: boolean;
  duration: number;
  playbackId?: string;
  tokens?: {
    playback?: string;
    thumbnail?: string;
    storyboard?: string;
  };
}

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'mux-player': DetailedHTMLProps<
        HTMLAttributes<MuxPlayerElement> & {
          'stream-type'?: string;
          'playback-id'?: string;
          'playback-token'?: string;
          'thumbnail-token'?: string;
          'storyboard-token'?: string;
          'start-time'?: number | string;
          'playback-rates'?: string;
          'accent-color'?: string;
          'primary-color'?: string;
          'secondary-color'?: string;
          'metadata-video-id'?: string;
          'metadata-video-title'?: string;
          preload?: string;
        },
        MuxPlayerElement
      >;
    }
  }
}
