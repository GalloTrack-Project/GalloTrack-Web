import type { SVGProps } from 'react';

type Props = Omit<SVGProps<SVGSVGElement>, 'color'> & {
  className?: string;
  size?: number | string;
};

/**
 * Large decorative chicken silhouette. Never scale a small ChickenIcon up for
 * decoration; use this dedicated silhouette instead.
 */
export default function ChickenSilhouette({ className, size = 128, ...props }: Props) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      className={className}
      {...props}
    >
      <path
        fillRule="evenodd"
        d="M24 128C22 104 30 82 40 68C37 60 39 50 46 45C41 33 47 22 56 27C56 17 67 15 72 23C78 18 88 25 83 38C86 42 88 48 88 54L106 63L88 69C90 78 86 89 82 89C78 89 77 80 77 72C76 86 74 108 76 128ZM73 47.4a3.6 3.6 0 1 0 .01 0Z"
      />
    </svg>
  );
}
