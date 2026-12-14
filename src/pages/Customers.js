import React, { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle,
  IconButton, LinearProgress, MenuItem, Paper, Stack, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, TextField, Typography
} from '@mui/material';
import { Add, DeleteOutline, EditOutlined } from '@mui/icons-material';
import api from '../api/axios';

const fields = [
  ['company_name', 'Firmenname'],
  ['salutation', 'Anrede', 10],
  ['contact_name', 'Ansprechperson'],
  ['email', 'E-Mail'],
  ['phone', 'Telefon', 50],
  ['address', 'Strasse und Hausnummer'],
  ['postal_code', 'PLZ', 20],
  ['city', 'Ort'],
  ['country', 'Land'],
  ['notes', 'Notizen', 5000]
];

export function filterCustomers(rows, query) {
  const terms = query.trim().toLowerCase().split(/\s+/);
  return rows.filter(row => {
    const text = fields.map(([key]) => row[key]).join(' ').toLowerCase();
    return terms.every(term => text.includes(term));
  });
}

export default function Customers() {
  const [rows, setRows] = useState([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [invalid, setInvalid] = useState({});

  async function load() {
    setLoading(true);
    setFailed(false);
    try {
      const { data } = await api.get('/customers');
      if (!Array.isArray(data)) throw new Error();
      setRows(data);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  function open(row = { country: 'Schweiz' }, remove = false) {
    setDialog({ row, remove });
    setInvalid({});
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const { row, remove } = dialog;
    setBusy(true);
    setError('');
    setInvalid({});
    try {
      if (remove) {
        await api.delete('/customers/' + row.id);
        setRows(current => current.filter(item => item.id !== row.id));
      } else {
        const payload = Object.fromEntries(fields.map(([key]) => [key, row[key]?.trim() || null]));
        const { data } = row.id
          ? await api.put('/customers/' + row.id, payload)
          : await api.post('/customers', payload);
        setRows(current => [...current.filter(item => item.id !== data.id), data]
          .sort((a, b) => a.company_name.localeCompare(b.company_name, 'de-CH')));
        if (!row.id) setQuery('');
      }
      setDialog(null);
    } catch (err) {
      const errors = err.response?.data?.errors;
      setInvalid(errors || {});
      setError(errors ? 'Bitte prüfe die markierten Felder.' :
        'Die Änderung konnte nicht gespeichert werden. Bitte versuche es erneut.');
    } finally {
      setBusy(false);
    }
  }

  const visible = filterCustomers(rows, query);
  return (
    <Stack spacing={2}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={2}>
        <Typography variant="h5" fontWeight={600}>Kunden</Typography>
        <Button variant="contained" startIcon={<Add />} disabled={loading || failed}
          onClick={() => open()}>Kunde erstellen</Button>
      </Stack>
      <TextField label="Kunden suchen" placeholder="Firma, Ansprechperson, E-Mail oder Ort"
        type="search" size="small" value={query} onChange={e => setQuery(e.target.value)} />
      {loading ? <LinearProgress /> : failed ? (
        <Alert severity="error" action={<Button onClick={load}>Erneut versuchen</Button>}>
          Kunden konnten nicht geladen werden.
        </Alert>
      ) : !visible.length ? (
        <Alert severity="info">{rows.length ? 'Keine passenden Kunden gefunden.' : 'Noch keine Kunden erfasst.'}</Alert>
      ) : (
        <TableContainer component={Paper} variant="outlined">
          <Table>
            <TableHead><TableRow>
              {['Firma', 'Ansprechperson', 'Kontakt', 'Adresse', 'Aktionen'].map(label =>
                <TableCell key={label}>{label}</TableCell>)}
            </TableRow></TableHead>
            <TableBody>
              {visible.map(row => (
                <TableRow hover key={row.id}>
                  <TableCell><strong>{row.company_name}</strong></TableCell>
                  <TableCell>{[row.salutation, row.contact_name].filter(Boolean).join(' ')}</TableCell>
                  <TableCell>{row.email}<br />{row.phone}</TableCell>
                  <TableCell>{row.address}<br />{row.postal_code} {row.city}<br />{row.country}</TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    <IconButton aria-label={row.company_name + ' bearbeiten'} onClick={() => open(row)}>
                      <EditOutlined />
                    </IconButton>
                    <IconButton color="error" aria-label={row.company_name + ' löschen'} onClick={() => open(row, true)}>
                      <DeleteOutline />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
      {dialog && (
        <Dialog open fullWidth maxWidth="sm" onClose={() => !busy && setDialog(null)}>
          <form onSubmit={submit}>
            <DialogTitle>{dialog.remove ? 'Kunde löschen?' : dialog.row.id ? 'Kunde bearbeiten' : 'Kunde erstellen'}</DialogTitle>
            <DialogContent dividers>
              {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
              {dialog.remove ? (
                <Typography>„{dialog.row.company_name}“ aus der Kundenliste entfernen?</Typography>
              ) : (
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 2fr' }, gap: 2, pt: 1 }}>
                  {fields.map(([key, label, maxLength = 255]) => (
                    <TextField key={key} label={label} size="small" disabled={busy}
                      required={key === 'company_name'} select={key === 'salutation'}
                      type={key === 'email' ? 'email' : key === 'phone' ? 'tel' : 'text'}
                      multiline={key === 'notes'} minRows={key === 'notes' ? 3 : undefined}
                      inputProps={{ maxLength }} value={dialog.row[key] ?? ''}
                      error={Boolean(invalid[key])} helperText={invalid[key] && 'Bitte Eingabe prüfen'}
                      sx={{ gridColumn: ['salutation', 'contact_name', 'postal_code', 'city'].includes(key) ? 'auto' : '1 / -1' }}
                      onChange={e => setDialog({ ...dialog, row: { ...dialog.row, [key]: e.target.value } })}>
                      {key === 'salutation' && ['', 'Herr', 'Frau'].map(value =>
                        <MenuItem key={value} value={value}>{value || 'Keine Anrede'}</MenuItem>)}
                    </TextField>
                  ))}
                </Box>
              )}
            </DialogContent>
            <DialogActions>
              <Button disabled={busy} onClick={() => setDialog(null)}>Abbrechen</Button>
              <Button disabled={busy} type="submit" variant="contained" color={dialog.remove ? 'error' : 'primary'}>
                {dialog.remove ? 'Löschen' : 'Speichern'}
              </Button>
            </DialogActions>
          </form>
        </Dialog>
      )}
    </Stack>
  );
}