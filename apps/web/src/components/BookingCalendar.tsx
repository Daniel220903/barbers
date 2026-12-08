import { useState } from 'react';

const weekdays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const monthLabel = new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayLabel = new Intl.DateTimeFormat('es-MX', { dateStyle: 'full', timeZone: 'UTC' });

export default function BookingCalendar({ today, selected, choose }: {
  today: string;
  selected: string;
  choose: (value: string) => void;
}) {
  const [month, setMonth] = useState((selected || today).slice(0, 7));
  const first = new Date(month + '-01T00:00:00Z');
  const year = first.getUTCFullYear();
  const index = first.getUTCMonth();
  const offset = (first.getUTCDay() + 6) % 7;
  const shortMonth = new Intl.DateTimeFormat('es-MX', { month: 'short', timeZone: 'UTC' });

  function move(step: number) {
    setMonth(new Date(Date.UTC(year, index + step, 1)).toISOString().slice(0, 7));
  }

  return <div className="booking-calendar" aria-label="Calendario de citas">
    <div className="calendar-heading">
      <button type="button" className="calendar-nav" aria-label="Mes anterior"
        disabled={month <= today.slice(0, 7)} onClick={() => move(-1)}>‹</button>
      <strong aria-live="polite">{monthLabel.format(first)}</strong>
      <button type="button" className="calendar-nav" aria-label="Mes siguiente" onClick={() => move(1)}>›</button>
    </div>
    <div className="calendar-days">
      {weekdays.map(day => <span className="calendar-weekday" key={day} aria-hidden="true">{day}</span>)}
      {Array.from({ length: 42 }, (_, i) => {
        const day = new Date(Date.UTC(year, index, i + 1 - offset));
        const value = day.toISOString().slice(0, 10);
        const adjacent = day.getUTCMonth() !== index;
        return <button key={value} type="button" className={adjacent ? 'calendar-day adjacent-day' : 'calendar-day'}
          disabled={value < today} aria-label={dayLabel.format(day)} aria-pressed={selected === value}
          aria-current={value === today ? 'date' : undefined} onClick={() => { setMonth(value.slice(0, 7)); choose(value); }}>
          <span>{day.getUTCDate()}</span>{adjacent && <small aria-hidden="true">{shortMonth.format(day)}</small>}
        </button>;
      })}
    </div>
  </div>;
}

