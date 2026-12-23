import { useEffect } from 'react';

export function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = title
      ? `${title} — Hilton.zw`
      : 'Hilton.zw — Learn the Markets. Understand the Trade.';
  }, [title]);
}
