export function NyaayVaadMark({
  className = "nv-mark",
  size = 24,
}: {
  className?: string;
  size?: number;
}) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="2"
        y="2"
        width="24"
        height="24"
        rx="5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeOpacity="0.85"
      />
      <path
        d="M14 6.5V21.5"
        stroke="#D48B22"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M8.5 10.5H19.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M8.5 10.5L6.5 15.5C6.5 16.6 7.4 17.5 8.5 17.5C9.6 17.5 10.5 16.6 10.5 15.5L8.5 10.5Z"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
      <path
        d="M19.5 10.5L17.5 15.5C17.5 16.6 18.4 17.5 19.5 17.5C20.6 17.5 21.5 16.6 21.5 15.5L19.5 10.5Z"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
      <path
        d="M10.5 21.5H17.5"
        stroke="#D48B22"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
