/** Avid's sign: his name inside a shamsa, kin to the one that carries the project network on his book. */
export function AvidEmblem({ size = 72 }: { size?: number }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden focusable="false">
      <circle cx="50" cy="50" r="48" fill="#123359" stroke="#c48a58" strokeWidth="2.5" />
      <path d="M50.0 13.0C49.7 9.6 53.8 9.6 58.3 8.3C61.9 11.2 65.8 12.8 64.2 15.8C65.2 12.5 69.0 14.1 73.6 14.7C75.9 18.7 78.8 21.7 76.2 23.8C78.3 21.2 81.3 24.1 85.3 26.4C85.9 31.0 87.5 34.8 84.2 35.8C87.2 34.2 88.8 38.1 91.7 41.7C90.4 46.2 90.4 50.3 87.0 50.0C90.4 49.7 90.4 53.8 91.7 58.3C88.8 61.9 87.2 65.8 84.2 64.2C87.5 65.2 85.9 69.0 85.3 73.6C81.3 75.9 78.3 78.8 76.2 76.2C78.8 78.3 75.9 81.3 73.6 85.3C69.0 85.9 65.2 87.5 64.2 84.2C65.8 87.2 61.9 88.8 58.3 91.7C53.8 90.4 49.7 90.4 50.0 87.0C50.3 90.4 46.2 90.4 41.7 91.7C38.1 88.8 34.2 87.2 35.8 84.2C34.8 87.5 31.0 85.9 26.4 85.3C24.1 81.3 21.2 78.3 23.8 76.2C21.7 78.8 18.7 75.9 14.7 73.6C14.1 69.0 12.5 65.2 15.8 64.2C12.8 65.8 11.2 61.9 8.3 58.3C9.6 53.8 9.6 49.7 13.0 50.0C9.6 50.3 9.6 46.2 8.3 41.7C11.2 38.1 12.8 34.2 15.8 35.8C12.5 34.8 14.1 31.0 14.7 26.4C18.7 24.1 21.7 21.2 23.8 23.8C21.2 21.7 24.1 18.7 26.4 14.7C31.0 14.1 34.8 12.5 35.8 15.8C34.2 12.8 38.1 11.2 41.7 8.3C46.2 9.6 50.3 9.6 50.0 13.0Z" fill="none" stroke="#dba36c" strokeWidth="1.8" strokeLinejoin="round" />
      <text x="50" y="59" textAnchor="middle" fontSize="27" fontWeight="800" fill="#f3d3a6" style={{ fontFamily: 'var(--font-sans)' }}>آوید</text>
    </svg>
  )
}
/** Radin's sign: a safety helmet, readable at a small size */
export function RadinEmblem({ size = 44 }: { size?: number }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden focusable="false">
      <circle cx="50" cy="50" r="48" fill="#123359" stroke="#f4b81c" strokeWidth="3" />
      <path d="M24 60a26 26 0 0 1 52 0Z" fill="#fbc71d" /><path d="M43 33.5h14v17H43Z" fill="#ffdf70" /><rect x="17" y="60" width="66" height="9" rx="4.5" fill="#f4a90b" />
    </svg>
  )
}
/** the assistant's sign for both of them, where there is no room for letters (toolbar chips, headings): the shamsa with its star, in the colour of the text */
export function AvidMark({ size = 16 }: { size?: number }) {
  return <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden focusable="false"><path d="M50.0 19.0C49.4 11.6 57.3 11.8 66.5 10.3C71.9 17.8 77.6 23.2 71.9 28.1C76.8 22.4 82.2 28.1 89.7 33.5C88.2 42.7 88.4 50.6 81.0 50.0C88.4 49.4 88.2 57.3 89.7 66.5C82.2 71.9 76.8 77.6 71.9 71.9C77.6 76.8 71.9 82.2 66.5 89.7C57.3 88.2 49.4 88.4 50.0 81.0C50.6 88.4 42.7 88.2 33.5 89.7C28.1 82.2 22.4 76.8 28.1 71.9C23.2 77.6 17.8 71.9 10.3 66.5C11.8 57.3 11.6 49.4 19.0 50.0C11.6 50.6 11.8 42.7 10.3 33.5C17.8 28.1 23.2 22.4 28.1 28.1C22.4 23.2 28.1 17.8 33.5 10.3C42.7 11.8 50.6 11.6 50.0 19.0Z" fill="none" stroke="currentColor" strokeWidth="9" strokeLinejoin="round" /><path d="M50.0 33.0L55.0 45.0L67.0 50.0L55.0 55.0L50.0 67.0L45.0 55.0L33.0 50.0L45.0 45.0Z" fill="currentColor" /></svg>
}
