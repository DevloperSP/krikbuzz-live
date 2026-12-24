export function KrikbuzzLogo({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <clipPath id="kb-hdr-ball-clip">
          <circle cx="64" cy="64" r="54" />
        </clipPath>
      </defs>
      <circle cx="64" cy="64" r="58" fill="#FFFFFF" />
      <g clipPath="url(#kb-hdr-ball-clip)" fill="none" stroke="#009270">
        <circle
          cx="94"
          cy="94"
          r="86"
          strokeWidth="5"
          strokeDasharray="8.5 4.5"
        />
        <circle
          cx="94"
          cy="94"
          r="95"
          strokeWidth="5"
          strokeDasharray="8.5 4.5"
          strokeDashoffset="3.5"
        />
      </g>
      <g transform="translate(36, 40) scale(0.9) skewX(-11)" fill="#009270">
        <rect x="0" y="2" width="11" height="50" rx="2" />
        <polygon points="11,29 27,15 39,15 20,31 40,52 27,52 11,35" />
        <rect x="43" y="2" width="11" height="50" rx="2" />
        <path
          fillRule="evenodd"
          d="M52,16 C64.5,16 72.5,23.8 72.5,34.5 C72.5,45.2 64.5,53 52,53 C47,53 43,50.5 43,50.5 L43,18.5 C43,18.5 47,16 52,16 Z M54,25 C49.8,25 47.5,28.5 47.5,34.5 C47.5,40.5 49.8,44 54,44 C58.6,44 61.5,40.2 61.5,34.5 C61.5,28.8 58.6,25 54,25 Z"
        />
      </g>
    </svg>
  );
}
