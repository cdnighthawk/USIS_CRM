import React from 'react';
import { Typography, AppBar, Toolbar } from '@mui/material';

interface HeaderProps {
  title?: string;
}

const Header: React.FC<HeaderProps> = ({ title = "USIS Construction CRM" }) => {
  return (
    <AppBar position="static" sx={{ backgroundColor: 'primary.main' }}>
      <Toolbar>
        <Typography variant="h6" component="div" sx={{ flexGrow: 1, color: 'white' }}>
          {title}
        </Typography>
      </Toolbar>
    </AppBar>
  );
};

export default Header;

