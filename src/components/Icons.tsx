const p = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
export const IconPrev = () => (<svg {...p}><path d="M15 5l-7 7 7 7" /></svg>);
export const IconNext = () => (<svg {...p}><path d="M9 5l7 7-7 7" /></svg>);
export const IconChevron = () => (<svg {...p} width={14} height={14}><path d="M6 9l6 6 6-6" /></svg>);
export const IconPrint = () => (<svg {...p}><path d="M7 9V3.5h10V9M7 17H4.5V9.5h15V17H17" /><path d="M7 14h10v6.5H7z" /></svg>);
export const IconSettings = () => (<svg {...p}><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></svg>);
export const IconStudy = () => (<svg {...p}><path d="M5 4.5h10.5L19 8v11.5H5z" /><path d="M8.5 10h7M8.5 13.5h7M8.5 17h4" /></svg>);
export const IconClose = () => (<svg {...p}><path d="M6 6l12 12M18 6L6 18" /></svg>);
