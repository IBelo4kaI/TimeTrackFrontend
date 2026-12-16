export const historyDayKey = (value) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10)
}
export const historyId = (value) =>
  typeof value === 'string' ? value : value?.Valid ? value.String : null

const historyInt = (value) =>
  Number.isSafeInteger(value)
    ? value
    : value?.Valid && Number.isSafeInteger(value.Int64)
      ? value.Int64
      : null

export const historyEventAfterApproval = (event, approvedRevision) => {
  if (!Number.isSafeInteger(approvedRevision) || approvedRevision < 0)
    return false
  const weekRev = historyInt(event.weekRevision)
  const revision = weekRev !== null ? weekRev : historyInt(event.monthRevision)
  return revision !== null && revision > approvedRevision
}
