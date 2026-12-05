export function Badge({ children, className }) {
  if (className) return <span className={className}>{children}</span>
  return (
    <span
      style={{
        padding: 2,
        borderRadius: 4,
        color: 'var(--background)',
        backgroundColor: 'var(--pink)',
        fontSize: 'smaller',
        textTransform: 'lowercase',
        fontWeight: 'bold',
      }}
    >
      {children}
    </span>
  )
}
