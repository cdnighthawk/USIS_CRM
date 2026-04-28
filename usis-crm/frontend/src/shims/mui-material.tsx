import React from 'react';
import Grid2 from '../../node_modules/@mui/material/esm/Grid/index.js';

export * from '../../node_modules/@mui/material/esm/index.js';

type GridSizeValue = boolean | 'auto' | 'grow' | number | false;
type GridResponsiveSize = {
  xs?: GridSizeValue;
  sm?: GridSizeValue;
  md?: GridSizeValue;
  lg?: GridSizeValue;
  xl?: GridSizeValue;
};

type Grid2Props = React.ComponentProps<typeof Grid2>;

export interface GridProps extends Omit<Grid2Props, 'size'> {
  size?: GridSizeValue | GridResponsiveSize;
  xs?: GridSizeValue;
  sm?: GridSizeValue;
  md?: GridSizeValue;
  lg?: GridSizeValue;
  xl?: GridSizeValue;
  item?: boolean;
}

const normalizeSize = (value: GridSizeValue | undefined): true | number | 'auto' | undefined => {
  if (value === undefined || value === false) return undefined;
  if (value === 'grow') return true;
  return value;
};

export const Grid = React.forwardRef<HTMLDivElement, GridProps>(function Grid(props, ref) {
  const {
    size,
    xs: xsProp,
    sm: smProp,
    md: mdProp,
    lg: lgProp,
    xl: xlProp,
    item,
    container,
    ...rest
  } = props;

  const responsive = typeof size === 'object' && size !== null && !Array.isArray(size)
    ? (size as GridResponsiveSize)
    : undefined;

  const baseSize = responsive ? undefined : (size as GridSizeValue | undefined);
  const xs = normalizeSize(xsProp ?? responsive?.xs ?? baseSize);
  const sm = normalizeSize(smProp ?? responsive?.sm);
  const md = normalizeSize(mdProp ?? responsive?.md);
  const lg = normalizeSize(lgProp ?? responsive?.lg);
  const xl = normalizeSize(xlProp ?? responsive?.xl);

  const resolvedSize = (() => {
    if (xs === undefined && sm === undefined && md === undefined && lg === undefined && xl === undefined) {
      return undefined;
    }
    if (sm === undefined && md === undefined && lg === undefined && xl === undefined) {
      return xs;
    }
    return { xs, sm, md, lg, xl };
  })();

  return (
    <Grid2
      ref={ref}
      container={container}
      size={resolvedSize as Grid2Props['size']}
      {...rest}
    />
  );
});
