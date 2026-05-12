import styles from './StatCard.module.css';

interface StatCardProps {
  title: string;
  count: number;
  icon: string;
  variant: 'active' | 'crisis' | 'total';
}

export default function StatCard({ title, count, icon, variant }: StatCardProps) {
  return (
    <div className={`${styles.card} ${styles[variant]}`}>
      <div className={styles.iconWrapper}>
        <span className={styles.icon}>{icon}</span>
      </div>
      <div className={styles.content}>
        <p className={styles.title}>{title}</p>
        <p className={styles.count}>{count}</p>
      </div>
    </div>
  );
}
