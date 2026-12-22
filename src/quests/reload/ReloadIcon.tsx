export function ReloadIcon({ onIteration }: { onIteration: () => void; }) {
    return (
        <svg viewBox="0 0 24 24" aria-hidden="true" onAnimationIteration={onIteration}>
            <path d="M19.4 7.35A8.5 8.5 0 1 0 20.5 14h-2.05A6.5 6.5 0 1 1 17.9 8.8L15 11.7h6.5V5.2l-2.1 2.15Z" />
        </svg>
    );
}
