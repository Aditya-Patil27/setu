'use client';

import { useEffect, useRef, useState } from 'react';

interface Ev {
  n: number;
  subject: string;
  payload: unknown;
  at: string;
}
type State = 'connecting' | 'live' | 'down';

const MAX = 200;

export function EventFeed() {
  const [events, setEvents] = useState<Ev[]>([]);
  const [state, setState] = useState<State>('connecting');
  const [message, setMessage] = useState<string>();
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const counter = useRef(0);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    const es = new EventSource('/api/events');
    es.addEventListener('status', (e) => {
      const data = JSON.parse((e as MessageEvent).data) as { state: State; message?: string };
      setState(data.state);
      setMessage(data.message);
    });
    es.addEventListener('event', (e) => {
      if (pausedRef.current) return;
      const data = JSON.parse((e as MessageEvent).data) as Omit<Ev, 'n'>;
      counter.current += 1;
      setEvents((prev) => [{ ...data, n: counter.current }, ...prev].slice(0, MAX));
    });
    // EventSource reconnects on its own; this only tells the user meanwhile.
    es.onerror = () => {
      setState('down');
      setMessage('The dashboard server is not responding. Reconnecting…');
    };
    return () => es.close();
  }, []);

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>
          <span
            className={`dot ${state === 'live' ? 'good live' : state === 'down' ? 'bad' : ''}`}
          />
          {state === 'live'
            ? 'Listening on setu.>'
            : state === 'down'
              ? 'Disconnected'
              : 'Connecting…'}
        </h2>
        <span className="actions">
          <span className="footnote">
            {events.length} shown{paused ? ' · paused' : ''}
          </span>
          <button
            type="button"
            className="btn small"
            aria-pressed={paused}
            onClick={() => setPaused((p) => !p)}
          >
            {paused ? 'Resume' : 'Pause'}
          </button>
          <button
            type="button"
            className="btn small"
            disabled={events.length === 0}
            onClick={() => setEvents([])}
          >
            Clear
          </button>
        </span>
      </div>

      {state === 'down' ? (
        <div className="notice warn" role="status">
          <strong>Event stream unavailable</strong>
          <p>{message ?? 'NATS is not reachable.'}</p>
        </div>
      ) : null}

      {events.length === 0 ? (
        <div className="empty">
          <strong>{state === 'live' ? 'Waiting for events' : 'No events yet'}</strong>
          <p>
            {state === 'live'
              ? 'Grant or revoke a consent, or upload an object, and it appears here instantly.'
              : 'Events appear here as soon as the stream connects.'}
          </p>
        </div>
      ) : (
        <div className="feed" aria-live="off">
          {events.map((ev) => (
            <div className="feed-row" key={ev.n}>
              <time className="feed-time" dateTime={ev.at}>
                {new Date(ev.at).toLocaleTimeString('en-GB')}
              </time>
              <span className="feed-subject">{ev.subject}</span>
              <span className="feed-payload">
                {typeof ev.payload === 'string' ? ev.payload : JSON.stringify(ev.payload)}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
