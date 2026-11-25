import type { ExpressionInput } from '../../lib/calc/model.ts';
import type { RegressionKind } from '../../lib/calc/analysis.ts';

/** The colors graphed items cycle through. */
export const PALETTE = ['#c74440', '#2d70b3', '#388c46', '#6042a6', '#fa7e19', '#000000'];

export interface ExprRow extends ExpressionInput {
  type: 'expr';
}

export interface TableCell {
  x: string;
  y: string;
}

export interface RegressionSetting {
  kind: RegressionKind;
  color: string;
  plotResiduals: boolean;
  hidden?: boolean;
}

export interface TableRowData {
  type: 'table';
  id: string;
  color: string;
  hidden?: boolean;
  cells: TableCell[];
  regression: RegressionSetting | null;
}

export type Row = ExprRow | TableRowData;

export type CalculatorMode = 'graphing' | 'scientific' | 'four-function';

let counter = 0;
export const newId = () => `e${Date.now().toString(36)}${(counter++).toString(36)}`;
