import { useEffect } from '../lib/teact/teact';

interface HistoryBackOptions {
  isActive?: boolean;
  onBack?: NoneToVoidFunction;
  shouldBeReplaced?: boolean;
}

export default function useHistoryBack({ isActive, onBack }: HistoryBackOptions) {
  useEffect(() => {
    if (!isActive || !onBack) return undefined;

    const handlePopState = () => {
      onBack();
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isActive, onBack]);
}
