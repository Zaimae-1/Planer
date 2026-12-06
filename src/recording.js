import { useEffect, useRef, useState } from 'react';
import { t } from './i18n.js';

function checkAudio(file) {
  if (!file.size) return Promise.resolve(false);
  const audio = new Audio();
  const url = URL.createObjectURL(file);
  return new Promise((resolve) => {
    const finish = (playable) => {
      clearTimeout(timeout);
      audio.oncanplay = null;
      audio.onerror = null;
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
      resolve(playable);
    };
    const timeout = setTimeout(() => finish(false), 3000);
    audio.preload = 'auto';
    audio.oncanplay = () => finish(true);
    audio.onerror = () => finish(false);
    audio.src = url;
  });
}

export function useRecording(onFile, onError) {
  const active = useRef(null);
  const pending = useRef(false);
  const mounted = useRef(false);
  const [started, setStarted] = useState(null);
  const [seconds, setSeconds] = useState(0);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const current = active.current;
      if (current) {
        current.cancelled = true;
        current.stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (!started) return;
    const timer = setInterval(() => {
      const elapsed = Math.floor((Date.now() - started) / 1000);
      setSeconds(elapsed);
      if (elapsed >= 300 && active.current?.recorder.state === 'recording') active.current.recorder.stop();
    }, 250);
    return () => clearInterval(timer);
  }, [started]);

  async function record() {
    if (pending.current || active.current) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      onError(t("Rekaman membutuhkan browser yang mendukung mikrofon dan koneksi HTTPS atau localhost.", "Recording requires microphone support and an HTTPS or localhost connection."));
      return;
    }
    pending.current = true;
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const mime = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const session = { recorder, stream, cancelled: false };
      const chunks = [];
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => {
        session.cancelled = true;
        if (mounted.current) onError(t("Rekaman gagal. Coba lagi.", "The recording failed. Try again."));
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        if (!mounted.current) {
          active.current = null;
          return;
        }
        setStarted(null);
        if (!session.cancelled) {
          setChecking(true);
          const type = recorder.mimeType || chunks[0]?.type || 'audio/webm';
          const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
          const file = new File(chunks, `${t('Pesan suara', 'Voice message')}.${ext}`, { type });
          const playable = await checkAudio(file);
          if (mounted.current) {
            if (playable) onFile(file);
            else onError(t('Rekaman tidak bisa diputar. Coba rekam ulang.', 'The recording could not play. Try recording again.'));
            setChecking(false);
          }
        }
        active.current = null;
      };
      recorder.start();
      active.current = session;
      setSeconds(0);
      setStarted(Date.now());
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      if (mounted.current) onError(t("Mikrofon belum bisa diakses. Periksa izin mikrofon di browser.", "The microphone is unavailable. Check your browser permissions."));
    } finally {
      pending.current = false;
    }
  }

  function stop(cancelled = false) {
    const session = active.current;
    if (!session || session.recorder.state === 'inactive') return;
    session.cancelled = cancelled;
    session.recorder.stop();
  }

  return { record, stop, recording: Boolean(started), checking, seconds };
}
