import { useEffect, useState } from 'react';

/**
 * Whether the browser thinks it has a connection.
 *
 * `navigator.onLine` is optimistic — it reports true for a captive portal or a
 * connection that goes nowhere — so it's used to decide when to *try* a flush,
 * never as proof that a request will succeed.
 */
export function useOnlineStatus() {
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine !== false
  );

  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);

    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  return online;
}
