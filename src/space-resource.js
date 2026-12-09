import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './ui.jsx';

export function useSpaceResource(path, space, interval = 0) {
  const request = useRef(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    if (!path) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const result = await api(path, 'GET', undefined, { space, signal: controller.signal });
      if (!controller.signal.aborted) {
        setData(result);
        setError('');
      }
    } catch (problem) {
      if (!controller.signal.aborted) {
        if (problem.status === 403 || problem.status === 404) setData(null);
        setError(problem.message);
      }
    } finally {
      if (request.current === controller) request.current = null;
    }
  }, [path, space]);

  useEffect(() => {
    reload();
    const timer = interval && setInterval(() => {
      if (!document.hidden && !request.current) reload();
    }, interval);
    return () => {
      clearInterval(timer);
      request.current?.abort();
    };
  }, [reload, interval]);

  return { data, setData, error, reload };
}
