// @vitest-environment jsdom
// SHIP B golden: live TandaSave Reserves segmented view in /bills — honest
// mechanics copy, phase labeling, fee disclosure, zero paid yield boosts.
import { afterEach, describe, it, expect } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { TandaSaveReserves } from '../index';

describe('TandaSaveReserves — live segmented view (SHIP B)', () => {
  afterEach(() => cleanup());

  it('mounts the reserves segment by default with all three honest phases', () => {
    render(<TandaSaveReserves />);
    expect(screen.getByTestId('tandasave-reserves-section')).toBeInTheDocument();
    expect(screen.getByTestId('tandasave-phase-p1')).toBeInTheDocument();
    expect(screen.getByTestId('tandasave-phase-p2')).toBeInTheDocument();
    expect(screen.getByTestId('tandasave-phase-p3')).toBeInTheDocument();
    expect(screen.getByText(/0% fee on principal/i)).toBeInTheDocument();
    expect(screen.getByText(/0 paid yield boosts per World App policy/i)).toBeInTheDocument();
  });

  it('segments switch to Active Splits without inventing balances', () => {
    render(<TandaSaveReserves />);
    fireEvent.click(screen.getByTestId('tandasave-tab-splits'));
    expect(screen.getByTestId('tandasave-splits-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('tandasave-phase-p1')).not.toBeInTheDocument();
    const section = screen.getByTestId('tandasave-reserves-section');
    expect(/\$\d|\d+\.\d+ USDC|\d+ APY/i.test(section.textContent || '')).toBe(false);
  });

  it('planned phases are labeled not-live (no fake liveness)', () => {
    render(<TandaSaveReserves />);
    const p2 = screen.getByTestId('tandasave-phase-p2');
    expect(/not live/i.test(p2.textContent || '')).toBe(true);
  });
  it('G1/HOLD teeth: rendered reserves copy carries no yield-earning implication', () => {
    render(<TandaSaveReserves />);
    const section = screen.getByTestId('tandasave-reserves-section');
    const text = section.textContent || '';
    expect(/yield earned|yield strategies|yield accrues|yield routing|yield-earning/i.test(text)).toBe(false);
    expect(/0% fee on principal/i.test(text)).toBe(true);
  });

});