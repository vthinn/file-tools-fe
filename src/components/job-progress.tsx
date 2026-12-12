import type { ReactNode } from 'react';
import styles from './job-progress.module.css';

type JobProgressProps = {
  label: string;
  accessibleLabel: string;
  percent?: number;
  measurement?: string;
  phase?: string;
  action?: ReactNode;
};

export function JobProgress({ label, accessibleLabel, percent, measurement, phase, action }: JobProgressProps) {
  const value = typeof percent === 'number' && Number.isFinite(percent)
    ? Math.min(100, Math.max(0, Math.round(percent)))
    : undefined;
  const detail = measurement ?? (value === undefined ? undefined : `${value}%`);

  return (
    <div className={styles.row}>
      <div className={styles.progress}>
        <div className={styles.metrics}>
          <p role="status">{label}</p>
          {detail && <strong>{detail}</strong>}
        </div>
        <progress className="sr-only" aria-label={accessibleLabel} max={100} value={value}
          aria-valuetext={detail || label} />
        <div className={styles.track} aria-hidden>
          {value === undefined
            ? <span key="waiting" className={styles.waiting} />
            : <span key={phase} className={styles.fill} style={{ transform: `scaleX(${value / 100})` }} />}
        </div>
      </div>
      {action}
    </div>
  );
}
