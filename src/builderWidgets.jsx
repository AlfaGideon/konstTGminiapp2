import React, { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw, Timer as TimerIcon } from 'lucide-react';

function loadTimerState(storageKey, mode, durationSeconds) {
  const initial = mode === 'countdown'
    ? { mode, status: 'idle', remaining: durationSeconds, deadline: null }
    : { mode, status: 'idle', elapsedMs: 0, startedAt: null };
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (!saved || saved.mode !== mode || !['idle', 'running', 'paused', 'finished'].includes(saved.status)) return initial;
    if (mode === 'countdown') {
      const deadline = Number(saved.deadline);
      const remaining = Math.max(0, Math.min(86_400, Math.floor(Number(saved.remaining) || 0)));
      if (saved.status === 'running' && Number.isFinite(deadline)) {
        return deadline <= Date.now()
          ? { mode, status: 'finished', remaining: 0, deadline: null }
          : { mode, status: 'running', remaining, deadline };
      }
      return { mode, status: saved.status === 'finished' ? 'finished' : saved.status, remaining: saved.status === 'finished' ? 0 : remaining || durationSeconds, deadline: null };
    }
    const elapsedMs = Math.max(0, Math.min(86_400_000, Number(saved.elapsedMs) || 0));
    const startedAt = Number(saved.startedAt);
    if (saved.status === 'running' && Number.isFinite(startedAt) && startedAt > 0) return { mode, status: 'running', elapsedMs, startedAt };
    return { mode, status: saved.status === 'finished' ? 'finished' : saved.status, elapsedMs, startedAt: null };
  } catch {
    return initial;
  }
}

function formatTimer(seconds) {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const remainder = safe % 60;
  return hours > 0
    ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

export function TimerWidget({ widget }) {
  const props = widget.props || {};
  const hasDuration = props.durationSeconds !== undefined || props.seconds !== undefined || props.duration !== undefined;
  const mode = props.mode === 'countdown' || (!props.mode && hasDuration) ? 'countdown' : 'stopwatch';
  const durationValue = Number(props.durationSeconds ?? props.seconds ?? props.duration ?? 60);
  const durationSeconds = Number.isFinite(durationValue) ? Math.max(1, Math.min(86_400, Math.floor(durationValue))) : 60;
  const storageKey = `sborka.timer.${widget.id}`;
  const [timer, setTimer] = useState(() => loadTimerState(storageKey, mode, durationSeconds));
  const [now, setNow] = useState(Date.now());
  const titleValue = typeof props.title === 'string' ? props.title : props.label;
  const title = typeof titleValue === 'string' && titleValue.trim() ? titleValue.trim().slice(0, 120) : mode === 'countdown' ? 'Таймер' : 'Секундомер';

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, []);
  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(timer)); } catch {}
  }, [storageKey, timer]);
  useEffect(() => {
    if (mode === 'countdown' && timer.status === 'running' && Number(timer.deadline) <= now) {
      setTimer(current => current.status === 'running' && Number(current.deadline) <= Date.now()
        ? { mode, status: 'finished', remaining: 0, deadline: null }
        : current);
    }
  }, [mode, now, timer.status, timer.deadline]);

  const remainingSeconds = mode === 'countdown'
    ? timer.status === 'running' ? Math.max(0, Math.ceil((Number(timer.deadline) - now) / 1000)) : timer.remaining
    : 0;
  const elapsedMs = mode === 'stopwatch'
    ? timer.elapsedMs + (timer.status === 'running' && timer.startedAt ? Math.max(0, now - timer.startedAt) : 0)
    : 0;
  const shownTime = mode === 'countdown' ? remainingSeconds : Math.floor(elapsedMs / 1000);

  function start() {
    const stamp = Date.now();
    setTimer(current => {
      if (current.status === 'running' || current.status === 'finished') return current;
      if (mode === 'countdown') {
        const remaining = current.status === 'idle' ? durationSeconds : current.remaining;
        return remaining > 0 ? { mode, status: 'running', remaining, deadline: stamp + remaining * 1000 } : { mode, status: 'finished', remaining: 0, deadline: null };
      }
      return { mode, status: 'running', elapsedMs: current.elapsedMs, startedAt: stamp };
    });
  }
  function pause() {
    const stamp = Date.now();
    setTimer(current => {
      if (current.status !== 'running') return current;
      if (mode === 'countdown') {
        const remaining = Math.max(0, Math.ceil((Number(current.deadline) - stamp) / 1000));
        return remaining === 0 ? { mode, status: 'finished', remaining: 0, deadline: null } : { mode, status: 'paused', remaining, deadline: null };
      }
      return { mode, status: 'paused', elapsedMs: current.elapsedMs + Math.max(0, stamp - current.startedAt), startedAt: null };
    });
  }
  function reset() {
    setTimer(mode === 'countdown'
      ? { mode, status: 'idle', remaining: durationSeconds, deadline: null }
      : { mode, status: 'idle', elapsedMs: 0, startedAt: null });
  }

  return <section className={`builder-widget timer-widget ${timer.status === 'finished' ? 'is-finished' : ''}`} aria-label={title}>
    <div className="timer-widget-heading"><span className="timer-widget-icon"><TimerIcon size={15}/></span><div><b>{title}</b><small>{mode === 'countdown' ? 'Обратный отсчёт' : 'Секундомер'}</small></div></div>
    <div className="timer-widget-readout" aria-live="polite">{timer.status === 'finished' && mode === 'countdown' ? 'Время вышло' : formatTimer(shownTime)}</div>
    <div className="timer-widget-controls">
      {timer.status === 'running'
        ? <button type="button" onClick={pause}><Pause size={13}/> Пауза</button>
        : <button type="button" onClick={start} disabled={timer.status === 'finished'}><Play size={13}/> {timer.status === 'paused' ? 'Продолжить' : 'Старт'}</button>}
      <button type="button" className="timer-reset" onClick={reset}><RotateCcw size={13}/> Сброс</button>
    </div>
  </section>;
}

function textProp(props, key, fallback = '') {
  return typeof props?.[key] === 'string' ? props[key].slice(0, 2000) : fallback;
}

export function SafeBuilderWidget({ widget }) {
  const props = widget.props || {};
  switch (String(widget.type || '').toLowerCase()) {
    case 'timer':
      return <TimerWidget widget={widget}/>;
    case 'text':
      return <div className="builder-widget simple-text-widget">{textProp(props, 'text', textProp(props, 'content'))}</div>;
    case 'badge':
      return <div className="builder-widget badge-widget">{textProp(props, 'label', textProp(props, 'text', widget.id))}</div>;
    case 'notice':
    case 'callout':
    case 'card':
      return <aside className="builder-widget notice-widget"><b>{textProp(props, 'title', 'Заметка')}</b><p>{textProp(props, 'text', textProp(props, 'content'))}</p></aside>;
    default:
      return null;
  }
}

export function BuilderWidgetSlot({ widgets = [], slot }) {
  const contents = widgets.filter(widget => widget?.slot === slot);
  if (!contents.length) return null;
  return <div className={`builder-widget-slot builder-widget-slot-${slot}`} data-widget-slot={slot}>
    {contents.map(widget => <SafeBuilderWidget key={`${widget.id}:${widget.type}:${widget.props?.mode || ''}`} widget={widget}/>)}
  </div>;
}
