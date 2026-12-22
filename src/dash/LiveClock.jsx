// A live Nairobi clock for the dashboard top bar. It also shows where the
// school day is: the period now, or the next one and when it starts.
import { useEffect, useMemo, useState } from 'react';
import { useStore, allSubjects } from '../lib/store.jsx';
import { buildTimetable, defaultSeedFor, dayPosition } from '../lib/schedule.js';

const TIME_ZONE = 'Africa/Nairobi';
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const partsAt = (date) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value || '';
  const hour = Number(get('hour')) % 24;
  const minute = Number(get('minute'));
  const second = Number(get('second'));
  return {
    hour,
    minute,
    second,
    weekday: WEEKDAYS.indexOf(get('weekday')) + 1,
    dateLabel: `${get('weekday')} ${get('day')} ${get('month')}`,
    minutes: hour * 60 + minute,
  };
};

const pad = (n) => String(n).padStart(2, '0');
const clockText = (minutes) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

export default function LiveClock() {
  const { data, session } = useStore();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let timer = null;
    const start = () => {
      if (timer) return;
      setNow(new Date());
      timer = setInterval(() => setNow(new Date()), 1000);
    };
    const stop = () => {
      if (!timer) return;
      clearInterval(timer);
      timer = null;
    };
    const onVisibility = () => (document.hidden ? stop() : start());
    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const clock = useMemo(() => partsAt(now), [now]);

  // The same class and timetable the timetable page opens with.
  const cls =
    session?.learnerId
      ? data.learners.find((l) => l.id === session.learnerId)?.cls
      : data.learners[0]?.cls;
  const subjects = useMemo(() => allSubjects(data, cls), [data, cls]);
  const grid = useMemo(
    () => buildTimetable(subjects, defaultSeedFor(cls)),
    [subjects, cls],
  );

  const where = dayPosition(clock.minutes, clock.weekday);

  let slotText = '';
  let slotTitle = '';
  if (where.kind === 'weekend' || where.kind === 'after') {
    slotText = 'School day over';
  } else {
    const { slot, day } = where;
    const cell = grid[day]?.[slot.index];
    const label = slot.breakLabel || (cell && !cell.break ? cell.subject : `Period ${slot.number}`);
    const at = clockText(slot.start);
    if (where.kind === 'now') {
      slotText = `Now: ${label} · till ${clockText(slot.end)}`;
    } else if (where.kind === 'before') {
      slotText = `First: ${label} · ${at}`;
    } else {
      slotText = `Next: ${label} · ${at}`;
      if (where.wait <= 60) slotText += ` (in ${where.wait} min)`;
    }
    slotTitle = `${day} · period starts ${at}, ends ${clockText(slot.end)}`;
  }

  const time = `${pad(clock.hour)}:${pad(clock.minute)}`;

  return (
    <div className="live-clock" title={slotTitle || 'Nairobi time'}>
      <span className="lc-dot" aria-hidden="true" />
      <span className="lc-time" aria-label={`Nairobi time ${time}`}>
        <b>{time}</b>
        <i key={clock.second} className="tick">{pad(clock.second)}</i>
      </span>
      <span className="lc-meta">
        <span className="lc-date">
          {clock.dateLabel} · <abbr title="East Africa Time" style={{ textDecoration: 'none' }}>EAT</abbr>
        </span>
        <span className="lc-slot">{slotText}</span>
      </span>
    </div>
  );
}
