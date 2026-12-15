import React from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import { Link } from 'react-router-dom';
import AccessTime from '@mui/icons-material/AccessTime';
import ReceiptLongOutlined from '@mui/icons-material/ReceiptLongOutlined';

export default function DashboardHeader({ role }) {
  const date = new Date().toLocaleDateString('de-CH', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Zurich'
  });
  return <Stack direction="row" alignItems="center" justifyContent="space-between" useFlexGap flexWrap="wrap" gap={2} mb={2.5}>
    <Box>
      <Typography component="h1" sx={{ fontWeight: 750, fontSize: 'clamp(24px, 3cqw, 30px)', letterSpacing: '-.035em' }}>
        Übersicht
      </Typography>
      <Typography variant="body2" color="#52677a">{date}</Typography>
    </Box>
    {['admin', 'manager'].includes(role) && <Stack direction="row" useFlexGap flexWrap="wrap" gap={1}
      sx={{ '& .MuiButton-root': { borderRadius: '10px', fontWeight: 600, fontSize: 13, textTransform: 'none', px: 1.5, py: 1 } }}>
      <Button component={Link} to="/time-tracking" variant="outlined" startIcon={<AccessTime />}
        sx={{ bgcolor: 'white', color: '#27475f', borderColor: '#cddbe5' }}>Zeiterfassung</Button>
      <Button component={Link} to="/invoices" variant="contained" disableElevation startIcon={<ReceiptLongOutlined />}
        sx={{ bgcolor: '#087b8e', '&:hover': { bgcolor: '#066372' } }}>Rechnungen</Button>
    </Stack>}
  </Stack>;
}
