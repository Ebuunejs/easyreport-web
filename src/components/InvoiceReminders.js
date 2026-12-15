import React, { useEffect, useState } from 'react';
import { Alert, Box, Button, ButtonBase, IconButton, Paper, Stack, Typography } from '@mui/material';
import Close from '@mui/icons-material/Close';
import ArrowForward from '@mui/icons-material/ArrowForward';
import ReceiptLongOutlined from '@mui/icons-material/ReceiptLongOutlined';
import NotificationsActiveOutlined from '@mui/icons-material/NotificationsActiveOutlined';
import { Link } from 'react-router-dom';
import api, { getTenantSlug } from '../api/axios';
import { invoiceChanged, needsReminder, outstanding, reminderDate, today } from '../invoiceDates';

function Summary({ title, count, detail, filter, color, icon }) {
  return <Paper variant="outlined" sx={{ borderRadius: 3, minWidth: 0 }}>
    <ButtonBase component={Link} to={'/invoices?filter=' + filter}
      sx={{ width: '100%', p: 2, gap: 2, textAlign: 'left', justifyContent: 'start', borderRadius: 3 }}>
      <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: color + '14', color, display: 'flex' }}>{icon}</Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography component="span" fontWeight={600}>{title}</Typography>
        <Typography variant="h4" fontWeight={800} color={color}>{count ?? '–'}</Typography>
        <Typography variant="body2" color="text.secondary" noWrap>{detail}</Typography>
      </Box>
      <ArrowForward color="action" />
    </ButtonBase>
  </Paper>;
}

export default function InvoiceReminders({ userId, dashboard }) {
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const [day, setDay] = useState(today);
  const [retry, setRetry] = useState(0);
  const key = ['invoice-reminders', getTenantSlug(), userId].join(':');
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(key); } catch { return null; }
  });

  useEffect(() => {
    let controller;
    async function refresh(event) {
      setDay(today());
      if (document.hidden && event?.type !== invoiceChanged) return;
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const { data } = await api.get('/invoices', { params: { outstanding: 1 }, signal: request.signal });
        if (request.signal.aborted) return;
        setRows(data.filter(outstanding));
        setFailed(false);
      } catch {
        if (!request.signal.aborted) setFailed(true);
      }
    }
    refresh();
    const timer = setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener(invoiceChanged, refresh);
    return () => {
      controller?.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener(invoiceChanged, refresh);
    };
  }, [dashboard, retry]);

  if (failed) return dashboard ? <Alert severity="warning" sx={{ mb: 2 }}
    action={<Button onClick={() => setRetry(n => n + 1)}>Erneut laden</Button>}>
    Offene Rechnungen und Mahnungen konnten nicht geladen werden.
  </Alert> : null;

  const due = (rows || []).filter(r => needsReminder(r, day))
    .sort((a, b) => reminderDate(a).localeCompare(reminderDate(b)));
  const signature = r => day + ':' + r.id + '/' + reminderDate(r);
  const hidden = new Set((dismissed || '').split(','));
  const pending = due.filter(r => !hidden.has(signature(r)));
  const show = pending.length > 0;
  function dismiss() {
    const value = due.map(signature).join(',');
    setDismissed(value);
    try { localStorage.setItem(key, value); } catch { /* Nur bis zum Neuladen ausblenden. */ }
  }
  if (!dashboard && !show) return null;
  const partial = rows?.filter(r => r.status === 'partial').length;
  return <Stack spacing={2} sx={{ mb: 3 }}>
    {show && <Alert severity="warning" action={<IconButton size="small" aria-label="Für heute ausblenden" onClick={dismiss}><Close /></IconButton>}>
      <Typography fontWeight={700}>{pending.length === 1 ? 'Eine Mahnung ist fällig' : pending.length + ' Mahnungen sind fällig'}</Typography>
      {pending[0].number} · {pending[0].customer_name} · Zahlungsziel {pending[0].due_on.split('-').reverse().join('.')}
      <Button component={Link} to="/invoices?filter=reminders" size="small" color="inherit" sx={{ ml: 1 }}>Mahnungen prüfen</Button>
    </Alert>}
    {dashboard && <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
      <Summary title="Offene Rechnungen" count={rows?.length} filter="outstanding" color="#2359a6"
        icon={<ReceiptLongOutlined />} detail={!rows ? 'Wird geladen …' : partial ? partial + ' davon teilbezahlt' : 'Alle ausstehenden Rechnungen'} />
      <Summary title="Mahnungen" count={rows && due.length} filter="reminders" color={due.length ? '#b54708' : '#267055'}
        icon={<NotificationsActiveOutlined />} detail={!rows ? 'Wird geladen …' : due.length
          ? 'Älteste Frist am ' + reminderDate(due[0]).split('-').reverse().join('.') : 'Keine Mahnung fällig'} />
    </Box>}
  </Stack>;
}
