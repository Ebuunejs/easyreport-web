import React, { useEffect, useState } from 'react';
import {
  Alert, Autocomplete, Box, Button, Chip, Dialog, DialogActions, DialogContent,
  DialogTitle, IconButton, InputAdornment, LinearProgress, Paper, Stack, Tab,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tabs, TextField, Typography
} from '@mui/material';
import Add from '@mui/icons-material/Add';
import ArrowDropDown from '@mui/icons-material/ArrowDropDown';
import { Menu, MenuItem } from '@mui/material';
import DeleteOutline from '@mui/icons-material/DeleteOutline';
import Search from '@mui/icons-material/Search';
import { addDays, format, parseISO, isValid } from 'date-fns';
import api from '../api/axios';
import { invoiceChanged, needsReminder, nextDay, outstanding, reminderDate, today } from '../invoiceDates';

const labels = { draft: 'Entwurf', open: 'Offen', partial: 'Teilbezahlt', paid: 'Bezahlt', late: 'Überfällig' };
const colors = { draft: 'default', open: 'info', partial: 'warning', paid: 'success', late: 'error' };
const iso = date => format(date, 'yyyy-MM-dd');
const dateText = date => date.split('-').reverse().join('.');
const money = cents => (cents / 100).toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cents = value => Math.round(Number(value) * 100);
const lineTotal = item => Math.floor((cents(item.quantity) * cents(item.price) + 50) / 100);
const late = row => outstanding(row) && row.due_on < today();
const blank = { description: '', quantity: 1, price: '' };

export function filterInvoices(rows, tab, query) {
  const terms = query.toLowerCase().trim().split(/\s+/);
  return rows.filter(row => {
    if (tab === 'reminders' && !needsReminder(row)) return false;
    if (tab === 'outstanding' && !outstanding(row)) return false;
    if (tab === 'late' && !late(row)) return false;
    if (labels[tab] && tab !== 'late' && row.status !== tab) return false;
    const text = [row.number, row.customer_name, row.title, labels[row.status], dateText(row.issued_on),
      dateText(row.due_on), money(row.net_cents), money(row.gross_cents), ...row.items.map(i => i.description)]
      .join(' ').toLowerCase();
    return terms.every(term => text.includes(term));
  });
}

function InvoiceDialog({ row, customers, issuers, close, saved }) {
  const [form, setForm] = useState(() => row ? {
    ...row, vat: row.vat_basis_points / 100,
    items: row.items.map(i => {
      if (i.type === 'discount') return { ...i, value: i.value / 100 };
      if (i.type === 'skonto') return { ...i, rate: i.rate / 100 };
      return { ...i, price: i.price_cents / 100 };
    })
  } : {
    issued_on: iso(new Date()), due_on: iso(addDays(new Date(), 30)), title: '',
    vat: 8.1, items: [blank], status: 'draft',
    company_id: issuers.length === 1 ? issuers[0].id : ''
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const editable = form.status === 'draft';
  const [addAnchor, setAddAnchor] = useState(null);
  const skonto = form.items.find(i => i.type === 'skonto');
  const lines = form.items.filter(i => i.type !== 'skonto');
  let net = 0;
  let invalidDiscount = false;
  const amounts = lines.map(item => {
    const amount = item.type !== 'discount' ? lineTotal(item) : item.unit === 'percent'
      ? -Math.round(net * cents(item.value) / 10000) : -cents(item.value);
    if (item.type === 'discount' && (!net || -amount > net)) invalidDiscount = true;
    net += amount;
    return amount;
  });
  const tax = Math.round(net * cents(form.vat) / 10000);
  const gross = editable ? Math.round((net + tax) / 5) * 5 : form.gross_cents;
  const rounding = gross - net - tax;
  const until = skonto && addDays(parseISO(form.issued_on), Number(skonto.days));
  const deadline = until && isValid(until) ? iso(until) : '';
  const payable = skonto && Math.round(gross * (10000 - cents(skonto.rate)) / 50000) * 5;
  const invalidSkonto = skonto && (!deadline || deadline > form.due_on || payable <= 0 || payable >= gross);
  const change = patch => setForm({ ...form, ...patch, dirty: true });
  function addItem(item) {
    change({ items: [...lines, item, ...(skonto ? [skonto] : [])] });
    setAddAnchor(null);
  }
  const options = row ? [{ id: row.customer_id, company_name: row.customer_name },
    ...customers.filter(c => c.id !== row.customer_id)] : customers;
  const field = (key, label, type = 'text', limits = {}, item = form, index) => (
    <TextField fullWidth size="small" disabled={!editable || busy} type={type} label={label}
      required={key !== 'title'} value={item[key] ?? ''} inputProps={limits} InputLabelProps={{ shrink: true }}
      onChange={e => {
        const patch = { [key]: e.target.value };
        if (index === undefined) change(patch);
        else change({ items: form.items.map((line, n) => n === index ? { ...line, ...patch } : line) });
      }} />
  );

  async function save(status) {
    if (busy || invalidDiscount || invalidSkonto) return;
    setBusy(true);
    setError('');
    try {
      const payload = {
        company_id: form.company_id,
        customer_id: form.customer_id, issued_on: form.issued_on, due_on: form.due_on,
        reminder_on: form.reminder_on || null,
        title: form.title, vat_basis_points: cents(form.vat),
        items: form.items.map(i => {
          if (i.type === 'discount') return { type: i.type, unit: i.unit, value: cents(i.value) };
          if (i.type === 'skonto') return { type: i.type, rate: cents(i.rate), days: Number(i.days) };
          return { description: i.description.trim(), quantity: Number(i.quantity), price_cents: cents(i.price) };
        })
      };
      const url = '/invoices/' + row?.id;
      const result = status ? await api.patch(url, { status })
        : row ? await api.put(url, payload) : await api.post('/invoices', payload);
      saved(result.data);
    } catch (e) {
      setError(e.response?.status === 409 ? 'Der Status hat sich geändert. Bitte die Seite neu laden.'
        : e.response?.data?.message || 'Speichern fehlgeschlagen. Bitte Kunde, Datum und Positionen prüfen.');
      setBusy(false);
    }
  }

  return <Dialog open fullWidth maxWidth="md" onClose={busy ? undefined : close}>
    <DialogTitle>{row ? row.number + ' · ' + labels[row.status] : 'Neue Rechnung'}</DialogTitle>
    <Box component="form" sx={{ overflow: 'auto' }} onSubmit={e => { e.preventDefault(); if (editable) save(); }}>
      <DialogContent dividers>
        <Stack spacing={3}>
          {editable && !customers.length && <Alert severity="info">Bitte zuerst unter „Kunden“ einen Kunden anlegen.</Alert>}
          {editable && !issuers.length && <Alert severity="info">Bitte unter „Firmen“ eine aktive Firma anlegen.</Alert>}
          {!editable && form.issuer_name ? <TextField label="Absenderfirma" value={form.issuer_name} disabled size="small" /> :
          <TextField select required fullWidth size="small" label="Absenderfirma" disabled={!editable || busy}
            value={form.company_id ?? ''} onChange={e => change({ company_id: e.target.value })}>
            {issuers.map(c => <MenuItem key={c.id} value={c.id}>
              {c.name} · {c.subcontractor ? 'Subunternehmen' : 'Hauptfirma'}
            </MenuItem>)}
          </TextField>}
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <Autocomplete fullWidth size="small" options={options} disabled={!editable || busy}
              value={options.find(c => c.id === form.customer_id) || null}
              getOptionLabel={c => c.company_name} getOptionKey={c => c.id}
              onChange={(_, c) => change({ customer_id: c?.id })}
              renderInput={params => <TextField {...params} required label="Kunde" />} />
            {field('title', 'Titel (optional)', 'text', { maxLength: 255 })}
          </Stack>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            {field('issued_on', 'Rechnungsdatum', 'date')}
            {field('due_on', 'Fällig bis', 'date', { min: form.issued_on })}
            {field('vat', 'MWST (%)', 'number', { min: 0, max: 100, step: 0.01 })}
          </Stack>
          <TextField type="date" size="small" label="Mahnung ab" disabled={!editable || busy}
            value={form.reminder_on || ''} inputProps={{ min: nextDay(form.due_on) }} InputLabelProps={{ shrink: true }}
            onChange={e => change({ reminder_on: e.target.value })}
            helperText={form.reminder_on ? 'Interne Erinnerung bei ausstehender Zahlung.'
              : 'Automatisch am Tag nach der Fälligkeit' + (form.due_on ? ' (' + dateText(nextDay(form.due_on)) + ')' : '')} />
          <Typography variant="h6">Positionen</Typography>
          {lines.map((item, index) => <Box key={index} sx={{ display: 'grid', alignItems: 'center', gap: 1,
            gridTemplateColumns: { xs: '1fr 1fr auto', md: '1fr 100px 155px 130px 40px' } }}>
            {item.type === 'discount' ? <>
              <Box sx={{ gridColumn: { xs: '1 / -1', md: 'auto' } }}>
                <Typography fontWeight={600}>Rabatt</Typography>
                <Typography variant="caption" color="text.secondary">Auf die bisherige Nettosumme</Typography>
              </Box>
              <TextField select size="small" label="Einheit" disabled={!editable || busy} value={item.unit}
                onChange={e => change({ items: form.items.map((line, n) => n === index ? { ...line, unit: e.target.value } : line) })}>
                <MenuItem value="percent">%</MenuItem><MenuItem value="chf">CHF</MenuItem>
              </TextField>
              {field('value', item.unit === 'percent' ? 'Rabatt (%)' : 'Rabatt (CHF)', 'number',
                { min: 0.01, max: item.unit === 'percent' ? 100 : 1000000000, step: 0.01 }, item, index)}
            </> : <>
            <Box sx={{ gridColumn: { xs: '1 / -1', md: 'auto' } }}>
              {field('description', 'Beschreibung', 'text', { maxLength: 1000, pattern: '.*\\S.*' }, item, index)}
            </Box>
            {field('quantity', 'Menge', 'number', { min: 0.01, max: 100000, step: 0.01 }, item, index)}
            {field('price', 'Einzelpreis (CHF)', 'number', { min: 0, max: 1000000, step: 0.01 }, item, index)}
            </>}
            <Typography align="right">{money(amounts[index])}</Typography>
            {editable && <IconButton aria-label={item.type === 'discount' ? 'Rabatt entfernen' : 'Position entfernen'}
              disabled={busy || (index === 0 && (lines.length === 1 || lines[1]?.type === 'discount'))}
              onClick={() => change({ items: form.items.filter((_, n) => n !== index) })}><DeleteOutline /></IconButton>}
          </Box>)}
          {editable && <Button sx={{ alignSelf: 'start' }} disabled={busy || form.items.length >= 100}
            startIcon={<Add />} endIcon={<ArrowDropDown />} aria-haspopup="menu"
            onClick={event => setAddAnchor(event.currentTarget)}>Position hinzufügen</Button>}
          <Menu open={!!addAnchor} anchorEl={addAnchor} onClose={() => setAddAnchor(null)}>
            <MenuItem onClick={() => addItem(blank)}>Position</MenuItem>
            <MenuItem onClick={() => addItem({ type: 'discount', unit: 'percent', value: '' })}>Rabatt</MenuItem>
            <MenuItem disabled={!!skonto} onClick={() => addItem({ type: 'skonto', rate: 2, days: 10 })}>Skonto</MenuItem>
          </Menu>
          {invalidDiscount && <Alert severity="warning">Der Rabatt benötigt eine positive Zwischensumme und darf diese nicht übersteigen.</Alert>}
          <Box sx={{ alignSelf: 'end', width: '100%', maxWidth: 320, fontVariantNumeric: 'tabular-nums' }}>
            {[['Netto', net], ['MWST', tax], ...(rounding ? [['Rundung', rounding]] : []), ['Total CHF', gross]].map(([name, value]) =>
              <Stack key={name} direction="row" justifyContent="space-between" sx={{ py: 0.6,
                borderTop: name === 'Total CHF' ? 1 : 0, borderColor: 'divider', fontWeight: name === 'Total CHF' ? 700 : 400 }}>
                <span>{name}</span><span>{money(value)}</span>
              </Stack>)}
          </Box>
          {skonto && <Stack spacing={2} sx={{ borderTop: 1, borderColor: 'divider', pt: 2 }}>
            <Stack direction="row" spacing={1}>
              {field('rate', 'Skonto (%)', 'number', { min: 0.01, max: 99.99, step: 0.01 }, skonto, lines.length)}
              {field('days', 'Frist in Tagen', 'number', { min: 1, max: 365, step: 1 }, skonto, lines.length)}
              {editable && <IconButton aria-label="Skonto entfernen" disabled={busy} onClick={() => change({ items: lines })}><DeleteOutline /></IconButton>}
            </Stack>
            {invalidSkonto ? <Alert severity="warning">{deadline > form.due_on
              ? 'Die Skontofrist darf nicht nach der Fälligkeit enden.' : 'Bitte Betrag und Skontosatz prüfen.'}</Alert>
              : <Typography>Bei Zahlung bis {dateText(deadline)} mit Skonto zahlen Sie <strong>CHF {money(payable)}</strong>. Der QR-Code enthält den regulären Betrag.</Typography>}
          </Stack>}
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', gap: 1, p: 2 }}>
        <Button disabled={busy} onClick={close}>{editable ? 'Abbrechen' : 'Schliessen'}</Button>
        {row && editable && !form.dirty && issuers.some(c => c.id === form.company_id) &&
          <Button disabled={busy} onClick={() => save('open')}>Als gestellt markieren</Button>}
        {form.status === 'open' && <Button disabled={busy} onClick={() => save('partial')}>Teilbezahlt</Button>}
        {['open', 'partial'].includes(form.status) && <Button variant="contained" disabled={busy} onClick={() => save('paid')}>Als bezahlt markieren</Button>}
        {editable && <Button type="submit" variant="contained" disabled={busy || invalidDiscount || !!invalidSkonto || !form.customer_id || !issuers.some(c => c.id === form.company_id)}>Entwurf speichern</Button>}
      </DialogActions>
    </Box>
  </Dialog>;
}

function Preview({ row, close }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    let objectUrl;
    api.get('/invoices/' + row.id + '/pdf', { responseType: 'blob' }).then(({ data }) => {
      if (!active) return;
      objectUrl = URL.createObjectURL(data);
      setUrl(objectUrl);
    }).catch(async e => {
      let message = 'PDF konnte nicht geladen werden.';
      try {
        const payload = JSON.parse(await e.response.data.text());
        if (e.response.status === 422) message = payload.message;
      } catch { /* Netzwerkfehler */ }
      if (active) setError(message);
    });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [row.id]);
  return <Dialog open fullWidth maxWidth="lg" onClose={close}>
    <DialogTitle>Vorschau · {row.number} · {labels[row.status]}</DialogTitle>
    <DialogContent dividers sx={{ p: 0 }}>
      {error ? <Alert severity="warning">{error}</Alert> : url ?
        <Box component="iframe" title="Rechnung als PDF" src={url} sx={{ width: '100%', height: '72vh', display: 'block', border: 0 }} />
        : <LinearProgress />}
    </DialogContent>
    <DialogActions>
      <Button onClick={close}>Schliessen</Button>
      {url && <Button variant="contained" href={url} download={row.number + '.pdf'}>PDF herunterladen</Button>}
    </DialogActions>
  </Dialog>;
}

function DeleteDraft({ row, close, removed }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function remove() {
    setBusy(true);
    try {
      await api.delete('/invoices/' + row.id);
      removed(row.id);
    } catch (e) {
      setError(e.response?.status === 409 ? 'Nur Entwürfe können gelöscht werden. Bitte die Liste neu laden.'
        : 'Der Entwurf konnte nicht gelöscht werden.');
      setBusy(false);
    }
  }
  return <Dialog open onClose={busy ? undefined : close}>
    <DialogTitle>Entwurf löschen?</DialogTitle>
    <DialogContent>
      Rechnung {row.number} für {row.customer_name} über CHF {money(row.gross_cents)} aus der Liste entfernen?
      {error && <Alert severity="error">{error}</Alert>}
    </DialogContent>
    <DialogActions>
      <Button disabled={busy} onClick={close}>Abbrechen</Button>
      <Button disabled={busy} color="error" variant="contained" onClick={remove}>Löschen</Button>
    </DialogActions>
  </Dialog>;
}

export default function Invoices({ filter, onFilter } = {}) {
  const [rows, setRows] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [issuers, setIssuers] = useState([]);
  const [localTab, setLocalTab] = useState('all');
  const tab = onFilter ? filter || 'all' : localTab;
  const setTab = onFilter || setLocalTab;
  const [, setDay] = useState(today);
  useEffect(() => {
    const timer = setInterval(() => setDay(today()), 60000);
    return () => clearInterval(timer);
  }, []);
  const [query, setQuery] = useState('');
  useEffect(() => { setQuery(''); }, [filter]);
  const [dialog, setDialog] = useState(null);
  const [menu, setMenu] = useState(null);
  const close = () => setDialog(null);
  function selectAction(action) {
    setDialog({ action, row: menu.row });
    setMenu(null);
  }
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [issuerError, setIssuerError] = useState(false);
  const [issuersLoading, setIssuersLoading] = useState(true);
  async function loadIssuers() {
    setIssuersLoading(true);
    setIssuerError(false);
    try {
      const { data } = await api.get('/invoice-issuers');
      if (!Array.isArray(data)) throw new Error();
      setIssuers(data);
    } catch {
      setIssuers([]);
      setIssuerError(true);
    } finally {
      setIssuersLoading(false);
    }
  }
  async function load() {
    setFailed(false);
    setLoading(true);
    try {
      const invoicesRequest = api.get('/invoices');
      const customersRequest = api.get('/customers');
      loadIssuers();
      const [invoices, clients] = await Promise.all([invoicesRequest, customersRequest]);
      setRows(invoices.data);
      setCustomers(clients.data);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);
  const visible = filterInvoices(rows, tab, query);
  function saved(record) {
    window.dispatchEvent(new Event(invoiceChanged));
    setRows(current => [record, ...current.filter(r => r.id !== record.id)]
      .sort((a, b) => b.issued_on.localeCompare(a.issued_on) || b.id - a.id));
    if (!dialog.row) { setTab('all'); setQuery(''); }
    setDialog(null);
  }
  return <Stack spacing={3} sx={{ minWidth: 0 }}>
    <Stack direction="row" justifyContent="space-between" alignItems="center">
      <Typography variant="h5" fontWeight={600}>Rechnungen</Typography>
      <Button variant="contained" color="success" startIcon={<Add />} disabled={loading || failed || issuerError || issuersLoading}
        onClick={() => setDialog({})}>Neue Rechnung</Button>
    </Stack>
    {issuerError && <Alert severity="warning" action={<Button onClick={loadIssuers}>Erneut laden</Button>}>
      Absenderfirmen konnten nicht geladen werden. Die Rechnungsliste bleibt verfügbar.
    </Alert>}
    <Paper variant="outlined">
      <Stack direction={{ xs: 'column-reverse', lg: 'row' }} justifyContent="space-between" gap={2} sx={{ p: 2 }}>
        <Tabs variant="scrollable" allowScrollButtonsMobile value={tab} onChange={(_, value) => setTab(value)}>
          {Object.entries({ all: 'Alle', outstanding: 'Ausstehend', reminders: 'Mahnungen', ...labels, draft: 'Entwürfe' }).map(([value, label]) =>
            <Tab key={value} value={value} label={label} sx={{ textTransform: 'none' }} />)}
        </Tabs>
        <TextField type="search" size="small" label="Rechnungen suchen" placeholder="Nummer, Kunde, Titel …"
          value={query} onChange={e => setQuery(e.target.value)}
          InputProps={{ startAdornment: <InputAdornment position="start"><Search /></InputAdornment> }} />
      </Stack>
      {loading ? <LinearProgress /> : failed ? <Alert severity="error" action={<Button onClick={load}>Erneut laden</Button>}>
        Rechnungen konnten nicht geladen werden.</Alert> :
        <TableContainer>
          <Table size="small" sx={{ '& th': { fontWeight: 600 }, '& td, & th': { whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' },
            '& tbody tr:nth-of-type(odd)': { bgcolor: 'action.hover' } }}>
            <TableHead><TableRow>
              {['Datum ↓', 'Nr.', 'Status', 'Fällig bis', 'Kunde', 'Titel', 'Netto CHF', 'Brutto CHF'].map((name, i) =>
                <TableCell key={name} align={i >= 6 ? 'right' : 'left'}>{name}</TableCell>)}
              <TableCell align="right">Aktionen</TableCell>
            </TableRow></TableHead>
            <TableBody>
              {visible.map(r => <TableRow hover key={r.id} onClick={() => setDialog({ row: r })} sx={{ cursor: 'pointer' }}>
                <TableCell>{dateText(r.issued_on)}</TableCell>
                <TableCell><Button sx={{ p: 0 }} onClick={() => setDialog({ row: r })}>{r.number}</Button></TableCell>
                <TableCell><Chip size="small" color={colors[r.status]} label={labels[r.status]} /></TableCell>
                <TableCell>{dateText(r.due_on)} {late(r) && <Chip size="small" color="error" label="Überfällig" />}
                  {outstanding(r) && <Typography display="block" variant="caption" color={needsReminder(r) ? 'error.main' : 'text.secondary'}>
                    Mahnung ab {dateText(reminderDate(r))}
                  </Typography>}
                </TableCell>
                <TableCell>{r.customer_name}</TableCell><TableCell>{r.title}</TableCell>
                <TableCell align="right">{money(r.net_cents)}</TableCell>
                <TableCell align="right" sx={{ fontWeight: 600 }}>{money(r.gross_cents)}</TableCell>
                <TableCell align="right">
                  <Button size="small" variant="outlined" aria-haspopup="menu" aria-label={'Aktionen für ' + r.number}
                    endIcon={<ArrowDropDown />} onClick={event => {
                      event.stopPropagation();
                      setMenu({ anchor: event.currentTarget, row: r });
                    }}>Aktionen</Button>
                </TableCell>
              </TableRow>)}
              {!visible.length && <TableRow><TableCell colSpan={9} align="center" sx={{ py: 6 }}>
                {rows.length ? 'Keine passenden Rechnungen gefunden.' : 'Noch keine Rechnungen vorhanden.'}
              </TableCell></TableRow>}
            </TableBody>
          </Table>
        </TableContainer>}
    </Paper>
    <Menu open={!!menu} anchorEl={menu?.anchor} onClose={() => setMenu(null)}>
      <MenuItem onClick={() => selectAction('preview')}>Vorschau</MenuItem>
      <MenuItem disabled={menu?.row.status !== 'draft'} onClick={() => selectAction('edit')}>Bearbeiten</MenuItem>
      <MenuItem disabled={menu?.row.status !== 'draft'} sx={{ color: 'error.main' }}
        onClick={() => selectAction('delete')}>Löschen</MenuItem>
    </Menu>
    {dialog && (dialog.action === 'preview' ? <Preview row={dialog.row} close={close} />
      : dialog.action === 'delete' ? <DeleteDraft row={dialog.row} close={close} removed={id => {
        setRows(current => current.filter(r => r.id !== id));
        close();
      }} />
      : <InvoiceDialog row={dialog.row} customers={customers} issuers={issuers} close={close} saved={saved} />)}
  </Stack>;
}
