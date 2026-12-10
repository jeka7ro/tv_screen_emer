import React, { useState, useMemo } from 'react';
import {
    format,
    startOfWeek,
    endOfWeek,
    startOfMonth,
    endOfMonth,
    eachDayOfInterval,
    isSameDay,
    isSameMonth,
    addWeeks,
    subWeeks,
    addMonths,
    subMonths,
    parse,
    isWithinInterval
} from 'date-fns';
import { ro } from 'date-fns/locale';
import {
    Calendar as CalendarIcon,
    ChevronLeft,
    ChevronRight,
    ChevronDown,
    ChevronUp,
    Clock,
    PlaySquare
} from 'lucide-react';

export const EventsCalendar = ({
    playlists = [],
    happyHours = [],
    loading = false,
    defaultView = 'week',
    defaultCollapsed = true,
    onEventClick = () => { }
}) => {
    const [currentDate, setCurrentDate] = useState(new Date());
    const [calendarView, setCalendarView] = useState(defaultView);
    const [isExpanded, setIsExpanded] = useState(!defaultCollapsed);

    const calculateEffectiveHours = (playlist, dayDate) => {
        if (!playlist.is_scheduled || !playlist.start_at) return null;

        const startLimit = new Date(dayDate);
        startLimit.setHours(10, 0, 0, 0);
        const endLimit = new Date(dayDate);
        endLimit.setHours(22, 0, 0, 0);

        const pStart = new Date(playlist.start_at);
        const pEnd = playlist.end_at ? new Date(playlist.end_at) : endLimit;

        const effectiveStart = new Date(Math.max(pStart.getTime(), startLimit.getTime()));
        const effectiveEnd = new Date(Math.min(pEnd.getTime(), endLimit.getTime()));

        if (effectiveStart >= effectiveEnd) return null;

        const durationMs = effectiveEnd - effectiveStart;
        const hours = (durationMs / (1000 * 60 * 60)).toFixed(1);

        return {
            start: format(effectiveStart, 'HH:mm'),
            end: format(effectiveEnd, 'HH:mm'),
            hours: parseFloat(hours).toString() + 'h'
        };
    };

    const getEventsForDay = (day) => {
        // 1. Filter Playlists
        const dayStart = new Date(day);
        dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(day);
        dayEnd.setHours(23, 59, 59, 999);

        const playlistEvents = playlists
            .filter(p => {
                if (!p.is_scheduled || !p.start_at) return false;
                const start = new Date(p.start_at);
                const end = p.end_at ? new Date(p.end_at) : null;
                return start <= dayEnd && (!end || end >= dayStart);
            })
            .map(p => ({
                id: `p-${p.id}`,
                type: 'playlist',
                name: p.name,
                color: p.color || '#EF4444',
                brand: p.brand,
                startTime: format(new Date(p.start_at), 'HH:mm'),
                endTime: p.end_at ? format(new Date(p.end_at), 'HH:mm') : '22:00',
                original: p,
                hours: calculateEffectiveHours(p, day)?.hours
            }));

        // 2. Filter Happy Hours (Recurring)
        const dayOfWeek = day.getDay() === 0 ? 7 : day.getDay(); // 1=Mon, 7=Sun
        const happyHourEvents = happyHours
            .filter(h => h.active && (h.days_of_week || []).includes(dayOfWeek))
            .map(h => ({
                id: `h-${h.id}`,
                type: 'happy_hour',
                name: `HH: ${h.name}`,
                color: '#F97316', // Orange for Happy Hour
                startTime: h.start_time.substring(0, 5),
                endTime: h.end_time.substring(0, 5),
                original: h,
                hours: '' // Optional logic for duration calculation
            }));

        return [...playlistEvents, ...happyHourEvents].sort((a, b) => a.startTime.localeCompare(b.startTime));
    };

    if (loading) {
        return (
            <div className="bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl rounded-3xl shadow-sm border border-slate-200/80 dark:border-slate-700/80 px-4 py-3 mb-4 flex items-center gap-3">
                <div className="w-8 h-8 bg-brand-50 dark:bg-brand-950/50 rounded-2xl flex items-center justify-center shrink-0">
                    <CalendarIcon className="w-4 h-4 text-brand-600 animate-pulse" />
                </div>
                <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium">Se încarcă calendarul...</span>
            </div>
        );
    }

    const isToday = (day) => isSameDay(day, new Date());
    const todayEventsCount = getEventsForDay(new Date()).length;
    const rangeLabel = calendarView === 'week'
        ? `${format(startOfWeek(currentDate, { weekStartsOn: 1 }), 'd MMM', { locale: ro })} - ${format(endOfWeek(currentDate, { weekStartsOn: 1 }), 'd MMM yyyy', { locale: ro })}`
        : calendarView === 'month'
            ? format(currentDate, 'MMMM yyyy', { locale: ro })
            : format(currentDate, 'EEEE, d MMMM', { locale: ro });

    if (!isExpanded) {
        return (
            <button
                type="button"
                data-testid="events-calendar-collapsed"
                onClick={() => setIsExpanded(true)}
                aria-expanded={false}
                className="w-full text-left bg-white/90 dark:bg-slate-900/90 hover:bg-white dark:hover:bg-slate-900 backdrop-blur-xl rounded-3xl shadow-sm border border-slate-200/80 dark:border-slate-700/80 px-4 py-3 mb-4 flex items-center justify-between gap-3 transition-colors group"
            >
                <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 bg-brand-50 dark:bg-brand-950/50 rounded-2xl flex items-center justify-center shrink-0">
                        <CalendarIcon className="w-4 h-4 text-brand-600 dark:text-brand-400" />
                    </div>
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-800 dark:text-slate-100 tracking-tight">
                                Calendar Programări
                            </span>
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 capitalize tabular-nums">
                                {rangeLabel}
                            </span>
                            {todayEventsCount > 0 && (
                                <span className="text-[10px] font-bold tabular-nums px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                                    {todayEventsCount} azi
                                </span>
                            )}
                        </div>
                    </div>
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100/90 dark:bg-slate-800/90 text-xs font-semibold text-slate-600 dark:text-slate-300 group-hover:bg-brand-50 group-hover:text-brand-600 dark:group-hover:bg-brand-950/50 dark:group-hover:text-brand-400 transition-colors shrink-0">
                    <span>Deschide</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                </span>
            </button>
        );
    }

    return (
        <div
            data-testid="events-calendar-expanded"
            className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl rounded-3xl shadow-sm border border-slate-200/80 dark:border-slate-700/80 p-4 mb-4 relative overflow-hidden"
        >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
                <div className="flex items-center gap-3 sm:gap-4">
                    <div className="p-2.5 sm:p-3 bg-brand-50 dark:bg-brand-950/50 rounded-2xl shrink-0">
                        <CalendarIcon className="w-5 h-5 text-brand-600 dark:text-brand-400" />
                    </div>
                    <div className="min-w-0">
                        <h3 className="text-lg sm:text-xl font-bold text-slate-800 dark:text-slate-200 capitalize tracking-tight leading-none mb-1.5 tabular-nums truncate">
                            {rangeLabel}
                        </h3>
                        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider bg-slate-100/80 dark:bg-slate-800/80 px-2.5 py-0.5 rounded-full">
                                {calendarView === 'week' ? 'Program Săptămânal' : calendarView === 'month' ? 'Prezentare Lunară' : 'Program Zilnic'}
                            </span>
                            <div className="flex bg-slate-100 dark:bg-slate-800 rounded-full p-1">
                                {['week', 'month', 'day'].map(view => (
                                    <button
                                        key={view}
                                        type="button"
                                        onClick={() => setCalendarView(view)}
                                        className={`px-3 py-1 text-[10px] font-bold uppercase tracking-wider rounded-full transition-colors ${calendarView === view ? 'bg-white dark:bg-slate-900 text-brand-600 shadow-sm' : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'}`}
                                    >
                                        {view === 'week' ? 'Săpt' : view === 'month' ? 'Lună' : 'Zi'}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-2 self-start md:self-auto">
                    <div className="flex items-center bg-slate-100/80 dark:bg-slate-800/80 p-1 rounded-full border border-slate-200/70 dark:border-slate-700/70 shadow-sm">
                        <button
                            type="button"
                            aria-label="Perioada anterioară"
                            onClick={() => setCurrentDate(curr => {
                                if (calendarView === 'week') return subWeeks(curr, 1);
                                if (calendarView === 'month') return subMonths(curr, 1);
                                const prev = new Date(curr);
                                prev.setDate(prev.getDate() - 1);
                                return prev;
                            })}
                            className="p-2 hover:bg-white dark:hover:bg-slate-900 rounded-full transition-colors text-slate-500 dark:text-slate-400 hover:text-brand-600"
                        >
                            <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                            type="button"
                            onClick={() => setCurrentDate(new Date())}
                            className="px-4 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-brand-600 transition-colors uppercase tracking-wider"
                        >
                            Azi
                        </button>
                        <button
                            type="button"
                            aria-label="Perioada următoare"
                            onClick={() => setCurrentDate(curr => {
                                if (calendarView === 'week') return addWeeks(curr, 1);
                                if (calendarView === 'month') return addMonths(curr, 1);
                                const next = new Date(curr);
                                next.setDate(next.getDate() + 1);
                                return next;
                            })}
                            className="p-2 hover:bg-white dark:hover:bg-slate-900 rounded-full transition-colors text-slate-500 dark:text-slate-400 hover:text-brand-600"
                        >
                            <ChevronRight className="w-4 h-4" />
                        </button>
                    </div>
                    <button
                        type="button"
                        data-testid="events-calendar-collapse-btn"
                        aria-label="Restrânge calendarul"
                        aria-expanded={true}
                        onClick={() => setIsExpanded(false)}
                        title="Restrânge calendarul"
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-slate-100/90 dark:bg-slate-800/90 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 transition-colors"
                    >
                        <span>Restrânge</span>
                        <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                </div>
            </div>

            {calendarView === 'week' ? (
                <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700 mt-2">
                <div className="grid grid-cols-7 gap-px bg-slate-200 dark:bg-slate-700 min-w-[680px]">
                    {eachDayOfInterval({
                        start: startOfWeek(currentDate, { weekStartsOn: 1 }),
                        end: endOfWeek(currentDate, { weekStartsOn: 1 })
                    }).map((day, idx) => {
                        const dayEvents = getEventsForDay(day);
                        const isDayToday = isToday(day);

                        return (
                            <div key={idx} className={`bg-white dark:bg-slate-900 min-h-[160px] p-2 flex flex-col gap-2 transition-colors ${isDayToday ? 'bg-brand-50/20 dark:bg-brand-950/30' : ''}`} onClick={() => { setCurrentDate(day); setCalendarView('day'); }}>
                                <div className={`text-center mb-1 p-2 rounded-2xl border ${isDayToday ? 'bg-brand-50 dark:bg-brand-950/60 border-brand-100 dark:border-brand-800/60' : 'bg-slate-50 dark:bg-slate-800/50 border-slate-100 dark:border-slate-800'}`}>
                                    <div className="text-[10px] font-black uppercase tracking-widest text-slate-400">{format(day, 'EEE', { locale: ro })}</div>
                                    <div className={`text-lg font-black ${isDayToday ? 'text-brand-600 dark:text-brand-400' : 'text-slate-800 dark:text-slate-200'}`}>{format(day, 'd')}</div>
                                </div>

                                <div className="space-y-1.5 flex-1 overflow-y-auto max-h-[220px] scrollbar-hide pr-1">
                                    {dayEvents.map(event => (
                                        <div key={event.id}
                                            className="rounded-2xl p-2 transition-all cursor-pointer group border shadow-sm hover:shadow-md"
                                            style={{
                                                backgroundColor: `${event.color}10`,
                                                borderColor: `${event.color}30`,
                                                borderLeftWidth: '4px',
                                                borderLeftColor: event.color
                                            }}
                                            onClick={(e) => { e.stopPropagation(); onEventClick(event); }}>
                                            <div className="flex items-center gap-2 mb-1">
                                                <span className="text-[10px] font-black truncate flex-1 uppercase tracking-tight" style={{ color: event.color }}>{event.name}</span>
                                            </div>
                                            <div className="flex justify-between items-center mt-1">
                                                <div className="flex items-center gap-1 text-[9px] font-bold opacity-60">
                                                    <Clock className="w-2.5 h-2.5" />
                                                    <span>{event.startTime}-{event.endTime}</span>
                                                </div>
                                                {event.hours && <span className="text-[9px] font-black bg-white dark:bg-slate-900 rounded px-1 shadow-sm" style={{ color: event.color }}>{event.hours}</span>}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        );
                    })}
                </div>
                </div>
            ) : calendarView === 'month' ? (
                <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700 mt-2">
                <div className="grid grid-cols-7 gap-px bg-slate-200 dark:bg-slate-700 min-w-[680px]">
                    {['Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă', 'Duminică'].map(day => (
                        <div key={day} className="bg-slate-50 dark:bg-slate-800/50 p-3 text-center text-[10px] font-black uppercase text-slate-400 tracking-widest border-b border-slate-200 dark:border-slate-700">
                            {day}
                        </div>
                    ))}
                    {eachDayOfInterval({
                        start: startOfWeek(startOfMonth(currentDate), { weekStartsOn: 1 }),
                        end: endOfWeek(endOfMonth(currentDate), { weekStartsOn: 1 })
                    }).map((day, idx) => {
                        const isSameMonthDay = isSameMonth(day, currentDate);
                        const isDayToday = isToday(day);
                        const dayEvents = getEventsForDay(day);

                        return (
                            <div
                                key={idx}
                                className={`bg-white dark:bg-slate-900 min-h-[100px] p-2 flex flex-col gap-1 transition-all hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer ${!isSameMonthDay ? 'bg-slate-50/50 dark:bg-slate-950/50 opacity-30 grayscale' : ''} ${isDayToday ? 'bg-brand-50/30 dark:bg-brand-950/30' : ''}`}
                                onClick={() => { setCurrentDate(day); setCalendarView('day'); }}
                            >
                                <div className="flex justify-between items-start mb-1">
                                    <span className={`text-xs font-black rounded-2xl w-7 h-7 flex items-center justify-center transition-all ${isDayToday ? 'bg-brand-600 text-white shadow-lg shadow-brand-200 dark:shadow-brand-900/50 border border-brand-500' : 'text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800'}`}>
                                        {format(day, 'd')}
                                    </span>
                                    {dayEvents.length > 0 && (
                                        <span className="text-[10px] font-black bg-brand-600 text-white px-2 py-0.5 rounded-full shadow-sm animate-in fade-in zoom-in">
                                            {dayEvents.length}
                                        </span>
                                    )}
                                </div>
                                <div className="flex flex-col gap-1 overflow-hidden">
                                    {dayEvents.slice(0, 3).map(event => (
                                        <div key={event.id} className="text-[10px] truncate font-bold px-1.5 py-0.5 rounded border-l-2"
                                            style={{
                                                backgroundColor: `${event.color}08`,
                                                borderColor: event.color,
                                                color: event.color
                                            }}>
                                            {event.name}
                                        </div>
                                    ))}
                                    {dayEvents.length > 3 && (
                                        <div className="text-[9px] font-black text-slate-400 text-center bg-slate-50 dark:bg-slate-800/50 rounded py-0.5 border border-dashed border-slate-200 dark:border-slate-700">
                                            + {dayEvents.length - 3} altele
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
                </div>
            ) : (
                <div className="relative h-32 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700 mt-2 select-none overflow-hidden shadow-inner p-2">
                    {/* Time Grid Lines */}
                    <div className="absolute inset-0 flex justify-between px-4 pt-2 pointer-events-none opacity-50">
                        {[0, 4, 8, 12, 16, 20, 24].map(hour => (
                            <div key={hour} className="flex flex-col items-center h-full relative group">
                                <span className="text-[10px] font-black text-slate-300 group-hover:text-brand-400 transition-colors uppercase">{hour}:00</span>
                                <div className="h-full w-px bg-slate-200 mt-1 border-r border-dashed border-white"></div>
                            </div>
                        ))}
                    </div>

                    {/* Current Time Line */}
                    {isSameDay(currentDate, new Date()) && (
                        <div
                            className="absolute top-0 bottom-0 w-px bg-brand-500 z-20 shadow-[0_0_12px_rgba(239,68,68,0.8)]"
                            style={{
                                left: `${((new Date().getHours() * 60 + new Date().getMinutes()) / 1440) * 100}%`
                            }}
                        >
                            <div className="absolute -top-1 -left-1.5 w-3 h-3 bg-brand-500 rounded-full border-2 border-white shadow-sm animate-pulse"></div>
                        </div>
                    )}

                    {/* Events Visualization */}
                    <div className="relative h-full flex flex-col justify-center gap-2 pr-4 pl-4">
                        {getEventsForDay(currentDate).map(event => {
                            const [h1, m1] = event.startTime.split(':').map(Number);
                            const [h2, m2] = event.endTime.split(':').map(Number);

                            const startMinutes = h1 * 60 + m1;
                            const endMinutes = h2 * 60 + m2;
                            const durationMinutes = Math.max(endMinutes - startMinutes, 30);

                            const leftPercent = (startMinutes / 1440) * 100;
                            const widthPercent = (durationMinutes / 1440) * 100;

                            return (
                                <div
                                    key={event.id}
                                    onClick={() => onEventClick(event)}
                                    className="bg-white dark:bg-slate-900 border rounded-2xl shadow-sm hover:shadow-xl hover:scale-[1.02] hover:z-10 transition-all cursor-pointer overflow-hidden group flex items-center px-3 gap-3 h-10 border-l-4"
                                    style={{
                                        marginLeft: `${leftPercent}%`,
                                        width: `${widthPercent}%`,
                                        borderLeftColor: event.color,
                                        borderColor: `${event.color}40`,
                                        boxShadow: `0 4px 6px -1px ${event.color}15`
                                    }}
                                    title={`${event.startTime} - ${event.endTime}: ${event.name}`}
                                >
                                    <div className={`p-1 rounded-2xl`} style={{ backgroundColor: `${event.color}15` }}>
                                        <PlaySquare className="w-4 h-4" style={{ color: event.color }} />
                                    </div>
                                    <div className="flex flex-col min-w-0">
                                        <span className="text-[11px] font-black text-slate-800 dark:text-slate-200 truncate leading-tight group-hover:text-brand-600 uppercase tracking-tight">{event.name}</span>
                                        <div className="flex items-center gap-2">
                                            <span className="text-[9px] font-black opacity-40 uppercase tracking-widest">{event.startTime}-{event.endTime}</span>
                                            {event.hours && <span className="text-[9px] font-black text-brand-500 bg-brand-50 px-1 rounded border border-brand-100">{event.hours}</span>}
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
};
