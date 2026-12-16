import { referenceApi, timeTrackApi } from './api'

// Older backend instances may still return the retired status during rollout.
const normalizeTimesheet = (value) =>
  value?.status === 'needs_review' ? { ...value, status: 'pending' } : value

/**
 * Получить список табелей сотрудников за месяц (опционально с пересчётом статистики за неделю weekStart).
 * Поддерживает вызов как getTimesheets(year, month, weekStart, config),
 * так и обратную совместимость getTimesheets(year, month, config).
 */
export const getTimesheets = async (
  year,
  month,
  weekStartOrConfig = null,
  configArg = undefined
) => {
  const isConfigOnly =
    weekStartOrConfig && typeof weekStartOrConfig === 'object'
  const weekStart = isConfigOnly ? null : weekStartOrConfig
  const config = isConfigOnly ? weekStartOrConfig : configArg

  const params = {
    ...(config?.params || {}),
    ...(weekStart ? { weekStart } : {}),
  }
  const response = await timeTrackApi.get(`/timesheets/${year}/${month}`, {
    ...(config || {}),
    ...(Object.keys(params).length ? { params } : {}),
  })
  return Array.isArray(response.data)
    ? response.data.map(normalizeTimesheet)
    : response.data
}

/**
 * Подтверждение / снятие подтверждения конкретной недели табеля.
 */
export const setTimesheetWeekApproval = async (
  userId,
  year,
  month,
  weekStart,
  expectedRevision,
  approve,
  allowIncompleteWeek = false
) => {
  const action = approve ? 'approve' : 'unapprove'
  const response = await timeTrackApi.post(
    `/timesheets/${encodeURIComponent(userId)}/${year}/${month}/weeks/${encodeURIComponent(weekStart)}/${action}`,
    {
      expectedRevision,
      ...(allowIncompleteWeek ? { allowIncompleteWeek: true } : {}),
    }
  )
  return normalizeTimesheet(response.data)
}

/**
 * Пакетное подтверждение / снятие подтверждения недель месяца за одно действие.
 * expectedRevisions — карта { [weekStart]: expectedRevision }.
 */
export const setTimesheetApproval = async (
  userId,
  year,
  month,
  expectedRevisions,
  approve,
  allowIncompleteWeek = false
) => {
  const action = approve ? 'approve' : 'unapprove'
  const body =
    typeof expectedRevisions === 'object' && expectedRevisions !== null
      ? {
          expectedRevisions,
          ...(allowIncompleteWeek ? { allowIncompleteWeek: true } : {}),
        }
      : {
          expectedRevision: expectedRevisions,
          ...(allowIncompleteWeek ? { allowIncompleteWeek: true } : {}),
        }
  const response = await timeTrackApi.post(
    `/timesheets/${encodeURIComponent(userId)}/${year}/${month}/${action}`,
    body
  )
  return normalizeTimesheet(response.data)
}

// Optional labels must not block the report indefinitely or fall back to mocks.
export const getTimesheetDirectory = async () => {
  const response = await referenceApi.get('/ref/employees/internal', {
    timeout: 5000,
  })
  return response.data
}

const monthPath = (userId, year, month) =>
  `/timesheets/${encodeURIComponent(userId)}/${year}/${month}`

export const getTimesheetMonth = async (userId, year, month) => {
  const response = await timeTrackApi.get(monthPath(userId, year, month), {
    timeout: 10000,
  })
  return normalizeTimesheet(response.data)
}

export const getTimeEntryHistory = async (userId, year, month) => {
  const response = await timeTrackApi.get(
    `${monthPath(userId, year, month)}/history`,
    { timeout: 10000 }
  )
  return response.data
}

export const editTimesheetEntries = async (
  userId,
  year,
  month,
  operation,
  entities,
  comment
) => {
  await timeTrackApi.put(`${monthPath(userId, year, month)}/entries`, {
    operation,
    entities,
    comment,
  })
}
