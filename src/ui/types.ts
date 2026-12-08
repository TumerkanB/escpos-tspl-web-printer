export type NoticeKind = 'ok' | 'error' | 'info';
export type Notify = (text: string, kind?: NoticeKind) => void;
export type OutputMode = 'label' | 'receipt';
