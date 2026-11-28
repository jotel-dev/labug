export function LabugMark({
  className = '',
  dark = false,
}: {
  className?: string;
  dark?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M11 5H5V27H11M21 5H27V27H21"
        stroke={dark ? '#fff' : 'currentColor'}
        strokeWidth="2.6"
        strokeLinecap="square"
      />
      <path
        d="M10 21H15V12H22"
        stroke={dark ? '#fff' : 'currentColor'}
        strokeWidth="2.6"
      />
      <path
        d="M19 9H24V14"
        stroke={dark ? '#fff' : 'currentColor'}
        strokeWidth="2.6"
      />
    </svg>
  );
}
export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LabugMark className="size-8 text-primary" />
      <span className="text-xl font-semibold tracking-[-0.05em]">labug</span>
    </span>
  );
}
