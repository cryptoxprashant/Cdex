'use client';
import { useRef } from 'react';
import styles from './MarketTableFrame.module.css';

export default function MarketTableFrame({ children, label }) {
  const viewport = useRef(null);
  const move = direction => viewport.current?.scrollBy({ left: direction * Math.max(240, viewport.current.clientWidth * .8), behavior: 'auto' });
  return <div className={styles.frame}>
    <div className={styles.controls}>
      <span>Scroll table to see all columns</span>
      <button type="button" aria-label={`${label}: previous columns`} onClick={() => move(-1)}>← Columns</button>
      <button type="button" aria-label={`${label}: next columns`} onClick={() => move(1)}>Columns →</button>
    </div>
    <div ref={viewport} className={`table-scroll ${styles.viewport}`} role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  </div>;
}
