# Color Palette Integration Guide
## Quick Start for Developers

### Step 1: Import the Theme (Already Done)
```typescript
// src/App.tsx (already configured)
import usmaTheme from './theme';

<ThemeProvider theme={usmaTheme}>
  <YourApp />
</ThemeProvider>
```

### Step 2: Use Color Constants in Your Components

#### Option A: Direct Imports (Recommended for Custom Styling)
```typescript
import { LOCAL_AI_PURPLE, GROK_TEAL, AI_SEVERITY_COLORS } from '../theme/colorUtils';

export const MyComponent = () => (
  <Box sx={{ backgroundColor: LOCAL_AI_PURPLE }}>
    Local AI Feature
  </Box>
);
```

#### Option B: Theme Hook (Recommended for Theme-Aware)
```typescript
import { useTheme } from '@mui/material/styles';

export const MyComponent = () => {
  const theme = useTheme();
  
  return (
    <Box sx={{ 
      backgroundColor: theme.palette.primary.main,  // #0066CC (Blue)
      color: theme.palette.text.primary              // #1F2937
    }}>
      Content
    </Box>
  );
};
```

#### Option C: Predefined Components (Easiest)
```typescript
import { 
  LocalAIButton,
  AISeverityChip,
  DivisionStatusBadge,
  ComplianceBadge 
} from '../components/theme/ComponentExamples';

<LocalAIButton />
<AISeverityChip severity="critical" label="CBC Violation" />
<DivisionStatusBadge division="div8" status="complete" />
<ComplianceBadge passed={true} />
```

---

## Color Palette Cheat Sheet

### Quick Reference
```
🔵 Primary Blue      #0066CC   – Main UI, headers, CTAs
🟢 Secondary Green   #00A36C   – Success, completion, compliance
🟠 Accent Orange     #FF8C00   – Urgency, deadlines, warnings

💜 Local Llama AI    #7C3AED   – Drawing reviews, local features
🔵 Grok xAI          #14B8A6   – Grok provider, keep unchanged

⚪ Background        #F8F9FA   – Page backgrounds
⚪ Surface           #FFFFFF   – Cards, modals
🔲 Text Primary      #1F2937   – Main text
🔲 Text Secondary    #4B5563   – Secondary labels
🔲 Divider           #E5E7EB   – Borders, lines
```

### Severity Colors (Plan Reviews)
```
🔴 Critical  #B91C1C   – CBC structural violation, safety
🟠 High      #EA580C   – ADA non-compliance, Title 24
🟡 Medium    #D97706   – Finish concerns, variance
🟢 Low       #15803D   – Minor notes, clarification
```

---

## Common Patterns

### ChatBot: Provider Selection
```typescript
import { GROK_TEAL, LOCAL_AI_PURPLE } from '../theme/colorUtils';

<ToggleButtonGroup value={provider} onChange={handleProviderChange}>
  <ToggleButton 
    value="xai"
    sx={{ 
      '&.Mui-selected': { backgroundColor: GROK_TEAL, color: '#fff' }
    }}
  >
    Grok (xAI)
  </ToggleButton>
  
  <ToggleButton 
    value="local"
    sx={{ 
      '&.Mui-selected': { backgroundColor: LOCAL_AI_PURPLE, color: '#fff' }
    }}
  >
    Llama 4 Scout
  </ToggleButton>
</ToggleButtonGroup>
```

### Leads: Division Status Badges
```typescript
import { DIV_6_8_10_COLORS, SEMANTIC_COLORS } from '../theme/colorUtils';

// For each lead row:
<Chip
  label={`Div 6 - Carpentry`}
  sx={{ 
    borderLeft: `4px solid ${DIV_6_8_10_COLORS.div6Carpentry}`,
    backgroundColor: '#f9fafb'
  }}
/>

// When work is complete:
<Chip
  label="Completed"
  sx={{ 
    backgroundColor: SEMANTIC_COLORS.success,
    color: '#fff'
  }}
/>
```

### RFP: Deadline Warning
```typescript
import { ACCENT_ORANGE, SEMANTIC_COLORS } from '../theme/colorUtils';

const daysUntilDue = calculateDaysRemaining(dueDate);

<Alert 
  severity={daysUntilDue < 3 ? 'error' : 'warning'}
  sx={{
    backgroundColor: daysUntilDue < 3 
      ? `rgba(${SEMANTIC_COLORS.error}, 0.12)`
      : `rgba(${ACCENT_ORANGE}, 0.12)`,
    borderLeftColor: daysUntilDue < 3 
      ? SEMANTIC_COLORS.error
      : ACCENT_ORANGE
  }}
>
  {daysUntilDue} days until bid deadline
</Alert>
```

### Drawing Review: Local AI Button
```typescript
import { LOCAL_AI_PURPLE } from '../theme/colorUtils';
import ReviewIcon from '@mui/icons-material/AutoFixHigh';

<Button
  variant="contained"
  startIcon={<ReviewIcon />}
  onClick={triggerReview}
  sx={{
    backgroundColor: LOCAL_AI_PURPLE,
    '&:hover': { backgroundColor: '#6D28D9' },
    fontWeight: 700
  }}
>
  Review with Local Llama 4 Scout
</Button>
```

### Plan Review: Severity Chips
```typescript
import { AI_SEVERITY_COLORS } from '../theme/colorUtils';

const findingsSeverityMap = {
  'CBC section violation': 'critical',
  'ADA non-compliance': 'high',
  'Finish quality concern': 'medium',
  'Minor annotation': 'low'
};

{findings.map(finding => {
  const severity = findingsSeverityMap[finding.type] || 'medium';
  const color = AI_SEVERITY_COLORS[severity];
  
  return (
    <Chip
      key={finding.id}
      label={finding.title}
      sx={{
        backgroundColor: `rgba(...${color}..., 0.12)`,
        color: color,
        fontWeight: 600,
        borderRadius: '4px'
      }}
    />
  );
})}
```

---

## Files Reference

| File | Purpose | Import |
|------|---------|--------|
| `src/theme/index.ts` | Complete MUI theme + color constants | `import theme from '../theme'` |
| `src/theme/colorUtils.ts` | Color helpers & semantic groupings | `import { AI_COLORS, AI_SEVERITY_COLORS } from '../theme/colorUtils'` |
| `src/components/theme/ComponentExamples.tsx` | Prebuilt components | `import { LocalAIButton, AISeverityChip, ... } from '../components/theme/ComponentExamples'` |

---

## Testing Checklist

- [ ] **Colors load** – No "undefined color" warnings in console
- [ ] **Mobile contrast** – Can read text on phone with gloved fingers
- [ ] **LocalAI purple** – Stands out from Grok teal in ChatBot
- [ ] **Urgency orange** – RFP deadlines clearly visible
- [ ] **Success green** – Completion badges immediately recognizable
- [ ] **No regression** – Grok still works, canvas still draws, RFPs still send
- [ ] **Button hover states** – Darker shades on interaction
- [ ] **Accessibility** – All text passes WCAG AA contrast (verified in palette)

---

## Troubleshooting

### "Color not applying"
→ Check if using `sx={{ }}` correctly or wrap with `useTheme()` hook

### "xAI buttons changed color"
→ Do NOT override `#14B8A6` (GROK_TEAL) – keep it as-is

### "Local AI button not purple"
→ Use `LOCAL_AI_PURPLE` (#7C3AED) directly, or use predefined `<LocalAIButton />`

### "Theme colors look wrong"
→ Hard refresh browser cache (Cmd+Shift+R on Mac, Ctrl+Shift+R on Windows)

### "TypeScript import errors"
→ Ensure `src/theme/index.ts` exports are visible – may need `npm install` or restart IDE

---

## Support

**Questions about colors?**  
Reference: `PALETTE_IMPLEMENTATION.md`

**Want to add a new color group?**  
Edit: `src/theme/colorUtils.ts`  
Export: New `CONST_COLORS` object with semantic grouping

**Component not using theme?**  
Wrap in: `<ThemeProvider theme={theme}>`  
Already in `src/App.tsx` ✅
