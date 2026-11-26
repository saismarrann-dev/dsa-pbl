import { useCallback, useEffect, useRef, useState } from 'react';
import { request } from '../services/api.js';

export function useSimulation() {
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);
  const editing = useRef(false);

  const refresh = useCallback(async (signal) => {
    if (editing.current) return;
    const ticket = ++revision.current;
    try {
      const next = await request('/simulation/state', 'GET', undefined, signal);
      if (ticket === revision.current) { setState(next); setError(''); }
    } catch (problem) {
      if (!signal?.aborted && ticket === revision.current) setError(problem.message);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    refresh(controller.signal);
    return () => controller.abort();
  }, [refresh]);

  useEffect(() => {
    if (state?.status !== 'ACTIVE') return;
    const controller = new AbortController();
    let timer;
    async function poll() {
      await refresh(controller.signal);
      if (!controller.signal.aborted) timer = setTimeout(poll, 230);
    }
    timer = setTimeout(poll, 230);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [state?.status, refresh]);

  const mutate = useCallback(async (path, method = 'POST', body) => {
    if (editing.current) return false;
    editing.current = true;
    revision.current++;
    setBusy(true);
    setError('');
    try {
      setState(await request(path, method, body));
      return true;
    } catch (problem) {
      setError(problem.message);
      return false;
    } finally {
      editing.current = false;
      setBusy(false);
    }
  }, []);

  return { state, error, busy, mutate, refresh };
}
