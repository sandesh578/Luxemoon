'use client';

/**
 * AnimateIn / StaggerContainer / StaggerItem
 *
 * Lightweight reveal wrapper with zero runtime dependencies.
 * Guarantees sections never stay invisible (opacity: 0) on fast scroll,
 * anchor jumps, SSR, or mobile viewport restoration.
 */

import React from 'react';

interface AnimateInProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  direction?: 'up' | 'down' | 'left' | 'right' | 'none';
  duration?: number;
  threshold?: number;
}

export function AnimateIn({
  children,
  className = '',
}: AnimateInProps) {
  return <div className={className}>{children}</div>;
}

interface StaggerContainerProps {
  children: React.ReactNode;
  className?: string;
  threshold?: number;
  delayChildren?: number;
  staggerChildren?: number;
}

export function StaggerContainer({
  children,
  className = '',
}: StaggerContainerProps) {
  return <div className={className}>{children}</div>;
}

interface StaggerItemProps {
  children: React.ReactNode;
  className?: string;
  direction?: 'up' | 'down' | 'left' | 'right' | 'none';
  staggerIndex?: number;
}

export function StaggerItem({
  children,
  className = '',
}: StaggerItemProps) {
  return <div className={className}>{children}</div>;
}
