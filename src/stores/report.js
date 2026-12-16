import {
  getTimesheetDirectory,
  getTimesheets,
  setTimesheetApproval,
  setTimesheetWeekApproval,
} from '@/services/timesheets.api'
import { flattenInternalEmployees } from '@/utils/user.utils'
import {
  computeMonthAggregate,
  formatApprovableAt,
  formatWeekRangeShort,
  splitMonthIntoWeeks,
} from '@/utils/timesheetWeeks.utils'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { useNotificationStore } from './notification'
import { useUserStore } from './user'
import { useConfirmModal } from './confirmModal'

export const useReportStore = defineStore('report', () => {
  const currentDate = shallowRef(new Date())
  const selectedWeekStart = ref(null)
  const userStore = useUserStore()
  const notifications = useNotificationStore()
  const allUsersData = ref([])
  const isLoadingAll = shallowRef(false)
  const departments = ref([])
  const departmentMap = ref(new Map())
  const loadError = ref('')
  const pendingDecisions = ref(new Set())
  const canReadAll = computed(() => userStore.hasPermission('calendar.all', 'read'))
  let fetchSeq = 0
  let loadedPeriod = ''

  const monthWeeks = computed(() =>
    splitMonthIntoWeeks(
      currentDate.value.getFullYear(),
      currentDate.value.getMonth() + 1
    )
  )

  const selectedWeekMeta = computed(() => {
    if (!selectedWeekStart.value) return null
    return (
      monthWeeks.value.find((w) => w.weekStart === selectedWeekStart.value) ??
      null
    )
  })

  const periodKey = () =>
    `${currentDate.value.getFullYear()}-${currentDate.value.getMonth() + 1}:${selectedWeekStart.value || 'month'}`

  const setSelectedWeekStart = async (weekStart) => {
    const normalized =
      typeof weekStart === 'string' &&
      monthWeeks.value.some((w) => w.weekStart === weekStart)
        ? weekStart
        : null
    if (selectedWeekStart.value === normalized) return
    selectedWeekStart.value = normalized
    await fetchAllStatistics()
  }

  const fetchAllStatistics = async () => {
    const seq = ++fetchSeq
    const month = currentDate.value.getMonth() + 1
    const year = currentDate.value.getFullYear()
    // Если выбранная неделя не принадлежит текущему месяцу — сбрасываем на весь месяц
    if (
      selectedWeekStart.value &&
      !monthWeeks.value.some((w) => w.weekStart === selectedWeekStart.value)
    ) {
      selectedWeekStart.value = null
    }
    const period = periodKey()
    isLoadingAll.value = true
    loadError.value = ''
    loadedPeriod = ''
    allUsersData.value = []
    departmentMap.value = new Map()
    departments.value = []
    try {
      const [timesheets, employees] = await Promise.allSettled([
        getTimesheets(year, month, selectedWeekStart.value),
        canReadAll.value ? getTimesheetDirectory() : Promise.resolve([]),
      ])
      if (seq !== fetchSeq || period !== periodKey()) return false
      if (timesheets.status === 'rejected') throw timesheets.reason
      if (!Array.isArray(timesheets.value))
        throw new Error('Некорректный ответ сервера табелей')
      allUsersData.value = timesheets.value
      loadedPeriod = period
      const map = new Map()
      if (canReadAll.value && employees.status === 'fulfilled') {
        flattenInternalEmployees(employees.value).forEach((employee) => {
          if (
            typeof employee?.user_id === 'string' &&
            typeof employee?.department === 'string' &&
            employee.department
          ) {
            map.set(employee.user_id, employee.department)
          }
        })
      }
      // Fallback: если в строках уже пришло поле department (например, в моке), учитываем и его
      timesheets.value.forEach((row) => {
        if (!map.has(row.userId) && typeof row.department === 'string' && row.department) {
          map.set(row.userId, row.department)
        }
      })
      departmentMap.value = map
      departments.value = [
        ...new Set(timesheets.value.map((row) => map.get(row.userId)).filter(Boolean)),
      ].sort((a, b) => a.localeCompare(b, 'ru'))
      return true
    } catch (error) {
      if (seq !== fetchSeq || period !== periodKey()) return false
      allUsersData.value = []
      loadedPeriod = ''
      loadError.value =
        error.response?.status === 403
          ? 'Нет доступа к табелям. Проверьте назначение руководителем отдела.'
          : 'Не удалось загрузить табели. Попробуйте обновить данные.'
      notifications.addNotification(loadError.value, 'error')
      return false
    } finally {
      if (seq === fetchSeq) isLoadingAll.value = false
    }
  }

  const authorName = (id) => {
    if (!id) return ''
    const author =
      userStore.user?.id === id
        ? userStore.user
        : allUsersData.value.find((row) => row.userId === id) ??
          (canReadAll.value
            ? userStore.usersAll.find((user) => user.id === id)
            : null)
    return author
      ? [author.surname, author.name, author.patronymic].filter(Boolean).join(' ') || id
      : id
  }

  const allUsersStatistics = computed(() =>
    allUsersData.value
      .map((row) => {
        const data = row.statistics
        const weeks = (Array.isArray(row.weeks) ? row.weeks : []).map(
          (week, idx) => ({
            ...week,
            index: idx + 1,
            rangeShort: formatWeekRangeShort(week.weekStart, week.weekEnd),
            approvedByName: authorName(week.approvedBy),
            approvableAtText: formatApprovableAt(week.approvableAt),
          })
        )
        const agg = computeMonthAggregate(weeks)
        const requiresApproval = row.requiresApproval !== false
        const monthStatus = !requiresApproval
          ? 'pending'
          : weeks.length
            ? agg.status
            : row.status
        const selectedWeek = selectedWeekStart.value
          ? weeks.find((w) => w.weekStart === selectedWeekStart.value) ?? null
          : null

        const approvablePendingWeeks = weeks.filter(
          (w) => w.status !== 'approved' && w.approvable
        )
        const incompletePendingWeeks = weeks.filter(
          (w) => w.status !== 'approved' && !w.approvable
        )

        return {
          id: row.userId,
          name:
            [row.surname, row.name, row.patronymic].filter(Boolean).join(' ') ||
            row.userId,
          department: departmentMap.value.get(row.userId) ?? '',
          unavailable: row.statisticsUnavailable || !data,
          status: monthStatus,
          effectiveStatus: selectedWeek ? selectedWeek.status : monthStatus,
          requiresApproval,
          revision: row.revision,
          approvedBy: selectedWeek ? selectedWeek.approvedBy : agg.approvedBy ?? row.approvedBy,
          approvedAt: selectedWeek ? selectedWeek.approvedAt : agg.approvedAt ?? row.approvedAt,
          approvedByName: authorName(
            selectedWeek ? selectedWeek.approvedBy : agg.approvedBy ?? row.approvedBy
          ),
          canApprove: row.canApprove === true,
          monthComplete: row.monthComplete === true,
          canApproveEarly: row.canApproveEarly === true,
          weeks,
          selectedWeek,
          approvedWeeksCount: agg.approvedCount,
          totalWeeksCount: agg.totalCount,
          approvablePendingCount: approvablePendingWeeks.length,
          incompletePendingCount: incompletePendingWeeks.length,
          standardHours: data?.hours?.standardHours ?? 0,
          totalHours: data?.hours?.totalHours ?? 0,
          standardWorkDays: data?.workDays?.standardWorkDays ?? 0,
          totalWorkDays: data?.workDays?.totalWorkDays ?? 0,
          officeDays: data?.officeDays?.count ?? 0,
          remoteDays: data?.remoteDays?.count ?? 0,
          medicalDays: data?.medicalDays?.count ?? 0,
          timeoffDays: data?.timeoffDays?.count ?? 0,
          vacationDays: data?.vacationDays?.count ?? 0,
          decreeDays: data?.decreeDays?.count ?? 0,
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
  )

  const addPendingKey = (key) => {
    const next = new Set(pendingDecisions.value)
    next.add(key)
    pendingDecisions.value = next
  }

  const removePendingKey = (key) => {
    const next = new Set(pendingDecisions.value)
    next.delete(key)
    pendingDecisions.value = next
  }

  const applyUpdatedRow = (userId, updated) => {
    if (!updated) return
    const idx = allUsersData.value.findIndex((item) => item.userId === userId)
    if (idx === -1) return
    allUsersData.value[idx] = {
      ...allUsersData.value[idx],
      ...updated,
      // Сохраняем текущую статистику (включая понедельный срез)
      statistics: allUsersData.value[idx].statistics,
      statisticsUnavailable: allUsersData.value[idx].statisticsUnavailable,
    }
  }

  const setWeekApproval = async (
    id,
    weekStart,
    approve,
    allowIncompleteWeek = false
  ) => {
    const period = periodKey()
    const row = allUsersData.value.find((item) => item.userId === id)
    const week = row?.weeks?.find((w) => w.weekStart === weekStart)
    const key = `${period}:${id}:${weekStart}`
    const rowBatchKey = `${period}:${id}`
    if (
      isLoadingAll.value ||
      loadedPeriod !== period ||
      pendingDecisions.value.has(key) ||
      pendingDecisions.value.has(rowBatchKey) ||
      row?.canApprove !== true ||
      row?.requiresApproval === false ||
      !week ||
      !Number.isSafeInteger(week.revision) ||
      week.revision < 0
    )
      return

    const range = formatWeekRangeShort(week.weekStart, week.weekEnd)
    if (approve && week.approvable !== true) {
      const opensText = formatApprovableAt(week.approvableAt)
      if (row.canApproveEarly !== true) {
        notifications.addNotification(
          opensText
            ? `Неделя ${range} ещё не завершена. Подтверждение откроется ${opensText}.`
            : `Неделя ${range} ещё не завершена.`,
          'warning'
        )
        return
      }
      if (!allowIncompleteWeek) {
        const revision = week.revision
        const prompt = opensText
          ? `Неделя ${range} ещё не завершена (откроется ${opensText}). Подтвердить досрочно?`
          : `Неделя ${range} ещё не завершена. Подтвердить досрочно?`
        useConfirmModal().open(() => {
          const actualRow = allUsersData.value.find((item) => item.userId === id)
          const actualWeek = actualRow?.weeks?.find((w) => w.weekStart === weekStart)
          if (period !== periodKey() || actualWeek?.revision !== revision) {
            notifications.addNotification(
              'Данные недели изменились. Проверьте актуальные данные перед подтверждением.',
              'warning'
            )
            return
          }
          return setWeekApproval(id, weekStart, approve, true)
        }, prompt)
        return
      }
    }

    addPendingKey(key)
    const year = currentDate.value.getFullYear()
    const month = currentDate.value.getMonth() + 1
    try {
      const updated = await setTimesheetWeekApproval(
        id,
        year,
        month,
        weekStart,
        week.revision,
        approve,
        allowIncompleteWeek
      )
      applyUpdatedRow(id, updated)
      notifications.addNotification(
        approve
          ? `Неделя ${range} подтверждена`
          : `Подтверждение недели ${range} снято`,
        'success'
      )
    } catch (error) {
      if (error.response?.status === 409) {
        const refreshed = period === periodKey() ? await fetchAllStatistics() : false
        notifications.addNotification(
          refreshed
            ? 'Данные недели изменились. Таблица обновлена — проверьте данные перед повторным подтверждением.'
            : 'Данные недели изменились. Обновите таблицу перед повторным подтверждением.',
          'warning'
        )
      } else {
        notifications.addNotification(
          error.message || 'Не удалось сохранить подтверждение недели',
          'error'
        )
        if (period === periodKey()) await fetchAllStatistics()
      }
    } finally {
      removePendingKey(key)
    }
  }

  const setApproval = async (id, approve, allowIncompleteWeek = false) => {
    const period = periodKey()
    const row = allUsersData.value.find((item) => item.userId === id)
    const key = `${period}:${id}`
    if (
      isLoadingAll.value ||
      loadedPeriod !== period ||
      pendingDecisions.value.has(key) ||
      row?.canApprove !== true ||
      row?.requiresApproval === false ||
      !Array.isArray(row?.weeks) ||
      !row.weeks.length
    )
      return

    let targetWeeks = []
    if (approve) {
      const approvablePending = row.weeks.filter(
        (w) => w.status !== 'approved' && w.approvable
      )
      const incompletePending = row.weeks.filter(
        (w) => w.status !== 'approved' && !w.approvable
      )
      if (allowIncompleteWeek) {
        targetWeeks = [...approvablePending, ...incompletePending]
      } else if (approvablePending.length > 0) {
        targetWeeks = approvablePending
      } else if (incompletePending.length > 0) {
        if (row.canApproveEarly !== true) {
          const opensText = formatApprovableAt(incompletePending[0].approvableAt)
          notifications.addNotification(
            opensText
              ? `Нет доступных для подтверждения недель. Ближайшая откроется ${opensText}.`
              : 'Нет доступных для подтверждения недель.',
            'warning'
          )
          return
        }
        const snapshot = Object.fromEntries(
          incompletePending.map((w) => [w.weekStart, w.revision])
        )
        useConfirmModal().open(() => {
          const actual = allUsersData.value.find((item) => item.userId === id)
          const changed =
            period !== periodKey() ||
            incompletePending.some((w) => {
              const found = actual?.weeks?.find(
                (item) => item.weekStart === w.weekStart
              )
              return found?.revision !== snapshot[w.weekStart]
            })
          if (changed) {
            notifications.addNotification(
              'Табель изменился. Проверьте актуальные данные перед подтверждением.',
              'warning'
            )
            return
          }
          return setApproval(id, true, true)
        }, `Незавершённые недели месяца (${incompletePending.length} нед.) ещё не открыты. Подтвердить их досрочно?`)
        return
      }
    } else {
      targetWeeks = row.weeks.filter((w) => w.status === 'approved')
    }

    if (!targetWeeks.length) return

    const expectedRevisions = Object.fromEntries(
      targetWeeks.map((w) => [w.weekStart, w.revision])
    )

    addPendingKey(key)
    const year = currentDate.value.getFullYear()
    const month = currentDate.value.getMonth() + 1
    try {
      const updated = await setTimesheetApproval(
        id,
        year,
        month,
        expectedRevisions,
        approve,
        allowIncompleteWeek
      )
      applyUpdatedRow(id, updated)
      notifications.addNotification(
        approve
          ? targetWeeks.length === row.weeks.length
            ? 'Табель за месяц подтверждён'
            : `Подтверждено недель: ${targetWeeks.length}`
          : 'Подтверждение снято со всех недель месяца',
        'success'
      )
    } catch (error) {
      if (error.response?.status === 409) {
        const refreshed = period === periodKey() ? await fetchAllStatistics() : false
        notifications.addNotification(
          refreshed
            ? 'Табель изменился. Данные обновлены — проверьте их перед повторным подтверждением.'
            : 'Табель изменился. Загрузите его актуальные данные перед повторным подтверждением.',
          'warning'
        )
      } else {
        notifications.addNotification(
          error.message || 'Не удалось сохранить подтверждение табеля',
          'error'
        )
        if (period === periodKey()) await fetchAllStatistics()
      }
    } finally {
      removePendingKey(key)
    }
  }

  const isDeciding = (id, weekStart = null) => {
    const period = periodKey()
    if (pendingDecisions.value.has(`${period}:${id}`)) return true
    if (weekStart) {
      return pendingDecisions.value.has(`${period}:${id}:${weekStart}`)
    }
    return [...pendingDecisions.value].some((k) => k.startsWith(`${period}:${id}:`))
  }

  return {
    fetchAllStatistics,
    initialFetch: fetchAllStatistics,
    allUsersStatistics,
    departments,
    currentDate,
    selectedWeekStart,
    selectedWeekMeta,
    monthWeeks,
    setSelectedWeekStart,
    isLoadingAll,
    loadError,
    canReadAll,
    setApproval,
    setWeekApproval,
    isDeciding,
  }
})
