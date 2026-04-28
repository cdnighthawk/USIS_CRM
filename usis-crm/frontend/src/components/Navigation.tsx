import React from 'react';
import {
  Autocomplete,
  AutocompleteProps,
  Avatar,
  Box,
  Chip,
  TextField,
  Typography,
} from '@mui/material';

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: string;
  avatar?: string;
}

interface MultiSelectTeamProps
  extends Omit<AutocompleteProps<TeamMember, true, false, false>, 'renderInput' | 'options'> {
  label: string;
  helperText?: string;
  teamMembers?: TeamMember[];
  error?: boolean;
}

const DEFAULT_TEAM_MEMBERS: TeamMember[] = [
  {
    id: 'john_smith',
    name: 'John Smith',
    email: 'john.smith@company.com',
    role: 'GC Superintendent',
    avatar: 'JS',
  },
  {
    id: 'jane_doe',
    name: 'Jane Doe',
    email: 'jane.doe@company.com',
    role: 'Architect',
    avatar: 'JD',
  },
  {
    id: 'bob_contractor',
    name: 'Bob Johnson',
    email: 'bob.johnson@company.com',
    role: 'Electrical Contractor',
    avatar: 'BJ',
  },
  {
    id: 'lisa_owner',
    name: 'Lisa Rodriguez',
    email: 'lisa.rodriguez@company.com',
    role: 'Owner Representative',
    avatar: 'LR',
  },
  {
    id: 'mike_structural',
    name: 'Mike Chen',
    email: 'mike.chen@company.com',
    role: 'Structural Engineer',
    avatar: 'MC',
  },
  {
    id: 'sarah_mep',
    name: 'Sarah Thompson',
    email: 'sarah.thompson@company.com',
    role: 'MEP Coordinator',
    avatar: 'ST',
  },
];

const MultiSelectTeam: React.FC<MultiSelectTeamProps> = ({
  label,
  helperText,
  teamMembers = DEFAULT_TEAM_MEMBERS,
  error,
  ...props
}) => {
  return (
    <Autocomplete
      {...props}
      multiple
      options={teamMembers}
      getOptionLabel={(option) => `${option.name} (${option.role})`}
      filterSelectedOptions
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          placeholder="Search team members..."
          helperText={helperText}
          error={error}
        />
      )}
      renderOption={(props, option) => (
        <Box
          component="li"
          {...props}
          sx={{ display: 'flex', gap: 1, alignItems: 'center' }}
        >
          <Avatar
            sx={{
              width: 32,
              height: 32,
              fontSize: '0.875rem',
              backgroundColor: 'primary.main',
            }}
          >
            {option.avatar}
          </Avatar>
          <Box>
            <Typography variant="body2">{option.name}</Typography>
            <Typography variant="caption" color="textSecondary">
              {option.role}
            </Typography>
          </Box>
        </Box>
      )}
      renderTags={(value, getTagProps) =>
        value.map((option, index) => (
          <Chip
            {...getTagProps({ index })}
            key={option.id}
            avatar={
              <Avatar
                sx={{
                  width: 24,
                  height: 24,
                  fontSize: '0.75rem',
                }}
              >
                {option.avatar}
              </Avatar>
            }
            label={`${option.name}`}
            size="small"
          />
        ))
      }
      isOptionEqualToValue={(option, value) => option.id === value.id}
    />
  );
};

export default MultiSelectTeam;
export { DEFAULT_TEAM_MEMBERS };

