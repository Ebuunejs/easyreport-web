import { addDays, format, parseISO } from 'date-fns';

const zurich = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Zurich', year: 'numeric', month: '2-digit', day: '2-digit'
});
export const today = () => zurich.format(new Date());
export const outstanding = row => ['open', 'partial'].includes(row.status);
export const nextDay = value => value ? format(addDays(parseISO(value), 1), 'yyyy-MM-dd') : '';
export const reminderDate = row => row.reminder_on || nextDay(row.due_on);
export const needsReminder = (row, day = today()) => outstanding(row) && !!row.due_on && reminderDate(row) <= day;
export const invoiceChanged = 'easyreport:invoice-changed';
