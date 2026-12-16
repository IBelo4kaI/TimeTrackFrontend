const SHORT_MONTHS = [
  'янв',
  'фев',
  'мар',
  'апр',
  'май',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
]

const pad2 = (value) => String(value).padStart(2, '0')

export const formatIsoDate = (year, month, day) =>
  `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`

export const parseIsoDate = (iso) => {
  if (typeof iso !== 'string') return null
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  return { year, month, day }
}

export const toIsoDateKey = (value) => {
  if (!value) return ''
  if (typeof value === 'string') {
    const parsed = parseIsoDate(value)
    if (parsed) return formatIsoDate(parsed.year, parsed.month, parsed.day)
  }
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toISOString().slice(0, 10)
}

// День недели 1..7 (1 = понедельник, 7 = воскресенье) в UTC, без смещений локальной TZ.
export const isoDayOfWeek = (year, month, day) => {
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return dow === 0 ? 7 : dow
}

export const daysInCalendarMonth = (year, month) =>
  new Date(Date.UTC(year, month, 0)).getUTCDate()

/**
 * Разбиение месяца на недели по календарным строкам Пн–Вс, обрезанным границами месяца.
 * Пример для декабря 2026: 1–6 дек, 7–13 дек, 14–20 дек, 21–27 дек, 28–31 дек.
 */
export const splitMonthIntoWeeks = (year, month) => {
  const totalDays = daysInCalendarMonth(year, month)
  const weeks = []
  let startDay = 1
  let index = 1

  while (startDay <= totalDays) {
    const startDow = isoDayOfWeek(year, month, startDay)
    const endDay = Math.min(totalDays, startDay + (7 - startDow))
    weeks.push({
      index,
      year,
      month,
      startDay,
      endDay,
      weekStart: formatIsoDate(year, month, startDay),
      weekEnd: formatIsoDate(year, month, endDay),
    })
    startDay = endDay + 1
    index++
  }

  return weeks
}

export const findWeekForDate = (weeks, dateValue) => {
  if (!Array.isArray(weeks) || !weeks.length) return null
  const key = toIsoDateKey(dateValue)
  if (!key) return null
  return (
    weeks.find((week) => key >= week.weekStart && key <= week.weekEnd) ?? null
  )
}

/**
 * Расчёт порога доступности подтверждения недели:
 * 15:00 (Europe/Moscow, UTC+3) последнего рабочего дня отрезка [weekStart .. weekEnd].
 * Если в отрезке нет рабочих дней (например 1–2 мая Сб–Вс), используется 15:00 weekEnd.
 * dayOverrides — опциональная карта { 'YYYY-MM-DD': boolean (isWorkDay) }.
 */
export const computeWeekApprovableAt = (
  weekStart,
  weekEnd,
  dayOverrides = null
) => {
  const start = parseIsoDate(weekStart)
  const end = parseIsoDate(weekEnd)
  if (!start || !end) return null

  const cursor = new Date(Date.UTC(start.year, start.month - 1, start.day))
  const limit = new Date(Date.UTC(end.year, end.month - 1, end.day))
  let lastWorkDayIso = null

  while (cursor <= limit) {
    const y = cursor.getUTCFullYear()
    const m = cursor.getUTCMonth() + 1
    const d = cursor.getUTCDate()
    const iso = formatIsoDate(y, m, d)
    const dow = isoDayOfWeek(y, m, d)
    const defaultWorkDay = dow <= 5
    const isWorkDay =
      dayOverrides && iso in dayOverrides ? !!dayOverrides[iso] : defaultWorkDay
    if (isWorkDay) lastWorkDayIso = iso
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }

  const targetIso = lastWorkDayIso || weekEnd
  // Europe/Moscow постоянно UTC+03:00
  return `${targetIso}T15:00:00+03:00`
}

export const formatWeekRangeShort = (weekStart, weekEnd) => {
  const start = parseIsoDate(weekStart)
  const end = parseIsoDate(weekEnd)
  if (!start || !end) return ''
  const startMonth = SHORT_MONTHS[start.month - 1] || ''
  const endMonth = SHORT_MONTHS[end.month - 1] || ''
  if (start.year === end.year && start.month === end.month) {
    if (start.day === end.day) return `${start.day} ${endMonth}`
    return `${start.day}–${end.day} ${endMonth}`
  }
  return `${start.day} ${startMonth} — ${end.day} ${endMonth}`
}

export const formatWeekRangeWithYear = (weekStart, weekEnd) => {
  const start = parseIsoDate(weekStart)
  const end = parseIsoDate(weekEnd)
  if (!start || !end) return ''
  const range = formatWeekRangeShort(weekStart, weekEnd)
  if (start.year === end.year) return `${range} ${end.year}`
  const startMonth = SHORT_MONTHS[start.month - 1] || ''
  const endMonth = SHORT_MONTHS[end.month - 1] || ''
  return `${start.day} ${startMonth} ${start.year} — ${end.day} ${endMonth} ${end.year}`
}

export const formatApprovableAt = (isoTimestamp) => {
  if (!isoTimestamp) return ''
  const date = new Date(isoTimestamp)
  if (Number.isNaN(date.getTime())) return ''
  try {
    const parts = new Intl.DateTimeFormat('ru-RU', {
      timeZone: 'Europe/Moscow',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(date)
    const get = (type) => parts.find((p) => p.type === type)?.value || ''
    const month = get('month').replace(/\.$/, '')
    return `${get('day')} ${month} в ${get('hour')}:${get('minute')} МСК`
  } catch {
    return date.toLocaleString('ru-RU')
  }
}

export const formatApprovedDateTime = (isoTimestamp) => {
  if (!isoTimestamp) return 'Дата не сохранена'
  const date = new Date(isoTimestamp)
  if (Number.isNaN(date.getTime())) return 'Дата не сохранена'
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export const computeMonthAggregate = (weeks) => {
  const list = Array.isArray(weeks) ? weeks : []
  const totalCount = list.length
  const approvedWeeks = list.filter((w) => w.status === 'approved')
  const approvedCount = approvedWeeks.length

  let status = 'pending'
  if (totalCount > 0 && approvedCount === totalCount) status = 'approved'
  else if (approvedCount > 0) status = 'partial'

  let latestApproved = null
  for (const w of approvedWeeks) {
    if (!w.approvedAt) continue
    if (
      !latestApproved ||
      new Date(w.approvedAt).getTime() >
        new Date(latestApproved.approvedAt).getTime()
    ) {
      latestApproved = w
    }
  }
  if (!latestApproved && approvedWeeks.length) {
    latestApproved = approvedWeeks[approvedWeeks.length - 1]
  }

  return {
    status,
    approvedCount,
    totalCount,
    approvedBy: latestApproved?.approvedBy ?? null,
    approvedAt: latestApproved?.approvedAt ?? null,
  }
}
