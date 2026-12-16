import {
  getTimesheets,
  getTimesheetMonth,
  getTimeEntryHistory,
  editTimesheetEntries,
  setTimesheetApproval,
  setTimesheetWeekApproval,
} from '@/services/timesheets.api'
import { historyDayKey, historyId } from '@/utils/timeEntryHistory.utils'
import {
  findWeekForDate,
  formatApprovableAt,
  formatWeekRangeShort,
} from '@/utils/timesheetWeeks.utils'
// stores/calendar.store.js
import { getCalendarDays } from '@/services/calendar.api'
import {
  createUserTimeEntry,
  deleteUserTimeEntry,
  updateUserTimeEntry,
  getStatistics,
} from '@/services/userTimeEntries.api'
import {
  getMyWorkStandards,
  getStandardsByYear,
} from '@/services/workStandard.api'
import {
  getFirstDateOfMonth,
  getLastDateOfMonth,
  getMonthYearName,
} from '@/utils/calendar.utils'
import {
  plannedMonthHours,
  vacationNormHours,
} from '@/utils/plannedHours.utils'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import {
  generateNextMonthDays,
  generatePrevMonthDays,
} from '../helpers/calendar.helpers'
import { useDayTypesStore } from './dayTypes'
import { useNotificationStore } from './notification'
import { useConfirmModal } from './confirmModal'
import { useSelectingStore } from './selecting'
import { useUserStore } from './user'
import { parseDate } from '@/utils/date.utils'
import { parseGenderId } from '@/utils/user.utils'

export const useCalendarStore = defineStore('calendar', () => {
  // State
  const data = ref([])
  const statsData = ref(null)
  // work_standards с user_id = просматриваемый сотрудник, за текущий год —
  // для "Плановое кол-во часов" (см. utils/plannedHours.utils.js).
  const individualStandards = ref([])
  const selectedUserId = shallowRef(null)
  const selectedUser = shallowRef(null)
  const prevMonthDays = shallowRef([])
  const nextMonthDays = shallowRef([])
  const currentDate = shallowRef(new Date())
  const isLoading = shallowRef(false)
  const hoveredBirthday = ref(null)
  const timeHistory = ref([])
  const historyReady = ref(false)
  const historyError = ref('')
  const monthState = ref(null)
  const scopeRow = ref(null)
  const employeeRows = ref([])
  const employeesReady = ref(false)
  const employeesError = ref('')
  const mutationPending = ref(false)
  const approvalPending = ref(false)
  const pendingWeeks = ref(new Set())
  let loadedContext = ''
  const contextKey = () =>
    `${selectedUserId.value}:${currentDate.value.getFullYear()}-${currentDate.value.getMonth() + 1}`

  const userStore = useUserStore()
  const dayTypesStore = useDayTypesStore()

  const canSelectEmployees = computed(
    () =>
      userStore.hasPermission('calendar.all', 'read') ||
      (employeesReady.value &&
        userStore.hasPermission('department.manager', 'manage'))
  )
  const employeeOptions = computed(() => {
    if (userStore.hasPermission('calendar.all', 'read')) return userStore.usersAll
    const own = userStore.user
    const options = new Map(own?.id ? [[own.id, own]] : [])
    if (
      employeesReady.value &&
      userStore.hasPermission('department.manager', 'manage')
    ) {
      for (const row of employeeRows.value) {
        if (!options.has(row.userId))
          options.set(row.userId, {
            id: row.userId,
            name: row.name,
            surname: row.surname,
            patronymic: row.patronymic,
          })
      }
    }
    return [...options.values()]
  })

  const foreignCalendar = computed(
    () => selectedUserId.value && selectedUserId.value !== userStore.user?.id
  )
  const managerOperation = (action) =>
    foreignCalendar.value &&
    userStore.hasPermission('department.manager', 'manage') &&
    !userStore.hasPermission('calendar.all', action)
  const isManagerCalendar = computed(() => managerOperation('edit'))

  const isMonthStateFresh = computed(
    () =>
      monthState.value?.userId === selectedUserId.value &&
      monthState.value?.year === currentDate.value.getFullYear() &&
      monthState.value?.month === currentDate.value.getMonth() + 1
  )

  const monthWeeks = computed(() =>
    isMonthStateFresh.value && Array.isArray(monthState.value?.weeks)
      ? monthState.value.weeks
      : []
  )

  const weekForDay = (date) => findWeekForDate(monthWeeks.value, date)

  const isDayApproved = (date) =>
    monthState.value?.requiresApproval !== false &&
    weekForDay(date)?.status === 'approved'

  const canApprove = computed(() => {
    if (
      isLoading.value ||
      loadedContext !== contextKey() ||
      !isMonthStateFresh.value ||
      monthState.value?.requiresApproval === false ||
      !monthWeeks.value.length
    ) {
      return false
    }
    const scopeMatches =
      scopeRow.value?.userId === selectedUserId.value &&
      scopeRow.value?.year === currentDate.value.getFullYear() &&
      scopeRow.value?.month === currentDate.value.getMonth() + 1
    return scopeMatches
      ? scopeRow.value?.canApprove === true
      : monthState.value?.canApprove === true
  })

  const canApproveEarly = computed(
    () =>
      monthState.value?.canApproveEarly === true ||
      scopeRow.value?.canApproveEarly === true
  )

  const approvedDayEditError = (date, action = 'edit') => {
    if (
      !isMonthStateFresh.value ||
      selectedUserId.value !== userStore.user?.id ||
      monthState.value?.requiresApproval === false ||
      userStore.hasPermission('calendar.all', action)
    ) {
      return ''
    }
    const week = weekForDay(date)
    if (week?.status !== 'approved') return ''
    const range = formatWeekRangeShort(week.weekStart, week.weekEnd)
    return `Неделя табеля (${range}) подтверждена. Редактирование сотрудником запрещено.`
  }

  const isDayLocked = (date) =>
    ['create', 'edit', 'delete'].every(
      (action) => !!approvedDayEditError(date, action)
    )

  const daysLockError = (days, action = 'edit') => {
    const list = Array.isArray(days) ? days : days ? [days] : []
    if (!list.length) return ''
    const lockedRanges = []
    const seen = new Set()
    for (const item of list) {
      const rawDate =
        item && typeof item === 'object' && !(item instanceof Date)
          ? item.date ?? item.entryDate
          : item
      const err = approvedDayEditError(rawDate, action)
      if (!err) continue
      const week = weekForDay(rawDate)
      if (week && !seen.has(week.weekStart)) {
        seen.add(week.weekStart)
        lockedRanges.push(formatWeekRangeShort(week.weekStart, week.weekEnd))
      } else if (!week) {
        return err
      }
    }
    if (!lockedRanges.length) return ''
    if (list.length === 1 && lockedRanges.length === 1) {
      return `Неделя табеля (${lockedRanges[0]}) подтверждена. Редактирование сотрудником запрещено.`
    }
    return lockedRanges.length === 1
      ? `Выбранный диапазон затрагивает подтверждённую неделю (${lockedRanges[0]}). Редактирование сотрудником запрещено.`
      : `Выбранный диапазон затрагивает подтверждённые недели (${lockedRanges.join(', ')}). Редактирование сотрудником запрещено.`
  }

  const hasAnyLockedWeek = computed(() =>
    monthWeeks.value.some((week) => isDayLocked(week.weekStart))
  )

  const allWeeksLocked = computed(
    () =>
      monthWeeks.value.length > 0 &&
      monthWeeks.value.every((week) => isDayLocked(week.weekStart))
  )

  const approverName = (id) => {
    if (!id) return ''
    const author =
      userStore.user?.id === id
        ? userStore.user
        : employeeRows.value.find((row) => row.userId === id) ??
          userStore.usersAll.find((user) => user.id === id)
    return author
      ? [author.surname, author.name, author.patronymic].filter(Boolean).join(' ') || id
      : id
  }

  const isWeekPending = (weekStart) =>
    approvalPending.value || pendingWeeks.value.has(weekStart)

  const canViewTimeHistory = computed(() => {
    if (
      !selectedUserId.value ||
      isLoading.value ||
      !historyReady.value ||
      historyError.value ||
      loadedContext !== contextKey()
    )
      return false
    if (userStore.hasPermission('calendar.all', 'read')) return true
    if (!userStore.hasPermission('department.manager', 'manage')) return false
    return foreignCalendar.value
      ? scopeRow.value?.userId === selectedUserId.value
      : employeesReady.value
  })
  const canViewManagerChangeMark = computed(() => {
    if (
      !selectedUserId.value ||
      isLoading.value ||
      !historyReady.value ||
      historyError.value ||
      loadedContext !== contextKey()
    )
      return false
    return selectedUserId.value === userStore.user?.id || canViewTimeHistory.value
  })
  const historyForDay = (date) =>
    timeHistory.value.filter(
      (event) => historyDayKey(event.entryDate) === historyDayKey(date)
    )
  const managerChangedDay = (date) =>
    historyForDay(date).some((event) => event.actorType === 'manager')
  const managerDayError = (day) => {
    if (
      loadedContext !== contextKey() ||
      isLoading.value ||
      mutationPending.value ||
      !historyReady.value ||
      scopeRow.value?.canEdit !== true
    )
      return 'Не подтверждены права или не загружена история. Обновите календарь.'
    if (
      day.userTimeId &&
      day.userTimeTypeId !== dayTypesStore.getDayTypeIdByName('work')
    )
      return 'Руководитель может изменять только рабочие записи.'
    if (
      day.userTimeId &&
      historyForDay(day.date).some(
        (event) =>
          historyId(event.entryId) === day.userTimeId &&
          (event.actorType === 'system' ||
            ['vacation', 'sick_leave'].includes(event.source))
      )
    )
      return 'Этой записью управляет кадровый или системный процесс.'
    return ''
  }

  // Init
  const init = async () => {
    selectedUser.value = userStore.user
    selectedUserId.value = userStore.user.id
    await initialFetch()
  }

  // null — у сотрудника не указан пол, норму бэк посчитать не может
  const fetchStatistics = async (userId, month, year) => {
    const user =
      selectedUser.value?.id === userId
        ? selectedUser.value
        : userStore.usersAll.find((u) => u.id === userId)

    const genderId = parseGenderId(user)
    if (!genderId) return null

    return getStatistics(userId, month, year, genderId)
  }

  // Индивидуальный график просматриваемого сотрудника за год — свой смотрим
  // через /mine (доступно всем), чужой — best-effort через общий /year
  // (доступен только с work_standards:read, т.е. админам; без прав просто
  // считаем, что индивидуального графика нет).
  const fetchIndividualStandards = async (userId, year) => {
    try {
      if (userId === userStore.user?.id) {
        return (await getMyWorkStandards(year)) ?? []
      }
      const all = (await getStandardsByYear(year)) ?? []
      return all.filter((s) => s.userId?.Valid && s.userId.String === userId)
    } catch {
      return []
    }
  }

  // Номер последней загрузки — ответы устаревших загрузок отбрасываем
  let fetchSeq = 0

  const initialFetch = async () => {
    const seq = ++fetchSeq
    const context = contextKey()
    loadedContext = ''
    // Выделение относится к старым дням — при перезагрузке сбрасываем
    useSelectingStore().clearSelection()
    isLoading.value = true
    data.value = []
    statsData.value = null
    individualStandards.value = []
    prevMonthDays.value = []
    nextMonthDays.value = []
    timeHistory.value = []
    historyReady.value = false
    historyError.value = ''
    monthState.value = null
    scopeRow.value = null
    employeeRows.value = []
    employeesReady.value = false
    employeesError.value = ''

    const userId = selectedUserId.value

    const month = currentMonth.value
    const year = currentYear.value
    const first = firstDateOfMonth.value
    const last = lastDateOfMonth.value

    try {
      const [result, stats, standards, history, state, scope] =
        await Promise.all([
          userId
            ? getCalendarDays(month, year, userId)
            : Promise.resolve({ days: [] }),
          // Статистика вторична — её сбой не должен прятать сам календарь
          userId
            ? fetchStatistics(userId, month, year).catch(() => null)
            : Promise.resolve(null),
          userId ? fetchIndividualStandards(userId, year) : Promise.resolve([]),
          userId
            ? getTimeEntryHistory(userId, year, month)
                .then((rows) => ({ rows }))
                .catch(() => null)
            : Promise.resolve({ rows: [] }),
          userId
            ? getTimesheetMonth(userId, year, month).catch(() => null)
            : Promise.resolve(null),
          userStore.hasPermission('department.manager', 'manage') ||
          userStore.hasPermission('timesheet.all', 'approve')
            ? getTimesheets(year, month, null, { timeout: 10000 })
                .then((rows) => ({ rows }))
                .catch(() => ({ rows: null }))
            : Promise.resolve({ rows: [] }),
        ])
      if (seq !== fetchSeq || context !== contextKey()) return

      if (!Array.isArray(result?.days))
        throw new Error('Некорректный ответ календаря')
      data.value = result.days.map((day) => ({
        ...day,
        businessTrips: day.businessTrips ?? [],
      }))
      prevMonthDays.value = userId ? generatePrevMonthDays(first) : []
      nextMonthDays.value = userId ? generateNextMonthDays(last) : []
      statsData.value =
        stats ??
        (Array.isArray(scope?.rows)
          ? scope.rows.find((row) => row?.userId === userId)?.statistics
          : null) ??
        null
      individualStandards.value = standards
      historyReady.value = Array.isArray(history?.rows)
      timeHistory.value = historyReady.value ? history.rows : []
      historyError.value = historyReady.value
        ? ''
        : 'Не удалось загрузить историю изменений. Пометки могут быть недоступны.'
      monthState.value = state
      const validScope =
        Array.isArray(scope?.rows) &&
        scope.rows.every((row) => typeof row?.userId === 'string' && row.userId)
      employeeRows.value = validScope ? scope.rows : []
      employeesReady.value = validScope
      if (
        !validScope &&
        userStore.hasPermission('department.manager', 'manage') &&
        !userStore.hasPermission('calendar.all', 'read')
      )
        employeesError.value =
          'Не удалось загрузить доступных сотрудников. Обновите данные.'
      scopeRow.value =
        employeeRows.value.find((row) => row.userId === userId) ?? null
      loadedContext = context
    } catch (error) {
      if (seq !== fetchSeq || context !== contextKey()) return
      console.error('Ошибка загрузки календаря:', error)
      data.value = []
      statsData.value = null
      useNotificationStore().addNotification(
        'Не удалось загрузить календарь',
        'error'
      )
    } finally {
      if (seq === fetchSeq) isLoading.value = false
    }
  }

  const refreshTimesheetState = async () => {
    const context = contextKey()
    const userId = selectedUserId.value
    const year = currentDate.value.getFullYear()
    const month = currentDate.value.getMonth() + 1
    if (!userId) return
    try {
      const [state, scope] = await Promise.all([
        getTimesheetMonth(userId, year, month).catch(() => null),
        userStore.hasPermission('department.manager', 'manage') ||
        userStore.hasPermission('timesheet.all', 'approve')
          ? getTimesheets(year, month, null, { timeout: 10000 })
              .then((rows) => ({ rows }))
              .catch(() => ({ rows: null }))
          : Promise.resolve({ rows: [] }),
      ])
      if (context !== contextKey()) return
      if (state) monthState.value = state
      if (Array.isArray(scope?.rows)) {
        employeeRows.value = scope.rows
        scopeRow.value = scope.rows.find((row) => row.userId === userId) ?? null
      }
    } catch {
      await initialFetch()
    }
  }

  const setWeekApproval = async (
    weekStart,
    approve,
    allowIncompleteWeek = false
  ) => {
    if (
      !canApprove.value ||
      approvalPending.value ||
      pendingWeeks.value.has(weekStart) ||
      mutationPending.value
    )
      return
    const week = monthWeeks.value.find((w) => w.weekStart === weekStart)
    if (!week || !Number.isSafeInteger(week.revision) || week.revision < 0)
      return

    const context = contextKey()
    const userId = selectedUserId.value
    const year = currentDate.value.getFullYear()
    const month = currentDate.value.getMonth() + 1
    const revision = week.revision
    const range = formatWeekRangeShort(week.weekStart, week.weekEnd)
    const notifications = useNotificationStore()

    if (approve && week.approvable !== true) {
      const opensText = formatApprovableAt(week.approvableAt)
      if (!canApproveEarly.value) {
        notifications.addNotification(
          opensText
            ? `Неделя ${range} ещё не завершена. Подтверждение откроется ${opensText}.`
            : `Неделя ${range} ещё не завершена.`,
          'warning'
        )
        return
      }
      if (!allowIncompleteWeek) {
        const prompt = opensText
          ? `Неделя ${range} ещё не завершена (откроется ${opensText}). Подтвердить досрочно?`
          : `Неделя ${range} ещё не завершена. Подтвердить досрочно?`
        useConfirmModal().open(() => {
          const actual = monthWeeks.value.find((w) => w.weekStart === weekStart)
          if (context !== contextKey() || actual?.revision !== revision) {
            notifications.addNotification(
              'Данные недели изменились. Проверьте актуальные данные перед подтверждением.',
              'warning'
            )
            return
          }
          return setWeekApproval(weekStart, approve, true)
        }, prompt)
        return
      }
    }

    const nextPending = new Set(pendingWeeks.value)
    nextPending.add(weekStart)
    pendingWeeks.value = nextPending
    try {
      const updated = await setTimesheetWeekApproval(
        userId,
        year,
        month,
        weekStart,
        revision,
        approve,
        allowIncompleteWeek
      )
      if (context === contextKey() && updated) {
        monthState.value = updated
      }
      notifications.addNotification(
        approve
          ? `Неделя ${range} подтверждена`
          : `Подтверждение недели ${range} снято`,
        'success'
      )
    } catch (error) {
      if (error.response?.status === 409) {
        notifications.addNotification(
          'Данные недели изменились. Проверьте актуальные данные перед повторным подтверждением.',
          'warning'
        )
      } else {
        notifications.addNotification(
          error.message || 'Не удалось сохранить подтверждение недели',
          'error'
        )
      }
    } finally {
      try {
        if (context === contextKey()) await refreshTimesheetState()
      } finally {
        const cleaned = new Set(pendingWeeks.value)
        cleaned.delete(weekStart)
        pendingWeeks.value = cleaned
      }
    }
  }

  const setApproval = async (approve, allowIncompleteWeek = false) => {
    if (!canApprove.value || approvalPending.value || mutationPending.value)
      return
    const context = contextKey()
    const userId = selectedUserId.value
    const year = currentDate.value.getFullYear()
    const month = currentDate.value.getMonth() + 1
    const notifications = useNotificationStore()

    let targetWeeks = []
    if (approve) {
      const approvablePending = monthWeeks.value.filter(
        (w) => w.status !== 'approved' && w.approvable
      )
      const incompletePending = monthWeeks.value.filter(
        (w) => w.status !== 'approved' && !w.approvable
      )

      if (allowIncompleteWeek) {
        targetWeeks = [...approvablePending, ...incompletePending]
      } else if (approvablePending.length > 0) {
        targetWeeks = approvablePending
      } else if (incompletePending.length > 0) {
        if (!canApproveEarly.value) {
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
          const changed =
            context !== contextKey() ||
            incompletePending.some((w) => {
              const actual = monthWeeks.value.find(
                (item) => item.weekStart === w.weekStart
              )
              return actual?.revision !== snapshot[w.weekStart]
            })
          if (changed) {
            notifications.addNotification(
              'Табель изменился. Проверьте актуальные данные перед подтверждением.',
              'warning'
            )
            return
          }
          return setApproval(true, true)
        }, `Незавершённые недели месяца (${incompletePending.length} нед.) ещё не открыты. Подтвердить их досрочно?`)
        return
      }
    } else {
      targetWeeks = monthWeeks.value.filter((w) => w.status === 'approved')
    }

    if (!targetWeeks.length) return

    const expectedRevisions = Object.fromEntries(
      targetWeeks.map((w) => [w.weekStart, w.revision])
    )

    approvalPending.value = true
    try {
      const updated = await setTimesheetApproval(
        userId,
        year,
        month,
        expectedRevisions,
        approve,
        allowIncompleteWeek
      )
      if (context === contextKey() && updated) {
        monthState.value = updated
      }
      notifications.addNotification(
        approve
          ? targetWeeks.length === monthWeeks.value.length
            ? 'Все недели месяца подтверждены'
            : `Подтверждено недель: ${targetWeeks.length}`
          : 'Подтверждение снято со всех недель месяца',
        'success'
      )
    } catch (error) {
      if (error.response?.status === 409) {
        notifications.addNotification(
          'Табель изменился. Проверьте актуальные данные перед повторным подтверждением.',
          'warning'
        )
      } else {
        notifications.addNotification(
          error.message || 'Не удалось сохранить подтверждение табеля',
          'error'
        )
      }
    } finally {
      try {
        if (context === contextKey()) await refreshTimesheetState()
      } finally {
        approvalPending.value = false
      }
    }
  }

  // Computed
  const currentMonthYearName = computed(() => {
    return getMonthYearName(currentDate.value)
  })

  const firstDateOfMonth = computed(() =>
    getFirstDateOfMonth(currentDate.value)
  )

  const lastDateOfMonth = computed(() => getLastDateOfMonth(currentDate.value))

  const currentMonth = computed(() => currentDate.value.getMonth() + 1)

  const currentYear = computed(() => currentDate.value.getFullYear())

  const calendarDays = computed(() => {
    return data.value
  })

  // Actions - Навигация

  const managerWrite = async (userId, operation, entities, comment) => {
    const reason = (comment ?? '').trim()
    if (!reason || [...reason].length > 4000)
      throw new Error('Укажите причину изменения: от 1 до 4000 символов.')
    if (
      loadedContext !== contextKey() ||
      mutationPending.value ||
      isLoading.value ||
      userId !== selectedUserId.value ||
      !historyReady.value ||
      scopeRow.value?.canEdit !== true
    )
      throw new Error('Обновите календарь перед изменением.')
    const month = currentMonth.value
    const year = currentYear.value
    const workId = dayTypesStore.getDayTypeIdByName('work')
    for (const entity of entities) {
      const day = data.value.find(
        (item) => historyDayKey(item.date) === historyDayKey(entity.entryDate)
      )
      if (!day || managerDayError(day))
        throw new Error(
          day
            ? managerDayError(day)
            : 'Дата не принадлежит загруженному месяцу.'
        )
      if (operation !== 'delete' && entity.dayTypeId !== workId)
        throw new Error('Руководитель может записывать только тип work.')
    }
    mutationPending.value = true
    try {
      await editTimesheetEntries(userId, year, month, operation, entities, reason)
    } catch (error) {
      useNotificationStore().addNotification(
        error.message || 'Не удалось изменить время',
        'error'
      )
      throw error
    } finally {
      try {
        if (
          userId === selectedUserId.value &&
          month === currentMonth.value &&
          year === currentYear.value
        )
          await initialFetch()
      } finally {
        mutationPending.value = false
      }
    }
  }

  const updateDay = async (daysUpdate, daysCreate, comment) => {
    const locked =
      (daysUpdate.entities.length &&
        daysLockError(daysUpdate.entities, 'edit')) ||
      (daysCreate.entities.length &&
        daysLockError(daysCreate.entities, 'create'))
    if (locked) throw new Error(locked)
    if (
      (managerOperation('edit') && daysUpdate.entities.length) ||
      (managerOperation('create') && daysCreate.entities.length)
    ) {
      if (daysUpdate.entities.length && daysCreate.entities.length)
        throw new Error(
          'Выберите отдельно новые дни или существующие записи.'
        )
      const updating = daysUpdate.entities.length > 0
      const batch = updating ? daysUpdate : daysCreate
      return managerWrite(
        batch.userId,
        updating ? 'update' : 'create',
        batch.entities,
        comment
      )
    }
    if (!daysUpdate.entities.length && !daysCreate.entities.length) return
    const context = contextKey()
    try {
      if (daysUpdate.entities.length > 0) {
        await updateUserTimeEntry(daysUpdate)
      }
      if (daysCreate.entities.length > 0) {
        await createUserTimeEntry(daysCreate)
      }
    } finally {
      if (context === contextKey()) await initialFetch()
    }
  }

  const deleteDay = async (daysDelete, comment) => {
    const locked =
      daysDelete.entryDate.length &&
      daysLockError(daysDelete.entryDate, 'delete')
    if (locked) throw new Error(locked)
    if (managerOperation('delete') && daysDelete.entryDate.length) {
      return managerWrite(
        daysDelete.userId,
        'delete',
        daysDelete.entryDate.map((entryDate) => ({ entryDate })),
        comment
      )
    }
    if (!daysDelete.entryDate.length) return
    const context = contextKey()
    try {
      await deleteUserTimeEntry(daysDelete)
    } finally {
      if (context === contextKey()) await initialFetch()
    }
  }

  const hoverBirthday = (dateHover) => {
    const d = parseDate(dateHover)
    hoveredBirthday.value = d.getDate()
  }

  const resetHoveredBirthday = () => {
    hoveredBirthday.value = null
  }

  const workingHours = computed(() =>
    statsData.value
      ? statsData.value.hours
      : { totalHours: 0, standardHours: 0 }
  )

  const workingDays = computed(() =>
    statsData.value
      ? statsData.value.workDays
      : { totalWorkDays: 0, standardWorkDays: 0 }
  )

  const viewedUser = computed(() =>
    selectedUser.value?.id === selectedUserId.value
      ? selectedUser.value
      : userStore.usersAll.find((u) => u.id === selectedUserId.value)
  )

  const viewedGenderId = computed(() => parseGenderId(viewedUser.value))

  const viewedIndividualStandard = computed(() =>
    individualStandards.value.find(
      (s) => s.month === currentMonth.value && s.gender === viewedGenderId.value
    )
  )

  const plannedHours = computed(() => {
    if (!viewedGenderId.value) return null
    return plannedMonthHours(
      calendarDays.value,
      viewedGenderId.value,
      viewedIndividualStandard.value,
      dayTypesStore.getDayTypeIdByName('preholiday')
    )
  })

  const effectiveStandardHours = computed(() => {
    const standard = workingHours.value.standardHours
    if (!viewedGenderId.value) return standard

    const vacationTypeId = dayTypesStore.getDayTypeIdByName('vacation')
    const vacationNorm = vacationNormHours(
      calendarDays.value,
      vacationTypeId,
      viewedGenderId.value,
      viewedIndividualStandard.value,
      dayTypesStore.getDayTypeIdByName('preholiday')
    )
    const effective = Math.max(0, standard - vacationNorm)
    return viewedIndividualStandard.value?.standardDays && vacationNorm > 0
      ? Math.round(effective)
      : effective
  })

  const otherDays = computed(() =>
    statsData.value
      ? {
          officeDays: statsData.value.officeDays,
          remoteDays: statsData.value.remoteDays,
          vacationDays: statsData.value.vacationDays,
          medicalDays: statsData.value.medicalDays,
          timeoffDays: statsData.value.timeoffDays,
          decreeDays: statsData.value.decreeDays,
        }
      : {
          officeDays: { count: 0 },
          remoteDays: { count: 0 },
          vacationDays: { count: 0 },
          medicalDays: { count: 0 },
          timeoffDays: { count: 0 },
          decreeDays: { count: 0 },
        }
  )

  return {
    // State
    currentDate,
    isLoading,
    prevMonthDays,
    nextMonthDays,
    data,
    statsData,
    individualStandards,
    selectedUserId,
    selectedUser,
    canSelectEmployees,
    employeeOptions,
    employeesError,
    hoveredBirthday,
    timeHistory,
    historyReady,
    historyError,
    monthState,
    monthWeeks,
    isManagerCalendar,
    mutationPending,
    canApprove,
    canApproveEarly,
    approvalPending,
    pendingWeeks,
    isWeekPending,
    setApproval,
    setWeekApproval,
    weekForDay,
    isDayApproved,
    approvedDayEditError,
    isDayLocked,
    daysLockError,
    hasAnyLockedWeek,
    allWeeksLocked,
    approverName,
    managerOperation,
    managerDayError,
    historyForDay,
    managerChangedDay,
    canViewTimeHistory,
    canViewManagerChangeMark,

    // Computed
    currentMonth,
    currentYear,
    currentMonthYearName,
    firstDateOfMonth,
    lastDateOfMonth,
    calendarDays,
    workingHours,
    workingDays,
    otherDays,
    viewedGenderId,
    viewedIndividualStandard,
    plannedHours,
    effectiveStandardHours,

    // Actions
    updateDay,
    deleteDay,
    initialFetch,
    init,
    hoverBirthday,
    resetHoveredBirthday,
  }
})
