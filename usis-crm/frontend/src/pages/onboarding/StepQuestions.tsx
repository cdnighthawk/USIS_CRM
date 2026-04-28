import React from 'react';
import { Box, Typography, TextField, MenuItem, FormControlLabel, Checkbox, Alert } from '@mui/material';
import Grid from '@mui/material/GridLegacy';

interface Question {
  id: number;
  question_text: string;
  question_type: string;
  options: string[] | null;
  is_required: boolean;
  sort_order: number;
}

interface Props {
  questions: Question[];
  answers: Record<number, string>;
  onChange: (questionId: number, value: string) => void;
}

const StepQuestions: React.FC<Props> = ({ questions, answers, onChange }) => {
  if (!questions || questions.length === 0) {
    return (
      <Box>
        <Typography variant="h6" fontWeight={700} sx={{ color: '#1C2B4A', mb: 2 }}>New Hire Questions</Typography>
        <Alert severity="info">No questionnaire items have been configured by HR for this onboarding.</Alert>
      </Box>
    );
  }

  return (
    <Box>
      <Typography variant="h6" fontWeight={700} sx={{ color: '#1C2B4A', mb: 0.5 }}>New Hire Questions</Typography>
      <Typography variant="body2" sx={{ color: '#666', mb: 3 }}>
        Please answer the following questions from your HR team.
      </Typography>
      <Grid container spacing={2.5}>
        {questions.map(q => (
          <Grid item xs={12} key={q.id}>
            {q.question_type === 'text' && (
              <TextField
                fullWidth multiline minRows={2} size="small"
                label={`${q.question_text}${q.is_required ? ' *' : ''}`}
                required={q.is_required}
                value={answers[q.id] ?? ''}
                onChange={e => onChange(q.id, e.target.value)}
              />
            )}
            {q.question_type === 'yes_no' && (
              <Box>
                <Typography variant="body2" fontWeight={500} sx={{ mb: 0.5 }}>
                  {q.question_text}{q.is_required && ' *'}
                </Typography>
                <Box sx={{ display: 'flex', gap: 2 }}>
                  {['yes', 'no'].map(opt => (
                    <FormControlLabel
                      key={opt}
                      control={
                        <Checkbox
                          checked={answers[q.id] === opt}
                          onChange={() => onChange(q.id, opt)}
                        />
                      }
                      label={opt.charAt(0).toUpperCase() + opt.slice(1)}
                    />
                  ))}
                </Box>
              </Box>
            )}
            {q.question_type === 'multiple_choice' && q.options && (
              <TextField
                select fullWidth size="small"
                label={`${q.question_text}${q.is_required ? ' *' : ''}`}
                required={q.is_required}
                value={answers[q.id] ?? ''}
                onChange={e => onChange(q.id, e.target.value)}
              >
                {q.options.map(opt => <MenuItem key={opt} value={opt}>{opt}</MenuItem>)}
              </TextField>
            )}
            {q.question_type === 'date' && (
              <TextField
                fullWidth size="small" type="date"
                label={`${q.question_text}${q.is_required ? ' *' : ''}`}
                required={q.is_required}
                InputLabelProps={{ shrink: true }}
                value={answers[q.id] ?? ''}
                onChange={e => onChange(q.id, e.target.value)}
              />
            )}
            {q.question_type === 'number' && (
              <TextField
                fullWidth size="small" type="number"
                label={`${q.question_text}${q.is_required ? ' *' : ''}`}
                required={q.is_required}
                value={answers[q.id] ?? ''}
                onChange={e => onChange(q.id, e.target.value)}
              />
            )}
          </Grid>
        ))}
      </Grid>
    </Box>
  );
};

export default StepQuestions;
