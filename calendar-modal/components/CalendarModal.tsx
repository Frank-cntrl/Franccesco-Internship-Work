'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';

export interface CalendarModalTheme {
  backdrop?: string;
  panel?: string;
  border?: string;
  title?: string;
  subtitle?: string;
  closeBtn?: string;
  loadingText?: string;
  errorText?: string;
  monthLabel?: string;
  dayOfWeekLabel?: string;
  navArrow?: string;
  dayAvailable?: string;
  dayUnavailable?: string;
  daySelected?: string;
  dayToday?: string;
  colLabel?: string;
  colLabelActive?: string;
  colDateBtn?: string;
  colDateBtnActive?: string;
  colArrow?: string;
  colArrowDisabled?: string;
  slot?: string;
  slotActive?: string;
  confirmText?: string;
  confirmBtn?: string;
}

export interface CalendarModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (dateLabel: string, timeLabel: string, dateKey: string, time24: string) => void;
  title?: string;
  subtitle?: string;
  apiUrl?: string;
  theme?: Partial<CalendarModalTheme>;
}

interface CalendarData {
  timeZone: string;
  timeZoneLabel: string;
  availableSlots: Record<string, string[]>;
}

type ResolvedTheme = Required<CalendarModalTheme>;

/* ═══════════════════════════════════════════════════════════════════════════
 * DEFAULT THEME — Dark theme out of the box.
 * Pass a `theme` prop to override any key. Your overrides are merged on top
 * of these defaults, so you only need to specify what you want to change.
 *
 * Example – light theme override:
 *   <CalendarModal theme={{
 *     backdrop: "bg-white/60 backdrop-blur-sm",
 *     panel: "bg-white border-gray-200",
 *     border: "border-gray-200",
 *     title: "text-gray-900",
 *     subtitle: "text-gray-500",
 *     monthLabel: "text-gray-900",
 *     dayOfWeekLabel: "text-gray-400",
 *     dayAvailable: "text-gray-700 hover:bg-gray-100",
 *     dayUnavailable: "text-gray-300",
 *     daySelected: "bg-blue-600 text-white font-bold",
 *     dayToday: "ring-1 ring-blue-400 text-gray-900",
 *     slot: "bg-gray-100 text-gray-600 border border-gray-200 hover:bg-gray-200 hover:text-gray-900",
 *     slotActive: "bg-blue-600 text-white",
 *     confirmBtn: "bg-blue-600 text-white hover:bg-blue-700",
 *   }} />
 * ═══════════════════════════════════════════════════════════════════════════ */
const DEFAULT_THEME: ResolvedTheme = {
  backdrop: 'bg-black/60 backdrop-blur-sm',
  panel: 'bg-zinc-900 border-zinc-800',
  border: 'border-zinc-800',
  title: 'text-white',
  subtitle: 'text-zinc-500',
  closeBtn: 'text-zinc-500 hover:text-white',
  loadingText: 'text-zinc-500',
  errorText: 'text-zinc-400',
  monthLabel: 'text-white',
  dayOfWeekLabel: 'text-zinc-600',
  navArrow: 'text-zinc-500 hover:text-white',
  dayAvailable: 'text-zinc-300 hover:bg-zinc-700',
  dayUnavailable: 'text-zinc-700',
  daySelected: 'bg-white text-black font-bold',
  dayToday: 'ring-1 ring-zinc-500 text-white',
  colLabel: 'text-zinc-500',
  colLabelActive: 'text-white',
  colDateBtn: 'text-zinc-400 hover:bg-zinc-800',
  colDateBtnActive: 'bg-white text-black',
  colArrow: 'text-zinc-400 hover:text-white',
  colArrowDisabled: 'text-zinc-800',
  slot: 'bg-zinc-800/80 text-zinc-400 border border-zinc-700/60 hover:bg-zinc-700 hover:text-white',
  slotActive: 'bg-white text-black',
  confirmText: 'text-zinc-400',
  confirmBtn: 'bg-white text-black hover:bg-zinc-200',
};

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const DAY_HEADERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_LABELS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

function toDateKey(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function formatTime(t: string): string {
  const [h, m] = t.split(':').map(Number);
  const suffix = h >= 12 ? 'pm' : 'am';
  return `${h % 12 || 12}:${String(m).padStart(2, '0')}${suffix}`;
}

function Chevron({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {direction === 'left' ? <path d="M10 12L6 8L10 4" /> : <path d="M6 4L10 8L6 12" />}
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M15 5L5 15" />
      <path d="M5 5L15 15" />
    </svg>
  );
}

export default function CalendarModal({
  open,
  onClose,
  onConfirm,
  title = 'Select an appointment time',
  subtitle,
  apiUrl = '/api/availability',
  theme: themeOverrides,
}: CalendarModalProps) {
  const t: ResolvedTheme = useMemo(
    () => ({ ...DEFAULT_THEME, ...themeOverrides }),
    [themeOverrides],
  );

  const today = useMemo(() => new Date(), []);
  const [viewMonth, setViewMonth] = useState({
    year: today.getFullYear(),
    month: today.getMonth(),
  });
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedTime, setSelectedTime] = useState<string | null>(null);
  const [colOffset, setColOffset] = useState(0);
  const [calendarData, setCalendarData] = useState<CalendarData | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCalendarData(null);
    setLoadError(false);
    setSelectedDate(null);
    setSelectedTime(null);
    setColOffset(0);

    fetch(apiUrl)
      .then(r => {
        if (!r.ok) throw new Error();
        return r.json();
      })
      .then((data: CalendarData) => {
        setCalendarData(data);
        const firstDate = Object.keys(data.availableSlots || {}).sort()[0];
        if (firstDate) setSelectedDate(firstDate);
      })
      .catch(() => setLoadError(true));
  }, [open, apiUrl]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const availDates = useMemo(
    () => Object.keys(calendarData?.availableSlots || {}).sort(),
    [calendarData],
  );
  const availSet = useMemo(() => new Set(availDates), [availDates]);
  const firstDow = new Date(viewMonth.year, viewMonth.month, 1).getDay();
  const daysInMonth = new Date(viewMonth.year, viewMonth.month + 1, 0).getDate();
  const visibleCols = availDates.slice(colOffset, colOffset + 3);

  const prevMonth = () =>
    setViewMonth(v =>
      v.month === 0 ? { year: v.year - 1, month: 11 } : { ...v, month: v.month - 1 },
    );
  const nextMonth = () =>
    setViewMonth(v =>
      v.month === 11 ? { year: v.year + 1, month: 0 } : { ...v, month: v.month + 1 },
    );

  const selectDate = useCallback(
    (day: number) => {
      const key = toDateKey(viewMonth.year, viewMonth.month, day);
      if (!availSet.has(key)) return;
      setSelectedDate(key);
      setSelectedTime(null);
      const idx = availDates.indexOf(key);
      if (idx !== -1) setColOffset(Math.max(0, Math.min(idx, availDates.length - 3)));
    },
    [viewMonth, availSet, availDates],
  );

  const handleConfirm = () => {
    if (!selectedDate || !selectedTime) return;
    const d = new Date(selectedDate + 'T12:00:00');
    const label = `${DAY_LABELS[d.getDay()]}, ${MONTH_NAMES[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
    onConfirm?.(label, formatTime(selectedTime), selectedDate, selectedTime);
  };

  if (!open) return null;

  const subtitleText =
    subtitle ?? (calendarData ? `15 min · ${calendarData.timeZoneLabel}` : '15 min');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className={`absolute inset-0 ${t.backdrop}`} onClick={onClose} />

      <div
        className={`relative w-full max-w-[640px] rounded-2xl border ${t.panel} shadow-2xl overflow-hidden animate-[fadeScale_0.2s_ease-out]`}
      >
        {/* Header */}
        <div className={`px-5 pt-5 pb-4 border-b ${t.border} flex items-start justify-between`}>
          <div>
            <h3 className={`${t.title} font-semibold text-base`}>{title}</h3>
            <p className={`${t.subtitle} text-xs mt-1`}>{subtitleText}</p>
          </div>
          <button
            onClick={onClose}
            className={`${t.closeBtn} p-1 -mr-1 -mt-1 transition-colors`}
            aria-label="Close"
          >
            <CloseIcon />
          </button>
        </div>

        {!calendarData && !loadError && (
          <div className="p-12 text-center">
            <p className={`${t.loadingText} text-sm animate-pulse`}>Loading availability…</p>
          </div>
        )}

        {loadError && (
          <div className="p-12 text-center">
            <p className={`${t.errorText} text-sm`}>
              Could not load availability. Please try again later.
            </p>
          </div>
        )}

        {calendarData && (
          <>
            <div className="flex flex-col md:flex-row">
              {/* Mini month */}
              <div
                className={`p-4 md:border-r border-b md:border-b-0 ${t.border} md:w-[260px] shrink-0`}
              >
                <div className="flex items-center justify-between mb-3">
                  <span className={`${t.monthLabel} text-sm font-medium`}>
                    {MONTH_NAMES[viewMonth.month]} {viewMonth.year}
                  </span>
                  <div className="flex gap-1">
                    <button
                      onClick={prevMonth}
                      className={`${t.navArrow} p-1 transition-colors`}
                    >
                      <Chevron direction="left" />
                    </button>
                    <button
                      onClick={nextMonth}
                      className={`${t.navArrow} p-1 transition-colors`}
                    >
                      <Chevron direction="right" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-7 mb-1">
                  {DAY_HEADERS.map((d, i) => (
                    <span
                      key={i}
                      className={`text-[11px] ${t.dayOfWeekLabel} font-medium text-center leading-8`}
                    >
                      {d}
                    </span>
                  ))}
                </div>

                <div className="grid grid-cols-7">
                  {Array.from({ length: firstDow }).map((_, i) => (
                    <div key={`pad-${i}`} className="h-8" />
                  ))}
                  {Array.from({ length: daysInMonth }, (_, i) => i + 1).map(d => {
                    const key = toDateKey(viewMonth.year, viewMonth.month, d);
                    const isToday =
                      viewMonth.year === today.getFullYear() &&
                      viewMonth.month === today.getMonth() &&
                      d === today.getDate();
                    const isAvail = availSet.has(key);
                    const isSel = key === selectedDate;

                    return (
                      <button
                        key={d}
                        onClick={() => selectDate(d)}
                        disabled={!isAvail}
                        className={[
                          'h-8 w-8 mx-auto rounded-full text-xs flex items-center justify-center transition-all',
                          isSel && t.daySelected,
                          isToday && !isSel && t.dayToday,
                          isAvail && !isSel && !isToday && `${t.dayAvailable} cursor-pointer`,
                          !isAvail && !isSel && `${t.dayUnavailable} cursor-default`,
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        {d}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Day columns + time slots */}
              <div className="flex-1 p-4 min-w-0 flex flex-col">
                <div className="flex items-start mb-1">
                  <button
                    onClick={() => setColOffset(o => Math.max(0, o - 1))}
                    disabled={colOffset === 0}
                    className={`p-1 mt-3 shrink-0 transition-colors ${colOffset > 0 ? t.colArrow : t.colArrowDisabled}`}
                  >
                    <Chevron direction="left" />
                  </button>

                  <div className="flex-1 flex gap-2">
                    {visibleCols.map(dateStr => {
                      const d = new Date(dateStr + 'T12:00:00');
                      const isSel = dateStr === selectedDate;
                      return (
                        <div key={dateStr} className="flex-1 flex flex-col items-center">
                          <span
                            className={`text-[11px] tracking-wide ${isSel ? t.colLabelActive : t.colLabel}`}
                          >
                            {DAY_LABELS[d.getDay()]}
                          </span>
                          <button
                            onClick={() => {
                              setSelectedDate(dateStr);
                              setSelectedTime(null);
                            }}
                            className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-semibold transition-colors ${isSel ? t.colDateBtnActive : t.colDateBtn}`}
                          >
                            {d.getDate()}
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  <button
                    onClick={() =>
                      setColOffset(o => Math.min(Math.max(availDates.length - 3, 0), o + 1))
                    }
                    disabled={colOffset >= availDates.length - 3}
                    className={`p-1 mt-3 shrink-0 transition-colors ${colOffset < availDates.length - 3 ? t.colArrow : t.colArrowDisabled}`}
                  >
                    <Chevron direction="right" />
                  </button>
                </div>

                <div className="flex gap-2 overflow-y-auto max-h-[260px] pl-6 pr-6">
                  {visibleCols.map(dateStr => {
                    const slots = calendarData.availableSlots[dateStr] || [];
                    return (
                      <div key={dateStr} className="flex-1 min-w-0 space-y-1.5">
                        {slots.map(st => {
                          const active = dateStr === selectedDate && st === selectedTime;
                          return (
                            <button
                              key={st}
                              onClick={() => {
                                setSelectedDate(dateStr);
                                setSelectedTime(st);
                              }}
                              className={`w-full py-2 rounded-lg text-xs font-medium transition-all ${active ? t.slotActive : t.slot}`}
                            >
                              {formatTime(st)}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {selectedTime && selectedDate && (
              <div
                className={`px-5 py-3 border-t ${t.border} flex items-center justify-between gap-4`}
              >
                <p className={`${t.confirmText} text-sm truncate`}>
                  {(() => {
                    const d = new Date(selectedDate + 'T12:00:00');
                    return `${DAY_LABELS[d.getDay()]}, ${MONTH_NAMES[d.getMonth()].slice(0, 3)} ${d.getDate()} at ${formatTime(selectedTime)} ET`;
                  })()}
                </p>
                <button
                  onClick={handleConfirm}
                  className={`shrink-0 ${t.confirmBtn} text-sm font-semibold px-5 py-2 rounded-lg transition-colors`}
                >
                  Confirm
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <style jsx global>{`
        @keyframes fadeScale {
          from {
            opacity: 0;
            transform: scale(0.96);
          }
          to {
            opacity: 1;
            transform: scale(1);
          }
        }
      `}</style>
    </div>
  );
}
