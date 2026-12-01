import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import RegistryPageHeader from './RegistryPageHeader';

describe('RegistryPageHeader', () => {
  it('renders the title, subtitle, and both actions', () => {
    const onOpenBreeds = vi.fn();
    const onRegister = vi.fn();
    render(
      <RegistryPageHeader
        onOpenBreeds={onOpenBreeds}
        onRegister={onRegister}
        registerActive={false}
      />,
    );

    expect(screen.getByRole('heading', { level: 1, name: /Chicken Registry/i })).toBeInTheDocument();
    expect(screen.getByText(/Register and manage your chicken lineage/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Breeds/i }));
    expect(onOpenBreeds).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Register Chicken/i }));
    expect(onRegister).toHaveBeenCalledTimes(1);
  });

  it('shows the dedicated Register header without list actions', () => {
    const onBack = vi.fn();
    const { container } = render(
      <RegistryPageHeader
        onOpenBreeds={vi.fn()}
        onRegister={vi.fn()}
        onBackToRegistry={onBack}
        registerActive
      />,
    );

    expect(screen.queryByRole('button', { name: /Breeds/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Register chicken$/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Register chicken' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Chicken Registry' })).toHaveAttribute(
      'href',
      '/profiling?tab=cocks',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Back to registry' }));
    expect(onBack).toHaveBeenCalled();
    expect(container.querySelector('.lucide-arrow-left')).toBeInTheDocument();
  });
});
