import { createTheme } from '@mui/material/styles';

export const premiumTheme = createTheme({
  palette: {
    mode: 'dark',
    background: {
      default: '#040711', // Deep Obsidian Space
      paper: 'rgba(11, 17, 32, 0.7)', // Glassmorphic surface
    },
    primary: {
      main: '#6366f1', // Royal Indigo Accent
      dark: '#4f46e5',
    },
    secondary: {
      main: '#e2b767', // Brushed Sovereign Gold
    },
    text: {
      primary: '#f8fafc',
      secondary: '#94a3b8',
    },
    success: {
      main: '#10b981',
    },
    error: {
      main: '#ef4444',
    },
  },
  typography: {
    fontFamily: '"Plus Jakarta Sans", "Helvetica", "Arial", sans-serif',
    h4: {
      fontFamily: '"Playfair Display", serif',
      fontWeight: 700,
      letterSpacing: '-0.5px',
    },
    h6: {
      fontFamily: '"Playfair Display", serif',
      fontWeight: 600,
    },
    button: {
      textTransform: 'none',
      fontWeight: 600,
      letterSpacing: '0.3px',
    },
  },
  components: {
    MuiCard: {
      styleOverrides: {
        root: {
          background: 'radial-gradient(120% 120% at 0% 0%, rgba(16, 24, 48, 0.7) 0%, rgba(8, 13, 28, 0.9) 100%)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: '20px',
          boxShadow: '0 20px 40px rgba(0, 0, 0, 0.4)',
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: '12px',
          padding: '10px 24px',
        },
      },
    },
    MuiInputBase: {
      styleOverrides: {
        root: {
          backgroundColor: 'rgba(255, 255, 255, 0.03)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: '12px',
          padding: '4px 12px',
          '&.Mui-focused': {
            borderColor: '#6366f1',
          },
        },
      },
    },
  },
});